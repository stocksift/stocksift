import { HEAD_MARGIN, IN_FLIGHT, MAX_LOGS_PER_ANSWER, MAX_LOG_READS, MAX_QUEUE, MAX_REFUSED_IN_A_ROW, MAX_SPAN } from "./limits";
import type { Address } from "./rules";

/*
 * Reads every Transfer of one token between two blocks. The only possible outcomes are all of them or an error: a range counts as
 * read when the node answered it with fewer logs than its limit, and the run ends only when every block of the range is covered.
 */
export const TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";

/** What a node said to one request. "refused" = it answers but not this, "many" = the range has more events than one answer holds,
 *  "busy" = later, "down" = no answer. */
export type Answer = { ok: true; value: unknown } | { ok: false; why: "refused" | "many" | "busy" | "down" };
export type Io = {
  ask: (method: string, params: unknown[]) => Promise<Answer>;
  sleep?: (ms: number) => Promise<void>;
  /** Throws when the run has to end now: out of time, out of budget, or nobody is waiting for it any more. */
  check?: () => void;
};
export type Progress = { step: "blocks" | "transfers" | "again" | "code" | "check"; done: number; of: number; transfers: number };

/** The chain could not be read completely. There is no result to show. */
export class IncompleteRead extends Error {}
/** The token has more history than this program reads. */
export class TooMuchHistory extends Error {}
export const tooMuch = (max: number) => `This token has more than ${max.toLocaleString("en-US")} transfers, more than can be read here. The command-line tool in the repository has a higher limit.`;
/** The token does not behave like a plain ERC-20, so its events do not add up to its balances. */
export class NotCountable extends Error {}

export type Transfer = { block: number; index: number; from: Address; to: Address; value: bigint };
type RawLog = { address?: string; topics?: string[]; data?: string; blockNumber?: string; logIndex?: string; removed?: boolean };

const hex = (n: number) => `0x${n.toString(16)}`;
const wait = (io: Io, ms: number) => (io.sleep ? io.sleep(ms) : new Promise<void>((r) => setTimeout(r, ms)));

/** Asks until there is an answer; gives up with IncompleteRead. A refusal is returned to the caller. */
export async function ask(io: Io, method: string, params: unknown[], tries = 9): Promise<Answer> {
  for (let i = 0; i < tries; i++) {
    const a = await io.ask(method, params);
    if (a.ok || a.why === "refused" || a.why === "many") return a;
    await wait(io, Math.min(8_000, 500 * 2 ** i));
  }
  throw new IncompleteRead("The chain stopped answering before everything was read. Nothing is shown, because a partial list would be wrong. Try again in a minute.");
}
export async function must(io: Io, method: string, params: unknown[]): Promise<unknown> {
  const a = await ask(io, method, params);
  if (!a.ok) throw new IncompleteRead("The chain refused a read this needs, so there is no result.");
  return a.value;
}

export function parseLog(l: RawLog, token: string, from: number, to: number): Transfer {
  const t = l.topics ?? [];
  const block = Number(l.blockNumber);
  if (l.removed || l.address?.toLowerCase() !== token || t[0] !== TRANSFER || !(block >= from && block <= to)) throw new IncompleteRead("The chain answered with something that was not asked for.");
  if (t.length !== 3 || !/^0x[0-9a-fA-F]{64}$/.test(l.data ?? "")) throw new NotCountable("This is not a plain ERC-20 token: its Transfer events have another shape.");
  return { block, index: Number(l.logIndex), from: `0x${t[1].slice(26)}`.toLowerCase() as Address, to: `0x${t[2].slice(26)}`.toLowerCase() as Address, value: BigInt(l.data!) };
}

/** `at` = first block not handed out yet, `own` = events proven here directly, `sum` = events proven in its parts. */
type Range = { a: number; b: number; at: number; up: Range | null; own: number; sum: number; least: number };

