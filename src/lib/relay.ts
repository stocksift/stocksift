import { toEventSelector, toFunctionSelector } from "viem";
import { CONTRACT } from "@/config/contracts";
import { LISTED_TOKENS } from "@/config/tokens.generated";
import { DROPS_ABI } from "@/lib/abi";
import { MAX_SPAN } from "@/lib/sift/limits";
import { TRANSFER } from "@/lib/sift/read";
import { MULTICALL3 } from "@/lib/sift/run";

/*
 * Rules for the JSON-RPC relay, kept apart from the route so they can be tested. Every request is priced in units; each network has
 * a budget and the whole site has a ceiling. Only the request shapes the site itself issues pass:
 *   - eth_call / eth_estimateGas to StockSiftDrops, the listed tokens and their feeds; and eth_call of the plain read functions of
 *     any other ERC-20, because any token can be sifted;
 *   - eth_call of aggregate3 on Multicall3, opened here: every inner call has to pass the same rules by itself, is paid for, and
 *     may not be another multicall;
 *   - eth_getLogs for the Transfer events of one address, or the events of StockSiftDrops;
 *   - receipts, blocks without transactions, code, balance, fees, chain id. Nothing is ever sent from here.
 */
export const MAX_CALLS = 25;
/** Inner calls of one aggregate3. The balance check of a sift sends 250. */
export const MAX_INNER = 250;
/** Bytes of call data one inner call may carry; the reads of a sift need 36. */
const MAX_INNER_DATA = 100;
/** What every request costs before anything about it is looked at, so refused requests are limited too. */
export const MIN_UNITS = 1;
/**
 * Most gas a relayed call may use, also written into calls that name none. Measured in contracts/test/StockSiftGas.t.sol: the
 * largest possible create (500 recipients, 32 KB of rules) needs 2.3 M, a claim under 0.15 M. The rest is room for the L1 data
 * part that this chain adds to an estimate.
 */
export const MAX_GAS = 8_000_000;
export const MAX_BODY = 260_000;
/**
 * Units per ten minutes. The heaviest sift a browser runs without a holding period costs at most 3,960: about 70 log reads (1,400),
 * 2,000 balances in 8 multicalls (520), 2,000 code lookups (2,000), 40 others; a page visit costs under 60. A holding period reads
 * its blocks twice: 100,000 transfers with 90 days took 83 log reads in a simulation (4,220 units). Only a sift at every limit at
 * once, with all transfers in one hour, can need more; through the relay it then ends as an error, never as a shorter list. `networks` is how many single budgets one
 * /24 or /48 may use together: 3 x 4,500 = 13,500, under a quarter of what the whole site may use.
 */
export const BUDGET = { units: 4_500, windowSec: 600, networks: 3, siteUnits: 60_000 };
/** A full list of 500 recipients with the largest rules document. */
const MAX_CALL_DATA = 120_000;
/** Characters of call data in one whole request. */
const MAX_BATCH_DATA = 160_000;

const CALL_KEYS = new Set(["from", "to", "gas", "gasPrice", "maxFeePerGas", "maxPriorityFeePerGas", "value", "data", "nonce", "type", "chainId"]);
const LOG_KEYS = new Set(["address", "topics", "fromBlock", "toBlock"]);
const NUMBER = /^0x(0|[1-9a-fA-F][0-9a-fA-F]{0,12})$/;
const BLOCK_TAG = /^(latest|0x(0|[1-9a-fA-F][0-9a-fA-F]{0,12}))$/;
const WORD = /^0x[0-9a-fA-F]{64}$/;
const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const HEX = /^0x([0-9a-fA-F]{2})*$/;

export const COST: Record<string, number> = {
  eth_call: 2, eth_estimateGas: 3, eth_getLogs: 20, eth_getTransactionReceipt: 1, eth_blockNumber: 1, eth_getBalance: 1, eth_chainId: 1,
  eth_gasPrice: 1, eth_getBlockByNumber: 1, eth_getCode: 1,
};
const PLAIN_READS = new Set(["name()", "symbol()", "decimals()", "totalSupply()", "balanceOf(address)"].map((s) => toFunctionSelector(s)));
const OWN_TOPICS = new Set(DROPS_ABI.filter((x) => x.type === "event").map((x) => toEventSelector(x)));

