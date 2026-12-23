import { rpc, rpcBatch, RpcError } from "@/lib/feeds/rpc";
import { GENERIC_REFUSAL } from "@/lib/feeds/rpc-errors";
import { readJson, tooMany } from "@/lib/guard";
import { clientIp } from "@/lib/netkey";
import { spend } from "@/lib/ratelimit";
import { chargeRpc } from "@/lib/server/charge";
import { publicError } from "@/lib/server/public-error";
import { Turns } from "@/lib/server/queue";
import { bad, ok } from "@/lib/server/respond";
import { siftIo } from "@/lib/server/sift-io";
import { getStore } from "@/lib/server/store";
import { describeRun, readDraft } from "@/lib/sift/draft";
import { LOG_LIMIT, MAX_TRANSFERS } from "@/lib/sift/limits";
import { IncompleteRead, NotCountable, tooMuch, TooMuchHistory } from "@/lib/sift/read";
import { RulesError } from "@/lib/sift/rules";
import { knownTooBusy, runSift } from "@/lib/sift/run";

export const dynamic = "force-dynamic";
export const maxDuration = 100;

/** Reading 20,000 transfers takes about 10 s at the measured rate, checking 2,000 addresses about 15 s more. */
const MAX_RUN_MS = 40_000;
/** One start per caller, three per /24 or /48, in three minutes. The reads themselves are paid from the relay's budget. */
const START = { max: 1, windowSec: 180, networks: 3 };
const turns = new Turns();
const refuse = (error: string, status = 422) => Response.json({ error, complete: false }, { status, headers: { "cache-control": "no-store" } });

/* POST /api/sift: the same module the page runs, for programs. Up to 20,000 transfers; the page and the command line read more. */
export async function POST(request: Request) {
  const store = getStore();
  const ip = clientIp(request);
  // Counted before the body is read, so malformed requests are limited too.
  if (!(await spend(store, "sift-ask", ip, 1, 10, 60, { aggregate: 3 }))) return tooMany();
  // A draft with 500 left-out addresses fits in 40,000 bytes.
  const body = await readJson<Record<string, unknown>>(request, 40_000);
  if (!body || typeof body !== "object" || Array.isArray(body)) return bad("Send the rules as JSON (see /rules).");
  const draft = readDraft(body);
  if ("error" in draft) return bad(draft.error);
  // Known to be over the limit: answered here, before it takes the caller's start or a turn.
  if (knownTooBusy(draft.token, MAX_TRANSFERS.api)) return refuse(tooMuch(MAX_TRANSFERS.api));
  if (!(await spend(store, "sift", ip, 1, START.max, START.windowSec, { aggregate: START.networks }))) return tooMany();
  const turn = await turns.take(ip);
  if ("refused" in turn) return refuse(turn.refused === "full" ? "Other sifts are running. Try again in a few minutes, or use the page." : "Your last sift is still running.", 429);
  try {
    const io = siftIo({
      maxMs: MAX_RUN_MS,
      signal: request.signal,
      charge: (units) => chargeRpc(store, ip, units),
      send: async (calls, single) => {
        try {
          const out = single ? { id: 0, result: await rpc<unknown>(calls[0].method, calls[0].params, calls[0].method === "eth_getLogs" ? 9_000_000 : undefined) } : (await rpcBatch<unknown>(calls)).map((result, id) => (result === null ? { id, error: "no answer" } : { id, result }));
          return { status: 200, text: JSON.stringify(out) };
        } catch (e) {
          if (e instanceof RpcError && e.message === LOG_LIMIT) return { status: 200, text: JSON.stringify({ id: 0, error: { code: -32000, message: LOG_LIMIT } }) };
          // A log range that is too wide comes back as a refusal and is read again in halves.
          const refused = e instanceof RpcError && (e.final || e.message === GENERIC_REFUSAL) && calls[0].method === "eth_getLogs";
          return { status: refused ? 400 : 502, text: "{}" };
        }
      },
    });
    return ok(describeRun(await runSift(io, draft, { max: MAX_TRANSFERS.api })), 0);
  } catch (e) {
    if (e instanceof IncompleteRead || e instanceof TooMuchHistory || e instanceof NotCountable || e instanceof RulesError) return refuse(e.message);
    publicError("sift", e);
    return refuse("No result: the chain could not be read, or these rules can not be applied.");
  } finally {
    turn.release();
  }
}
