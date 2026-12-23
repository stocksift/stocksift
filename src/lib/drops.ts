import { decodeEventLog, encodeEventTopics, hexToString, keccak256, type Abi } from "viem";
import { CONTRACT } from "@/config/contracts";
import { DROPS_ABI, ERC20_ABI } from "@/lib/abi";
import { read, readMany, rpcCall, type Read } from "@/lib/client";
import { rootOf, totalOf, unpackList, type Entry } from "@/lib/sift/list";
import { readRules, type Address } from "@/lib/sift/rules";
import type { PublishedRules } from "@/lib/verdict";

/* One distribution, read from the chain alone: the contract's record, then the published rules and list, checked against it. */
export type Drop = {
  id: number;
  creator: Address;
  token: Address;
  vault: Address;
  deadline: number;
  createdAt: number;
  createdBlock: number;
  snapshotBlock: number;
  recipients: number;
  claimedCount: number;
  total: bigint;
  claimedAmount: bigint;
  root: `0x${string}`;
  rulesHash: `0x${string}`;
  owed: bigint;
  held: bigint;
};
export type FullDrop = Drop & { rules: PublishedRules; rulesText: string; entries: Entry[]; claimed: boolean[] };
export class NoSuchDrop extends Error {}

const abi = DROPS_ABI as unknown as Abi;
const at = (fn: string, args: readonly unknown[]): Read => ({ to: CONTRACT.drops, abi, fn, args });

export async function dropCount(): Promise<number> {
  return Number(await read<bigint>(at("dropCount", [])));
}

export async function loadDrop(id: number): Promise<Drop> {
  if (id < 1 || id > (await dropCount())) throw new NoSuchDrop(`There is no distribution with number ${id}.`);
  const [d, f] = await Promise.all([
    read<Record<string, unknown> & { token: Address }>(at("drops", [BigInt(id)])),
    read<[bigint, bigint]>(at("funding", [BigInt(id)])),
  ]);
  const n = (k: string) => Number(d[k] as bigint);
  return {
    id,
    creator: d.creator as Address,
    token: d.token.toLowerCase() as Address,
    vault: d.vault as Address,
    deadline: n("deadline"),
    createdAt: n("createdAt"),
    createdBlock: n("createdBlock"),
    snapshotBlock: n("snapshotBlock"),
    recipients: n("recipients"),
    claimedCount: n("claimedCount"),
    total: d.total as bigint,
    claimedAmount: d.claimedAmount as bigint,
    root: d.root as `0x${string}`,
    rulesHash: d.rulesHash as `0x${string}`,
    owed: f[0],
    held: f[1],
  };
}

export async function loadClaimed(id: number, count: number): Promise<boolean[]> {
  const words = await readMany(Array.from({ length: Math.ceil(count / 256) }, (_, w) => at("claimedWord", [BigInt(id), BigInt(w)])));
  if (words.some((w) => typeof w !== "bigint")) throw new Error("The claim record could not be read completely. Try again.");
  return Array.from({ length: count }, (_, i) => (((words[i >> 8] as bigint) >> BigInt(i & 255)) & 1n) === 1n);
}

type RawLog = { topics: [`0x${string}`, ...`0x${string}`[]]; data: `0x${string}` };
export async function loadFull(id: number): Promise<FullDrop> {
  const d = await loadDrop(id);
  const topics = encodeEventTopics({ abi: DROPS_ABI, eventName: "Published", args: { id: BigInt(id) } });
  const block = `0x${d.createdBlock.toString(16)}`;
  const [logs, claimed] = await Promise.all([rpcCall<RawLog[]>("eth_getLogs", [{ address: CONTRACT.drops, topics, fromBlock: block, toBlock: block }]), loadClaimed(id, d.recipients)]);
  if (!Array.isArray(logs) || logs.length !== 1) throw new Error("The published list could not be read from the chain. Try again.");
  const { args } = decodeEventLog({ abi: DROPS_ABI, eventName: "Published", topics: logs[0].topics, data: logs[0].data });
  const { rules: rulesHex, list } = args as unknown as { rules: `0x${string}`; list: `0x${string}` };
  const entries = unpackList(list);
  // The record in the contract decides: a node that answered with another list is caught here.
  if (rootOf(entries) !== d.root || totalOf(entries) !== d.total || entries.length !== d.recipients || keccak256(rulesHex) !== d.rulesHash) throw new Error("The list that was read does not match the contract, so it is not shown.");
  const rulesText = hexToString(rulesHex);
  let rules: PublishedRules;
  try {
    rules = readRules(rulesText);
  } catch {
    // Someone can publish through the contract directly with any text as rules. The list and its claims still work.
    rules = { kind: "unread" };
  }
  return { ...d, rules, rulesText, entries, claimed };
}

export type TokenInfo = { token: Address; symbol: string; name: string; decimals: number };
export async function tokenInfo(token: Address): Promise<TokenInfo> {
  const r = await readMany((["symbol", "name", "decimals", "totalSupply"] as const).map((fn) => ({ to: token, abi: ERC20_ABI as unknown as Abi, fn })));
  if (typeof r[2] !== "number" || typeof r[3] !== "bigint") throw new Error("There is no ERC-20 token at this address on Robinhood Chain.");
  // Names come from strangers' contracts: control characters out, length capped.
  const clean = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, "").slice(0, max) : "");
  return { token, symbol: clean(r[0], 16) || "?", name: clean(r[1], 48) || "Unnamed token", decimals: r[2] };
}
