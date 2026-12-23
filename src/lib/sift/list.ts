import { bytesToHex, concatHex, encodeAbiParameters, hexToBytes, keccak256, padHex, toHex } from "viem";
import { MAX_RECIPIENTS } from "./limits";
import type { Address } from "./rules";

/*
 * The recipient list and its Merkle tree, byte for byte what StockSiftDrops.readList computes: entries sorted by (kind, address),
 * leaf = keccak(keccak(abi.encode(index, kind, account, amount))), pairs sorted before hashing, an odd node moves up unchanged.
 */
export const WALLET = 0;
export const KEY = 1;
export type Kind = typeof WALLET | typeof KEY;
export type Entry = { kind: Kind; account: Address; amount: bigint };
type Hex = `0x${string}`;

const ENTRY = 37;
const sortKey = (e: Entry) => `${e.kind}${e.account}`;

export function sortEntries(entries: Entry[]): Entry[] {
  const out = entries.map((e) => ({ ...e, account: e.account.toLowerCase() as Address })).sort((a, b) => (sortKey(a) < sortKey(b) ? -1 : 1));
  for (let i = 0; i < out.length; i++) {
    if (out[i].amount <= 0n || out[i].amount >= 1n << 128n) throw new Error(`Entry ${i + 1} has no valid amount.`);
    if (i > 0 && sortKey(out[i]) === sortKey(out[i - 1])) throw new Error(`${out[i].account} is in the list twice.`);
  }
  return out;
}

export function packList(entries: Entry[]): Hex {
  if (entries.length === 0 || entries.length > MAX_RECIPIENTS) throw new Error(`A distribution has between 1 and ${MAX_RECIPIENTS} recipients.`);
  return concatHex(entries.flatMap((e) => [toHex(e.kind, { size: 1 }), padHex(e.account, { size: 20 }), toHex(e.amount, { size: 16 })]));
}

export function unpackList(hex: Hex): Entry[] {
  const b = hexToBytes(hex);
  if (b.length === 0 || b.length % ENTRY !== 0) throw new Error("The published list is not readable.");
  const out: Entry[] = [];
  for (let i = 0; i < b.length; i += ENTRY) {
    out.push({ kind: b[i] as Kind, account: bytesToHex(b.subarray(i + 1, i + 21)), amount: BigInt(bytesToHex(b.subarray(i + 21, i + 37))) });
  }
  return out;
}

const LEAF = [{ type: "uint256" }, { type: "uint8" }, { type: "address" }, { type: "uint256" }] as const;
export const leafOf = (index: number, e: Entry): Hex => keccak256(keccak256(encodeAbiParameters(LEAF, [BigInt(index), e.kind, e.account, e.amount])));
const pair = (a: Hex, b: Hex): Hex => keccak256(a < b ? concatHex([a, b]) : concatHex([b, a]));

/** Every level of the tree, leaves first. */
export function treeOf(entries: Entry[]): Hex[][] {
  const levels: Hex[][] = [entries.map((e, i) => leafOf(i, e))];
  while (levels[levels.length - 1].length > 1) {
    const l = levels[levels.length - 1];
    const next: Hex[] = [];
    for (let i = 0; i < l.length; i += 2) next.push(i + 1 < l.length ? pair(l[i], l[i + 1]) : l[i]);
    levels.push(next);
  }
  return levels;
}
export const rootOf = (entries: Entry[]): Hex => treeOf(entries).at(-1)![0];

export function proofFrom(tree: Hex[][], index: number): Hex[] {
  const out: Hex[] = [];
  let i = index;
  for (const level of tree.slice(0, -1)) {
    const s = i ^ 1;
    if (s < level.length) out.push(level[s]);
    i >>= 1;
  }
  return out;
}
export const totalOf = (entries: Entry[]) => entries.reduce((s, e) => s + e.amount, 0n);
