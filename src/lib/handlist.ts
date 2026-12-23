import { MAX_RECIPIENTS } from "@/lib/sift/limits";
import type { Address } from "@/lib/sift/rules";
import { parseAmount } from "@/lib/units";

export type HandEntry = { account: Address; amount: bigint };
/** Reads "address amount" lines (space, comma, semicolon or tab between them). The first bad line is named; nothing is skipped. */
export function readHandList(text: string, decimals: number, each: bigint | null): { ok: HandEntry[] } | { error: string } {
  const ok: HandEntry[] = [];
  const seen = new Set<string>();
  for (const [i, raw] of text.split("\n").entries()) {
    const l = raw.trim();
    if (!l) continue;
    const [a, v, rest] = l.split(/[\s,;]+/);
    if (!/^0x[0-9a-fA-F]{40}$/.test(a) || rest) return { error: `Line ${i + 1} is not an address and an amount.` };
    const amount = v ? parseAmount(v, decimals) : each;
    if (!amount) return { error: `Line ${i + 1} has no valid amount.` };
    if (/^0x0{40}$/.test(a)) return { error: `Line ${i + 1} is the zero address.` };
    if (seen.has(a.toLowerCase())) return { error: `Line ${i + 1} repeats an address.` };
    seen.add(a.toLowerCase());
    ok.push({ account: a.toLowerCase() as Address, amount });
  }
  if (ok.length > MAX_RECIPIENTS) return { error: `${ok.length} addresses; at most ${MAX_RECIPIENTS} fit in one distribution.` };
  return { ok };
}
