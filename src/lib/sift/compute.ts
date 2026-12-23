import { NotCountable, type Transfer } from "./read";
import type { Address, Reason, SiftRules } from "./rules";
import { sortEntries, WALLET, type Entry } from "./list";

/* Pure arithmetic: transfers in, verdicts out. No clock, no randomness, no network. */
export const ZERO = "0x0000000000000000000000000000000000000000" as Address;
/** Addresses nobody can spend from. Part of rules version 1, so the list never changes. */
export const BURN = new Set<string>([ZERO, "0x000000000000000000000000000000000000dead", "0x0000000000000000000000000000000000000001", "0xdead000000000000000042069420694206942069"]);

export type Holding = { balance: bigint; lowest: bigint };
export type Tally = {
  /** Every address that ever held the token up to the snapshot, with its balance there. */
  at: Map<Address, Holding>;
  /** Balances after the last transfer that was read (for the check against totalSupply). */
  latest: Map<Address, bigint>;
  transfers: number;
};

/** Replays transfers in chain order. `lowest` = smallest balance from the end of holdFrom to the snapshot. */
export function tally(transfers: Transfer[], block: number, holdFrom: number | null): Tally {
  const bal = new Map<Address, bigint>();
  const low = new Map<Address, bigint>();
  const start = holdFrom ?? block;
  let started = false;
  let at: Map<Address, Holding> | null = null;
  let used = 0;
  const snapshot = () => new Map([...bal].map(([a, b]) => [a, { balance: b, lowest: started ? (low.get(a) ?? 0n) : b }]));
  const begin = () => {
    for (const [a, b] of bal) low.set(a, b);
    started = true;
  };
  let last = -1;
  for (const t of transfers) {
    if (t.block < last) throw new Error("Transfers are not in chain order.");
    last = t.block;
    if (!started && t.block > start) begin();
    if (!at && t.block > block) at = snapshot();
    if (!at) used++;
    if (t.from === t.to) continue;
    if (t.from !== ZERO) {
      const b = (bal.get(t.from) ?? 0n) - t.value;
      if (b < 0n) throw new NotCountable("This token moves balances without a Transfer event, so its holders can not be counted from events.");
      bal.set(t.from, b);
      if (started && b < (low.get(t.from) ?? 0n)) low.set(t.from, b);
    }
    if (t.to !== ZERO) {
      bal.set(t.to, (bal.get(t.to) ?? 0n) + t.value);
      if (started && !low.has(t.to)) low.set(t.to, 0n);
    }
  }
  if (!started) begin();
  if (!at) at = snapshot();
  return { at, latest: bal, transfers: used };
}

export type Why = "burn" | "below" | "dipped" | "contract" | "left-out" | "over-limit" | "too-small";
export type Out = { account: Address; balance: bigint; lowest: bigint; why: Why; reason?: Reason };
export type In = { account: Address; balance: bigint; lowest: bigint; amount: bigint };
export type Sifted = { holders: number; in: In[]; out: Out[]; entries: Entry[] };

const byBalance = (a: { balance: bigint; account: string }, b: { balance: bigint; account: string }) =>
  a.balance === b.balance ? (a.account < b.account ? -1 : 1) : a.balance > b.balance ? -1 : 1;

/** Addresses that pass the balance rules: the ones whose code has to be looked up. */
export function candidates(t: Tally, r: Pick<SiftRules, "min" | "holdFrom">): Address[] {
  return [...t.at].filter(([a, h]) => !BURN.has(a) && h.balance >= r.min && (r.holdFrom === null || h.lowest >= r.min)).map(([a]) => a).sort();
}

/** Applies the rules in their fixed order. Each holder gets exactly one answer: in, or the first rule that stopped it. */
export function applyRules(t: Tally, r: SiftRules): Sifted {
  const contracts = new Set<string>(r.contracts.drop ? r.contracts.list : []);
  const excluded = new Map(r.exclude.map((e) => [e.a, e.why]));
  const out: Out[] = [];
  const pass: { account: Address; balance: bigint; lowest: bigint }[] = [];
  let holders = 0;
  for (const [account, h] of t.at) {
    if (h.balance === 0n) continue;
    holders++;
    const x = { account, balance: h.balance, lowest: h.lowest };
    if (BURN.has(account)) out.push({ ...x, why: "burn" });
    else if (h.balance < r.min) out.push({ ...x, why: "below" });
    else if (r.holdFrom !== null && h.lowest < r.min) out.push({ ...x, why: "dipped" });
    else if (contracts.has(account)) out.push({ ...x, why: "contract" });
    else if (excluded.has(account)) out.push({ ...x, why: "left-out", reason: excluded.get(account) });
    else pass.push(x);
  }
  pass.sort(byBalance);
  for (const x of pass.splice(r.limit)) out.push({ ...x, why: "over-limit" });
  const sum = pass.reduce((s, x) => s + x.balance, 0n);
  const kept: In[] = [];
  for (const x of pass) {
    const amount = r.split.mode === "equal" ? r.split.each : (r.split.total * x.balance) / sum;
    if (amount === 0n) out.push({ ...x, why: "too-small" });
    else kept.push({ ...x, amount });
  }
  out.sort(byBalance);
  return { holders, in: kept, out, entries: sortEntries(kept.map((x) => ({ kind: WALLET, account: x.account, amount: x.amount }))) };
}