export function readTargets(): Set<string> {
  return new Set([CONTRACT.drops, ...LISTED_TOKENS.flatMap((t) => [t.token, t.feed])].filter(Boolean).map((a) => a.toLowerCase()));
}

export type Call = { jsonrpc?: string; id?: unknown; method: string; params?: unknown[] };
const gasOf = (g: unknown) => (typeof g === "string" && /^0x[0-9a-fA-F]{1,16}$/.test(g) ? Number(BigInt(g)) : Infinity);

const AGGREGATE3 = "0x82ad56cb";
type InnerCall = { target: string; data: string };

/**
 * Reads aggregate3 call data straight from the hex, without a decoder. Only the standard layout passes: list at 0x20, a length of
 * 1..MAX_INNER, elements one after the other with no gap, overlap, reuse or rest. The length is checked first and every element
 * moves the position forward, so the work is bounded by the size of the text whatever the offsets say.
 */
export function readAggregate(data: string): InnerCall[] | null {
  if (data.slice(0, 10).toLowerCase() !== AGGREGATE3) return null;
  const end = (data.length - 10) / 64;
  if (!Number.isInteger(end) || end < 7) return null;
  const word = (i: number) => (i < end ? data.slice(10 + i * 64, 74 + i * 64) : "");
  // A word that is not a small number (over 2^32) is never a valid length or offset here.
  const num = (i: number) => (/^0{56}[0-9a-fA-F]{8}$/.test(word(i)) ? parseInt(word(i).slice(56), 16) : -1);
  const n = num(1);
  if (num(0) !== 32 || n < 1 || n > MAX_INNER || 2 + n * 5 > end) return null;
  const out: InnerCall[] = [];
  let at = 2 + n;
  for (let k = 0; k < n; k++) {
    if (num(2 + k) !== (at - 2) * 32) return null;
    const size = num(at + 3);
    if (!/^0{24}[0-9a-fA-F]{40}$/.test(word(at)) || (num(at + 1) !== 0 && num(at + 1) !== 1) || num(at + 2) !== 96 || size < 4 || size > MAX_INNER_DATA) return null;
    const words = Math.ceil(size / 32);
    if (at + 4 + words > end) return null;
    const body = data.slice(10 + (at + 4) * 64, 10 + (at + 4 + words) * 64);
    if (/[^0]/.test(body.slice(size * 2))) return null;
    out.push({ target: `0x${word(at).slice(24).toLowerCase()}`, data: `0x${body.slice(0, size * 2)}` });
    at += 4 + words;
  }
  return at === end ? out : null;
}

/** Number of inner calls, or why the multicall is refused. */
function openMulticall(data: string, targets: Set<string>): number | string {
  const calls = readAggregate(data);
  if (!calls) return "Unsupported multicall.";
  for (const c of calls) {
    if (c.target === MULTICALL3) return "A multicall inside a multicall is not relayed.";
    if (!allowedTarget("eth_call", c.target, c.data, targets)) return "Target not served by this relay.";
  }
  return calls.length;
}

const allowedTarget = (method: string, to: string, data: string, targets: Set<string>) =>
  targets.has(to) || (method === "eth_call" && data.length <= 74 && PLAIN_READS.has(data.slice(0, 10).toLowerCase() as `0x${string}`));

