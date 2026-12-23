import { decodeFunctionResult, encodeFunctionData, parseAbi } from "viem";
import { applyRules, candidates, tally, ZERO, type Sifted, type Tally } from "./compute";
import { MAX_CANDIDATES } from "./limits";
import { rootOf, totalOf } from "./list";
import { TOO_BUSY, TOO_BUSY_OVER } from "../../config/busy.generated";
import { ask, blockHash, headBlock, IncompleteRead, must, NotCountable, readCode, readTransfers, tooMuch, TooMuchHistory, type CodeState, type Io, type Progress, type Transfer } from "./read";
import { writeRules, type Address, type Reason, type SiftRules, type Split } from "./rules";

export type Draft = {
  token: Address;
  /** Snapshot block; null = the newest one that can be used. */
  block: number | null;
  min: bigint;
  holdFrom: number | null;
  dropContracts: boolean;
  exclude: { a: Address; why: Reason }[];
  limit: number;
  split: Split;
};
export type RunResult = {
  rules: SiftRules;
  rulesText: string;
  sifted: Sifted;
  tally: Tally;
  root: `0x${string}` | null;
  total: bigint;
  /** Block at which the counted balances were compared with totalSupply() on chain. */
  suppliedAt: number | null;
  supply: bigint | null;
  /** What stood at the addresses the rules call contracts when this program looked. Null = it has not looked, so nothing may be said. */
  code: ReadonlyMap<Address, CodeState> | null;
};
/** Multicall3 at its usual address, on Robinhood Chain too. */
export const MULTICALL3 = "0xca11bde05977b3631167028862be2a173976ca11" as const;
const MULTI = parseAbi(["function aggregate3((address target, bool allowFailure, bytes callData)[] calls) view returns ((bool success, bytes returnData)[])"]);
const BALANCE = parseAbi(["function balanceOf(address account) view returns (uint256)"]);
const PER_CALL = 250;

/** Compares counted balances with balanceOf() on chain at the same block. A missed transfer between two holders keeps the supply
 *  right but not their balances, so both checks are needed. */
async function checkBalances(io: Io, token: Address, who: Address[], latest: Map<Address, bigint>, at: number, o: RunOptions, transfers: number) {
  for (let i = 0; i < who.length; i += PER_CALL) {
    const part = who.slice(i, i + PER_CALL);
    const data = encodeFunctionData({ abi: MULTI, functionName: "aggregate3", args: [part.map((a) => ({ target: token, allowFailure: false, callData: encodeFunctionData({ abi: BALANCE, functionName: "balanceOf", args: [a] }) }))] });
    const got = await ask(io, "eth_call", [{ to: MULTICALL3, data }, `0x${at.toString(16)}`]);
    if (!got.ok || typeof got.value !== "string") throw new IncompleteRead("The balances could not be read back from the token, so the count could not be checked. Try again.");
    const back = decodeFunctionResult({ abi: MULTI, functionName: "aggregate3", data: got.value as `0x${string}` });
    part.forEach((a, k) => {
      if (back[k]?.returnData.length !== 66 || BigInt(back[k].returnData) !== (latest.get(a) ?? 0n)) throw new NotCountable("A balance counted from events differs from the token's own balanceOf, so there is no result. Either an event is missing or this token changes balances without events.");
    });
    o.onProgress?.({ step: "check", done: Math.min(who.length, i + PER_CALL), of: who.length, transfers });
  }
}

export type RunOptions = { max: number; onProgress?: (p: Progress) => void; span?: number };

/** Listed tokens known to be over a limit are refused before anything is asked. Transfers only add up, so such an entry stays true. */
export const knownTooBusy = (token: string, max: number) => max <= TOO_BUSY_OVER && TOO_BUSY.has(token.toLowerCase());

/** Other borders than the first read, so no answer is simply the same one again. */
const SECOND_SPAN = 6_180_339;
/**
 * Balances at the newest block can not show a transfer out and back that is missing as a pair. Such a pair changes a verdict only
 * when one half lies after the start of the holding period (or after the snapshot), so those blocks are read a second time and
 * both reads must agree event by event. A node that leaves out the same pair both times is not noticed; /rules says so.
 */
async function readAgain(io: Io, token: Address, first: Transfer[], from: number, to: number, o: RunOptions) {
  if (from > to) return;
  const one = first.filter((t) => t.block >= from && t.block <= to);
  const two = await readTransfers(io, { token, from, to, max: one.length, span: Math.min(o.span ?? SECOND_SPAN, SECOND_SPAN), step: "again", onProgress: o.onProgress }).catch((e) => {
    if (e instanceof TooMuchHistory) return null; // more events than the first time
    throw e;
  });
  const same = two !== null && one.length === two.length && one.every((t, i) => t.block === two[i].block && t.index === two[i].index && t.from === two[i].from && t.to === two[i].to && t.value === two[i].value);
  if (!same) throw new IncompleteRead("Two reads of the same blocks gave different events, so there is no result. Try again in a minute, or use the command-line tool with another RPC.");
}

const finish = (rules: SiftRules, t: Tally, checked: { at: number; supply: bigint; code: ReadonlyMap<Address, CodeState> } | null): RunResult => {
  const sifted = applyRules(t, rules);
  return { rules, rulesText: writeRules(rules), sifted, tally: t, root: sifted.entries.length ? rootOf(sifted.entries) : null, total: totalOf(sifted.entries), suppliedAt: checked?.at ?? null, supply: checked?.supply ?? null, code: checked?.code ?? null };
};

