import { saysTooManyLogs } from "./limits";
import type { Answer, Io } from "./read";

/*
 * JSON-RPC over HTTP for the sift reader. Tells three failures apart: the node refuses this request, the node is busy, or it can
 * not be reached. eth_getCode and eth_call requests made in the same moment travel together in batches.
 */
type Call = { method: string; params: unknown[] };
type Reply = { id?: number; result?: unknown; error?: { code?: number; message?: string } | string };
export type Send = (body: string) => Promise<{ status: number; text: string }>;

const BATCH = 25;
const busy = (e: Reply["error"]) => typeof e === "object" && (e.code === 429 || /too many requests|rate limit/i.test(e.message ?? ""));

export function httpSend(url: string, timeoutMs = 40_000): Send {
  return async (body) => {
    const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body, cache: "no-store", signal: AbortSignal.timeout(timeoutMs) });
    return { status: res.status, text: await res.text() };
  };
}

function read(r: Reply | undefined): Answer {
  if (!r || typeof r !== "object") return { ok: false, why: "down" };
  if (typeof r.error === "object" && saysTooManyLogs(r.error?.message)) return { ok: false, why: "many" };
  if (r.error !== undefined) return { ok: false, why: busy(r.error) ? "busy" : typeof r.error === "string" ? "down" : "refused" };
  return "result" in r ? { ok: true, value: r.result } : { ok: false, why: "down" };
}

async function post(send: Send, calls: Call[]): Promise<Answer[]> {
  const all = (why: "busy" | "down" | "refused"): Answer[] => calls.map(() => ({ ok: false, why }));
  try {
    const single = calls.length === 1;
    const { status, text } = await send(JSON.stringify(single ? { jsonrpc: "2.0", id: 0, ...calls[0] } : calls.map((c, id) => ({ jsonrpc: "2.0", id, ...c }))));
    if (status === 429) return all("busy");
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      return all("down");
    }
    if (status === 400 || status === 413) return all("refused");
    if (status >= 400) return all("down");
    if (single) return [read(body as Reply)];
    if (!Array.isArray(body)) return all(busy((body as Reply)?.error) ? "busy" : "down");
    return calls.map((_, id) => read((body as Reply[]).find((x) => x?.id === id)));
  } catch {
    return all("down");
  }
}

/**
 * Tries the senders in order; one that can not be reached is skipped for a while. A refusal or "busy" is the answer. `served`
 * counts the requests each sender answered, so a page can say where its data came from.
 */
export function makeIo(senders: Send[], pauseMs = 60_000): Io & { served: number[] } {
  const deadUntil = senders.map(() => 0);
  const served = senders.map(() => 0);
  const run = async (calls: Call[]): Promise<Answer[]> => {
    let last: Answer[] = calls.map(() => ({ ok: false, why: "down" }));
    for (let i = 0; i < senders.length; i++) {
      if (deadUntil[i] > Date.now() && i < senders.length - 1) continue;
      const got = await post(senders[i], calls);
      if (got.some((a) => a.ok || a.why !== "down")) {
        served[i]++;
        return got;
      }
      deadUntil[i] = Date.now() + pauseMs;
      last = got;
    }
    return last;
  };
  let queue: { call: Call; done: (a: Answer) => void }[] = [];
  let line: Promise<unknown> = Promise.resolve();
  const flush = () => {
    const now = queue;
    queue = [];
    for (let i = 0; i < now.length; i += BATCH) {
      const part = now.slice(i, i + BATCH);
      line = line.then(async () => (await run(part.map((p) => p.call))).forEach((a, k) => part[k].done(a)));
    }
  };
  return {
    served,
    ask: (method, params) => {
      if (method !== "eth_getCode") return run([{ method, params }]).then((a) => a[0]);
      return new Promise<Answer>((done) => {
        if (queue.length === 0) setTimeout(flush, 5);
        queue.push({ call: { method, params }, done });
      });
    },
  };
}