/**
 * All Transfer events of one token between two blocks. A range the node will not answer in one piece is read again in halves.
 *  - Refused because of too many events: the halves wait until the other large pieces are done. Such a refusal already counts, so
 *    when the refused ranges prove more events than `max`, the read ends at once instead of downloading them first.
 *  - Refused without a reason: the halves come next, so a node that refuses everything is asked down to one block and the read
 *    ends there. Other ranges are cut to the width that was answered only when it is their turn, so the queue stays short.
 */
export async function readTransfers(io: Io, opts: { token: Address; from: number; to: number; max: number; span?: number; step?: Progress["step"]; onProgress?: (p: Progress) => void }): Promise<Transfer[]> {
  const { token, from, to, max } = opts;
  const parts: { from: number; to: number; logs: Transfer[] }[] = [];
  const range = (a: number, b: number, up: Range | null): Range => ({ a, b, at: a, up, own: 0, sum: 0, least: 0 });
  const all = range(from, to, null);
  const top = Math.max(1, Math.min(MAX_SPAN, opts.span ?? MAX_SPAN));
  /** Read in order; the first entry may be half handed out. */
  const line: Range[] = from <= to ? [all] : [];
  let next = 0;
  /** Halves of ranges refused without a reason: the newest first, before `line`. */
  const deep: Range[] = [];
  let waiting = 0;
  /** Widest range worth asking for, learned from refusals without a reason; grows again after some answers in a row. */
  let widest = top;
  let answered = 0;
  let refusedInARow = 0;
  let reads = 0;
  let count = 0;
  let covered = 0;
  let failed: unknown = null;

  /** The next range to ask for, at most `widest` blocks. The rest of a wider one stays where it is. */
  function take(): Range | null {
    const r = deep.length ? deep[deep.length - 1] : line[next];
    if (!r) return null;
    const last = r.b - r.at + 1 <= widest;
    const piece = last && r.at === r.a ? r : range(r.at, last ? r.b : r.at + widest - 1, r);
    r.at = piece.b + 1;
    if (last) {
      if (deep.length) deep.pop();
      else next++;
    }
    return piece;
  }
  /** Notes that a range holds at least `n` events and carries that up. */
  function atLeast(r: Range, n: number) {
    r.own = n;
    for (let x: Range | null = r; x; x = x.up) {
      const least = Math.max(x.own, x.sum);
      if (x.up) x.up.sum += least - x.least;
      x.least = least;
    }
    if (all.least > max) throw new TooMuchHistory(tooMuch(max));
  }
  const read = async (r: Range) => {
    const { a, b } = r;
    if (++reads > MAX_LOG_READS) throw new IncompleteRead("The chain answers only in very small pieces, so this read was ended. Use the command-line tool with another RPC.");
    const got = await ask(io, "eth_getLogs", [{ address: token, topics: [TRANSFER], fromBlock: hex(a), toBlock: hex(b) }]);
    if (failed) return;
    if (got.ok && !Array.isArray(got.value)) throw new IncompleteRead("The chain gave an unreadable answer.");
    const logs = got.ok ? (got.value as RawLog[]) : null;
    const generic = !got.ok && got.why !== "many";
    refusedInARow = generic ? refusedInARow + 1 : 0;
    if (refusedInARow > MAX_REFUSED_IN_A_ROW) throw new IncompleteRead("The chain refuses this read, so there is no result.");
    // An answer at the limit may have been cut there, so it is read again in halves like a refused one.
    if (!logs || logs.length >= MAX_LOGS_PER_ANSWER) {
      if (a === b) throw new IncompleteRead(`Block ${a} could not be read completely.`);
      const mid = Math.floor((a + b) / 2);
      if (generic) {
        answered = 0;
        widest = Math.max(1, Math.min(widest, Math.ceil((b - a + 1) / 2)));
        deep.push(range(mid + 1, b, r), range(a, mid, r));
      } else {
        atLeast(r, logs ? logs.length : MAX_LOGS_PER_ANSWER + 1);
        line.push(range(a, mid, r), range(mid + 1, b, r));
      }
      if (deep.length + line.length - next > MAX_QUEUE) throw new IncompleteRead("The chain refuses too many parts of this read, so there is no result.");
      return;
    }
    const list = logs.map((l) => parseLog(l, token, a, b));
    count += list.length;
    atLeast(r, list.length);
    parts.push({ from: a, to: b, logs: list });
    covered += b - a + 1;
    if (widest < top && b - a + 1 >= widest && list.length < MAX_LOGS_PER_ANSWER / 2 && ++answered >= 4) {
      answered = 0;
      widest = Math.min(top, widest * 2);
    }
    opts.onProgress?.({ step: opts.step ?? "transfers", done: covered, of: to - from + 1, transfers: count });
  };
  const worker = async () => {
    while (!failed) {
      io.check?.();
      const r = take();
      if (r) {
        waiting++;
        await read(r).finally(() => waiting--);
      } else if (waiting === 0) return;
      // The other worker may still split its range.
      else await new Promise<void>((done) => setTimeout(done, 1));
    }
  };
  await Promise.all(Array.from({ length: IN_FLIGHT }, () => worker().catch((e) => { failed ??= e; })));
  if (failed) throw failed;

  // Coverage: the parts must tile the range without a gap or an overlap.
  parts.sort((x, y) => x.from - y.from);
  let at = from;
  for (const p of parts) {
    if (p.from !== at) throw new IncompleteRead("Some blocks were not read, so there is no result.");
    at = p.to + 1;
  }
  if (at !== to + 1) throw new IncompleteRead("Some blocks were not read, so there is no result.");
  // A range said to hold more than one answer has to give that many in its halves.
  if (count < all.least) throw new IncompleteRead("The chain named more events than it gave, so there is no result.");
  const out = parts.flatMap((p) => p.logs.sort((x, y) => x.block - y.block || x.index - y.index));
  for (let i = 1; i < out.length; i++) {
    if (out[i].block === out[i - 1].block && out[i].index === out[i - 1].index) throw new IncompleteRead("The chain repeated an event, so there is no result.");
  }
  return out;
}