/** Why a call is refused, or how many calls a multicall holds (0 for any other call). */
function badCall(method: string, params: unknown[], targets: Set<string>): string | number {
  if (params.length > 2) return "State overrides are not relayed.";
  const tx = params[0] as Record<string, unknown> | undefined;
  if (!tx || typeof tx !== "object" || Array.isArray(tx)) return "A call is needed.";
  // Exact field names only: the node reads them without case, so "TO" would override "to".
  for (const k of Object.keys(tx)) if (!CALL_KEYS.has(k)) return "Unsupported call field.";
  const to = typeof tx.to === "string" ? tx.to.toLowerCase() : "";
  const data = tx.data === undefined ? "0x" : tx.data;
  if (typeof data !== "string" || !HEX.test(data)) return "Bad call data.";
  if (!ADDRESS.test(to)) return "A target address is needed.";
  if (data.length > MAX_CALL_DATA) return "Call data too large.";
  let inner: number | string = 0;
  if (to === MULTICALL3) {
    if (method !== "eth_call") return "A multicall is only relayed as a read.";
    inner = openMulticall(data, targets);
    if (typeof inner === "string") return inner;
  } else if (!allowedTarget(method, to, data, targets)) return "Target not served by this relay.";
  if (tx.value !== undefined && gasOf(tx.value) !== 0) return "Value is not relayed.";
  if (tx.gas !== undefined && gasOf(tx.gas) > MAX_GAS) return "Gas above the relay cap.";
  if (tx.from !== undefined && !(typeof tx.from === "string" && ADDRESS.test(tx.from))) return "Bad sender.";
  if (params[1] !== undefined && !(typeof params[1] === "string" && BLOCK_TAG.test(params[1]))) return "Unsupported block tag.";
  return inner;
}

function badLogs(params: unknown[]): string | null {
  const f = params[0] as Record<string, unknown> | undefined;
  if (params.length !== 1 || !f || typeof f !== "object" || Array.isArray(f)) return "A log filter is needed.";
  for (const k of Object.keys(f)) if (!LOG_KEYS.has(k)) return "Unsupported filter field.";
  if (typeof f.address !== "string" || !ADDRESS.test(f.address)) return "Logs are relayed for one address at a time.";
  if (typeof f.fromBlock !== "string" || typeof f.toBlock !== "string" || !NUMBER.test(f.fromBlock) || !NUMBER.test(f.toBlock)) return "Block numbers are needed.";
  const span = Number(f.toBlock) - Number(f.fromBlock) + 1;
  if (span < 1 || span > MAX_SPAN) return "Block range too wide.";
  const t = f.topics;
  if (!Array.isArray(t) || typeof t[0] !== "string") return "An event topic is needed.";
  if (t.length === 1 && t[0].toLowerCase() === TRANSFER) return null;
  const own = CONTRACT.drops !== "" && f.address.toLowerCase() === CONTRACT.drops.toLowerCase() && OWN_TOPICS.has(t[0].toLowerCase() as `0x${string}`);
  if (own && t.length <= 2 && (t[1] === undefined || (typeof t[1] === "string" && WORD.test(t[1])))) return null;
  return "Only Transfer events and this site's own events are relayed.";
}

const innerUnits = (n: number) => Math.ceil(n / 4);
/** Units of a call this server makes itself for a caller (the sift route). */
export function costOf(c: Call): number {
  const tx = c.method === "eth_call" ? (c.params?.[0] as { to?: string; data?: string } | undefined) : undefined;
  return (COST[c.method] ?? 1) + (tx?.to?.toLowerCase() === MULTICALL3 ? innerUnits(readAggregate(tx.data ?? "")?.length ?? MAX_INNER) : 0);
}

/** The call as it is forwarded: a gas limit is always present and never above MAX_GAS. */
export function withGas(c: Call): { method: string; params: unknown[] } {
  const params = c.params ?? [];
  if (c.method !== "eth_call" && c.method !== "eth_estimateGas") return { method: c.method, params };
  const tx = params[0] as Record<string, unknown>;
  return { method: c.method, params: [{ ...tx, gas: tx.gas ?? `0x${MAX_GAS.toString(16)}` }, ...params.slice(1)] };
}