/**
 * A new sift. The history is read past the snapshot up to the newest block, because there the chain can still be asked for
 * totalSupply() and balanceOf(): when the counted balances differ from either, there is no result.
 */
export async function runSift(io: Io, d: Draft, o: RunOptions): Promise<RunResult> {
  if (knownTooBusy(d.token, o.max)) throw new TooMuchHistory(tooMuch(o.max));
  o.onProgress?.({ step: "blocks", done: 0, of: 1, transfers: 0 });
  const head = await headBlock(io);
  const block = d.block ?? head;
  if (block > head) throw new Error(`Block ${block} is not old enough yet. The newest usable block is ${head}.`);
  if (d.holdFrom !== null && d.holdFrom >= block) throw new Error("The holding period must start before the snapshot.");
  const hash = await blockHash(io, block);
  const transfers = await readTransfers(io, { token: d.token, from: 0, to: head, max: o.max, onProgress: o.onProgress, span: o.span });
  if (transfers.length === 0) throw new NotCountable("There is no token with transfers at this address on Robinhood Chain.");
  const t = tally(transfers, block, d.holdFrom);

  o.onProgress?.({ step: "check", done: 0, of: 1, transfers: transfers.length });
  const got = await ask(io, "eth_call", [{ to: d.token, data: "0x18160ddd" }, `0x${head.toString(16)}`]);
  if (!got.ok || typeof got.value !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(got.value)) throw new IncompleteRead("The token's supply could not be read, so the count could not be checked. Try again.");
  const supply = BigInt(got.value);
  let sum = 0n;
  for (const [a, b] of t.latest) if (a !== ZERO) sum += b;
  if (sum !== supply) throw new NotCountable("The balances counted from events do not add up to the token's supply on chain, so there is no result. Some tokens change balances without events.");

  const who = candidates(t, d);
  if (who.length > MAX_CANDIDATES) throw new Error(`${who.length.toLocaleString("en-US")} addresses pass the balance rule; at most ${MAX_CANDIDATES.toLocaleString("en-US")} can be checked. Raise the minimum balance.`);
  // Every candidate, then the largest other balances up to the same number.
  const extra = [...t.latest].filter(([a, b]) => b > 0n && !who.includes(a)).sort((x, y) => (x[1] > y[1] ? -1 : 1)).slice(0, Math.max(0, 500 - who.length)).map(([a]) => a);
  await checkBalances(io, d.token, [...who, ...extra], t.latest, head, o, transfers.length);
  await readAgain(io, d.token, transfers, (d.holdFrom ?? block) + 1, head, o);
  const at = Number(await must(io, "eth_blockNumber", []));
  const code = d.dropContracts ? await readCode(io, who, o.onProgress, transfers.length) : new Map<Address, CodeState>();
  const list = who.filter((a) => code.get(a) === "code").sort();
  const rules: SiftRules = {
    kind: "sift",
    token: d.token,
    block,
    blockHash: hash,
    min: d.min,
    holdFrom: d.holdFrom,
    contracts: { drop: d.dropContracts, at, list },
    exclude: [...d.exclude].sort((x, y) => (x.a < y.a ? -1 : 1)),
    limit: d.limit,
    split: d.split,
  };
  return finish(rules, t, { at: head, supply, code });
}

/** Repeats a published sift from the chain. The caller compares the root with the one in the contract. */
export async function rebuild(io: Io, rules: SiftRules, o: RunOptions): Promise<RunResult> {
  if (knownTooBusy(rules.token, o.max)) throw new TooMuchHistory(tooMuch(o.max));
  o.onProgress?.({ step: "blocks", done: 0, of: 1, transfers: 0 });
  if ((await blockHash(io, rules.block)) !== rules.blockHash) throw new Error(`Block ${rules.block} has another hash on chain than in the published rules.`);
  const transfers = await readTransfers(io, { token: rules.token, from: 0, to: rules.block, max: o.max, onProgress: o.onProgress, span: o.span });
  if (rules.holdFrom !== null) await readAgain(io, rules.token, transfers, rules.holdFrom + 1, rules.block, o);
  return finish(rules, tally(transfers, rules.block, rules.holdFrom), null);
}

export type Recheck = {
  /** Code of the addresses the rules call contracts, read now. Null = it could not be read. */
  code: ReadonlyMap<Address, CodeState> | null;
  /** Of those: no code now, or only a wallet's delegation. */
  noCodeNow: Address[];
  delegatedNow: Address[];
  /** Has code now, but the rules treated it as a wallet. Null = could not be read. */
  codeNow: Address[] | null;
};
/** The contract list is the creator's word. This reads the code at those addresses now, then at the others that passed the balance
 *  rules. A failed read is reported as such and never as "there is code". */
export async function recheckContracts(io: Io, r: RunResult, onProgress?: (p: Progress) => void): Promise<Recheck> {
  const { drop, list } = r.rules.contracts;
  if (!drop) return { code: new Map(), noCodeNow: [], delegatedNow: [], codeNow: [] };
  const look = (who: Address[]) => readCode(io, who, onProgress, r.tally.transfers).catch(() => null);
  const code = await look(list);
  const named = new Set<string>(list);
  const rest = await look(candidates(r.tally, r.rules).filter((a) => !named.has(a)));
  const those = (m: ReadonlyMap<Address, CodeState>, s: CodeState) => [...m].filter(([, x]) => x === s).map(([a]) => a).sort();
  return { code, noCodeNow: code ? those(code, "none") : [], delegatedNow: code ? those(code, "delegated") : [], codeNow: rest ? those(rest, "code") : null };
}