export async function headBlock(io: Io): Promise<number> {
  return Number(await must(io, "eth_blockNumber", [])) - HEAD_MARGIN;
}
export async function blockHash(io: Io, n: number): Promise<`0x${string}`> {
  const b = (await must(io, "eth_getBlockByNumber", [hex(n), false])) as { hash?: string; number?: string } | null;
  if (!b?.hash || Number(b.number) !== n) throw new IncompleteRead(`Block ${n} could not be read.`);
  return b.hash.toLowerCase() as `0x${string}`;
}

/**
 * What an address holds: nothing, contract code, or the 23-byte marker of a wallet that delegates (EIP-7702). A delegating wallet
 * still counts as a wallet.
 */
export type CodeState = "none" | "code" | "delegated";
export const codeState = (code: string): CodeState => (code === "0x" ? "none" : code.length === 48 && code.toLowerCase().startsWith("0xef0100") ? "delegated" : "code");

/** Reads the code of every address now. All of them, or an error. */
export async function readCode(io: Io, accounts: Address[], onProgress?: (p: Progress) => void, transfers = 0): Promise<Map<Address, CodeState>> {
  const out = new Map<Address, CodeState>();
  let i = 0;
  const worker = async () => {
    while (i < accounts.length) {
      const a = accounts[i++];
      const code = await must(io, "eth_getCode", [a, "latest"]);
      if (typeof code !== "string" || !/^0x([0-9a-fA-F]{2})*$/.test(code)) throw new IncompleteRead("The code of an address could not be read.");
      out.set(a, codeState(code));
      onProgress?.({ step: "code", done: out.size, of: accounts.length, transfers });
    }
  };
  await Promise.all(Array.from({ length: Math.max(IN_FLIGHT, Math.min(50, accounts.length)) }, worker));
  return out;
}
