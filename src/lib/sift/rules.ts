import { MAX_RECIPIENTS, MAX_RULES_BYTES } from "./limits";

/*
 * The rules document. It is published on chain with the distribution, and its keccak256 is the rulesHash. The same document always
 * gives the same bytes: fixed key order, lower-case addresses, sorted lists, whole numbers as decimal strings, no spaces.
 */
export const CHAIN_ID = 4663;
export type Address = `0x${string}`;

/** Why a creator left an address out. Fixed words, so no free text about a person ends up on chain. */
export const REASONS = {
  team: "Team or creator wallet",
  exchange: "Exchange or custodian",
  paid: "Already received",
  asked: "Asked to be left out",
  other: "Left out by the creator",
} as const;
export type Reason = keyof typeof REASONS;

export type Split = { mode: "equal"; each: bigint } | { mode: "share"; total: bigint };

export type SiftRules = {
  kind: "sift";
  /** ERC-20 whose holders are sifted. */
  token: Address;
  /** Snapshot block and its hash. */
  block: number;
  blockHash: `0x${string}`;
  /** Smallest balance at the snapshot, in the token's smallest unit. */
  min: bigint;
  /** When set, the balance may not have been below `min` at any moment from the end of this block to the snapshot. */
  holdFrom: number | null;
  /** Addresses with code. Read once, at block `at`, and written down, because old code can not be read back later. */
  contracts: { drop: boolean; at: number; list: Address[] };
  exclude: { a: Address; why: Reason }[];
  /** Largest balances first; ties go to the lower address. */
  limit: number;
  split: Split;
};
export type ListRules = { kind: "list" };
export type Rules = SiftRules | ListRules;

export class RulesError extends Error {}

const ADDRESS = /^0x[0-9a-f]{40}$/;
const HASH = /^0x[0-9a-f]{64}$/;
const WHOLE = /^(0|[1-9][0-9]{0,77})$/;

function need(ok: unknown, what: string): asserts ok {
  if (!ok) throw new RulesError(what);
}
const isBlock = (n: unknown): n is number => Number.isSafeInteger(n) && (n as number) >= 0;

export function checkRules(r: Rules): void {
  if (r.kind === "list") return;
  need(r.kind === "sift", "Unknown kind of rules.");
  need(ADDRESS.test(r.token), "The token address is not valid.");
  need(isBlock(r.block) && r.block > 0, "The snapshot block is not valid.");
  need(HASH.test(r.blockHash), "The snapshot block hash is not valid.");
  need(r.min > 0n && r.min < 1n << 256n, "The minimum balance must be above zero.");
  need(r.holdFrom === null || (isBlock(r.holdFrom) && r.holdFrom < r.block), "The holding period must start before the snapshot.");
  need(isBlock(r.contracts.at), "The block of the contract check is not valid.");
  need(r.contracts.drop || r.contracts.list.length === 0, "Contracts are listed but not dropped.");
  need(ascending(r.contracts.list) && r.contracts.list.every((a) => ADDRESS.test(a)), "The contract list is not sorted.");
  need(ascending(r.exclude.map((e) => e.a)) && r.exclude.every((e) => ADDRESS.test(e.a) && Object.hasOwn(REASONS, e.why)), "The list of left-out addresses is not valid.");
  need(Number.isInteger(r.limit) && r.limit >= 1 && r.limit <= MAX_RECIPIENTS, `Between 1 and ${MAX_RECIPIENTS} recipients.`);
  const v = r.split.mode === "equal" ? r.split.each : r.split.mode === "share" ? r.split.total : 0n;
  need(v > 0n && v < 1n << 128n, "The amount to hand out must be above zero.");
}
const ascending = (a: string[]) => a.every((x, i) => i === 0 || a[i - 1] < x);

/** The one text form of a rules document. */
export function writeRules(r: Rules): string {
  checkRules(r);
  if (r.kind === "list") return `{"v":1,"kind":"list","chain":${CHAIN_ID}}`;
  const text = JSON.stringify({
    v: 1,
    kind: "sift",
    chain: CHAIN_ID,
    token: r.token,
    block: r.block,
    blockHash: r.blockHash,
    min: r.min.toString(),
    holdFrom: r.holdFrom,
    contracts: { drop: r.contracts.drop, at: r.contracts.at, list: r.contracts.list },
    exclude: r.exclude.map((e) => ({ a: e.a, why: e.why })),
    limit: r.limit,
    split: r.split.mode === "equal" ? { mode: "equal", each: r.split.each.toString() } : { mode: "share", total: r.split.total.toString() },
  });
  if (text.length > MAX_RULES_BYTES) throw new RulesError("Too many contracts or left-out addresses to publish. Raise the minimum balance.");
  return text;
}

/** Reads a published document. Anything that is not exactly what writeRules would produce is refused. */
export function readRules(text: string): Rules {
  let j: Record<string, unknown>;
  try {
    j = JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new RulesError("The rules are not readable.");
  }
  need(j && typeof j === "object" && j.v === 1 && j.chain === CHAIN_ID, "The rules are for another version or chain.");
  let r: Rules;
  if (j.kind === "list") r = { kind: "list" };
  else {
    const c = j.contracts as { drop: boolean; at: number; list: Address[] };
    const s = j.split as { mode: string; each?: string; total?: string };
    need(typeof j.min === "string" && WHOLE.test(j.min), "The minimum balance is not a whole number.");
    need(c && typeof c === "object" && Array.isArray(c.list) && typeof c.drop === "boolean", "The contract list is missing.");
    need(Array.isArray(j.exclude) && s && typeof s === "object", "The rules are incomplete.");
    const amount = s.mode === "equal" ? s.each : s.total;
    need(typeof amount === "string" && WHOLE.test(amount), "The amount is not a whole number.");
    r = {
      kind: j.kind as "sift",
      token: String(j.token) as Address,
      block: j.block as number,
      blockHash: String(j.blockHash) as Address,
      min: BigInt(j.min),
      holdFrom: j.holdFrom as number | null,
      contracts: { drop: c.drop, at: c.at, list: c.list.map(String) as Address[] },
      exclude: (j.exclude as { a: Address; why: Reason }[]).map((e) => ({ a: e.a, why: e.why })),
      limit: j.limit as number,
      split: s.mode === "equal" ? { mode: "equal", each: BigInt(amount) } : { mode: "share", total: BigInt(amount) },
    };
  }
  need(writeRules(r) === text, "The rules are not in their standard form.");
  return r;
}
