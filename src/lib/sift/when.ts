import { IncompleteRead, must, type Io } from "./read";

const read = async (io: Io, n: number): Promise<number> => {
  const b = (await must(io, "eth_getBlockByNumber", [`0x${n.toString(16)}`, false])) as { timestamp?: string; number?: string } | null;
  if (!b?.timestamp || Number(b.number) !== n) throw new IncompleteRead(`Block ${n} could not be read.`);
  return Number(b.timestamp);
};
export const blockTime = read;

/** The last block whose time is not after `time` (seconds), found by halving between 1 and `head`. */
export async function blockAt(io: Io, time: number, head: number): Promise<number> {
  let lo = 1;
  let hi = head;
  let [tLo, tHi] = await Promise.all([read(io, lo), read(io, hi)]);
  if (tHi <= time) return hi;
  if (tLo > time) return 0;
  for (let i = 0; hi - lo > 1; i++) {
    // Guess by proportion first (blocks come at an even pace), halve every third time so it always ends.
    const guess = i % 3 === 2 ? Math.floor((lo + hi) / 2) : lo + Math.floor(((time - tLo) / Math.max(1, tHi - tLo)) * (hi - lo));
    const mid = Math.min(hi - 1, Math.max(lo + 1, guess));
    const t = await read(io, mid);
    if (t <= time) [lo, tLo] = [mid, t];
    else [hi, tHi] = [mid, t];
  }
  return lo;
}