/** Checks a batch and returns its cost in units, or the reason it is refused. */
export function checkBatch(calls: Call[], targets = readTargets()): { units: number } | { error: string } {
  if (calls.length === 0 || calls.length > MAX_CALLS) return { error: `Between 1 and ${MAX_CALLS} calls per request.` };
  // The size of the whole batch comes before any look inside a call.
  let size = 0;
  for (const c of calls) {
    const data = (c?.params as { data?: unknown }[] | undefined)?.[0]?.data;
    size += typeof data === "string" ? data.length : 0;
  }
  if (size > MAX_BATCH_DATA) return { error: "Call data too large." };
  let units = 0;
  for (const c of calls) {
    if (!c || typeof c.method !== "string" || !Object.hasOwn(COST, c.method)) return { error: "Method not allowed." };
    if (c.params !== undefined && !Array.isArray(c.params)) return { error: "params must be an array." };
    const params = c.params ?? [];
    let why: string | null = null;
    if (c.method === "eth_call" || c.method === "eth_estimateGas") {
      const got = badCall(c.method, params, targets);
      if (typeof got === "string") why = got;
      else units += innerUnits(got);
    }
    else if (c.method === "eth_getLogs") why = calls.length === 1 ? badLogs(params) : "Logs are asked for on their own.";
    else if (c.method === "eth_getBlockByNumber") why = params[1] === false && typeof params[0] === "string" && BLOCK_TAG.test(params[0]) ? null : "Blocks are relayed without full transactions.";
    else if (c.method === "eth_getTransactionReceipt") why = typeof params[0] === "string" && WORD.test(params[0]) ? null : "A transaction hash is needed.";
    else if (c.method === "eth_getCode" || c.method === "eth_getBalance") why = typeof params[0] === "string" && ADDRESS.test(params[0]) && (params[1] === undefined || params[1] === "latest") ? null : "An address is needed.";
    else if (params.length > 0) why = "This method takes no parameters.";
    if (why) return { error: why };
    units += COST[c.method];
  }
  return { units };
}

export type RpcAnswer = { result: unknown } | { error: { code: number; message: string; data?: string } } | { down: true };
export type RelayDeps = {
  /** Charges the caller's budgets; returns the refusal message, or null when allowed. */
  charge: (units: number) => Promise<string | null>;
  one: (method: string, params: unknown[]) => Promise<RpcAnswer>;
  many: (calls: { method: string; params: unknown[] }[]) => Promise<(unknown | null)[]>;
};

/**
 * The relay's whole decision, without I/O of its own: a minimum price before the body is even read, then shape and price, then the
 * rest of the price, and only then the RPC.
 */
export async function runRelay(source: Call | Call[] | (() => Promise<Call | Call[] | { status: number; error: string }>), deps: RelayDeps): Promise<{ status: number; body: unknown }> {
  const early = await deps.charge(MIN_UNITS);
  if (early) return { status: 429, body: { error: early } };
  const body = typeof source === "function" ? await source() : source;
  if (body && "status" in body) return { status: body.status, body: { error: body.error } };
  const calls = Array.isArray(body) ? body : [body];
  const checked = checkBatch(calls);
  if ("error" in checked) return { status: 400, body: { error: checked.error } };
  const refused = checked.units > MIN_UNITS ? await deps.charge(checked.units - MIN_UNITS) : null;
  if (refused) return { status: 429, body: { error: refused } };
  if (!Array.isArray(body)) {
    const { method, params } = withGas(body);
    const a = await deps.one(method, params);
    if ("down" in a) return { status: 502, body: { error: "The chain could not be reached." } };
    return { status: 200, body: { jsonrpc: "2.0", id: body.id ?? null, ...a } };
  }
  try {
    const results = await deps.many(calls.map(withGas));
    return { status: 200, body: calls.map((c, i) => (results[i] === null ? { jsonrpc: "2.0", id: c.id ?? null, error: { code: -32000, message: "RPC refused the request" } } : { jsonrpc: "2.0", id: c.id ?? null, result: results[i] })) };
  } catch {
    return { status: 502, body: { error: "The chain could not be reached." } };
  }
}
