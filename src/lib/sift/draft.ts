import { MAX_RECIPIENTS } from "./limits";
import { REASONS, type Address, type Reason } from "./rules";
import type { Draft, RunResult } from "./run";

/* Reads a draft that arrives as JSON (the API) and writes a result as JSON (the API and the command line). Whole numbers as text. */
const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const whole = (v: unknown) => (typeof v === "string" && /^[1-9][0-9]{0,77}$/.test(v) ? BigInt(v) : null);
const block = (v: unknown) => (typeof v === "number" && Number.isSafeInteger(v) && v >= 0 ? v : null);

export function readDraft(b: Record<string, unknown>): Draft | { error: string } {
  if (typeof b.token !== "string" || !ADDRESS.test(b.token)) return { error: "token must be an address." };
  const min = whole(b.min);
  if (min === null) return { error: "min must be a whole number of the token's smallest unit, as text." };
  if (b.block != null && !block(b.block)) return { error: "block must be a block number." };
  if (b.holdFrom != null && block(b.holdFrom) === null) return { error: "holdFrom must be a block number." };
  const each = whole(b.each);
  const share = whole(b.share);
  if ((each === null) === (share === null)) return { error: "Give either each (the same for everyone) or share (a total split by balance), as text." };
  const limit = b.limit ?? MAX_RECIPIENTS;
  if (typeof limit !== "number" || !Number.isInteger(limit) || limit < 1 || limit > MAX_RECIPIENTS) return { error: `limit must be between 1 and ${MAX_RECIPIENTS}.` };
  const list = b.exclude ?? [];
  if (!Array.isArray(list) || list.length > MAX_RECIPIENTS) return { error: "exclude must be a short list." };
  const exclude: Draft["exclude"] = [];
  for (const e of list as { a?: unknown; why?: unknown }[]) {
    if (typeof e?.a !== "string" || !ADDRESS.test(e.a) || typeof e.why !== "string" || !Object.hasOwn(REASONS, e.why)) return { error: `Every entry of exclude needs a (address) and why (${Object.keys(REASONS).join(", ")}).` };
    exclude.push({ a: e.a.toLowerCase() as Address, why: e.why as Reason });
  }
  if (new Set(exclude.map((e) => e.a)).size !== exclude.length) return { error: "An address is in exclude twice." };
  return {
    token: b.token.toLowerCase() as Address,
    block: block(b.block),
    min,
    holdFrom: block(b.holdFrom),
    dropContracts: b.keepContracts !== true,
    exclude,
    limit,
    split: each !== null ? { mode: "equal", each } : { mode: "share", total: share! },
  };
}

export function describeRun(r: RunResult) {
  return {
    complete: true,
    root: r.root,
    total: r.total.toString(),
    snapshotBlock: r.rules.block,
    transfers: r.tally.transfers,
    holders: r.sifted.holders,
    checkedAgainstSupplyAtBlock: r.suppliedAt,
    rules: r.rulesText,
    recipients: r.sifted.in.map((x) => ({ account: x.account, balance: x.balance.toString(), amount: x.amount.toString() })),
    leftOut: r.sifted.out.slice(0, 2_000).map((x) => ({ account: x.account, balance: x.balance.toString(), why: x.why, ...(x.reason ? { reason: x.reason } : {}) })),
    leftOutCount: r.sifted.out.length,
  };
}
