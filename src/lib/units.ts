/* Amounts are whole numbers of the token's smallest unit everywhere; these two functions are the only way in and out. */

/** "1,250.5" -> 1250500000000000000n; null when it is not a number that fits the decimals. */
export function parseAmount(text: string, decimals: number): bigint | null {
  const m = text.trim().replace(/,(?=\d{3}(\D|$))/g, "").match(/^(\d*)(?:\.(\d*))?$/);
  if (!m || (m[1] === "" && !m[2])) return null;
  const frac = m[2] ?? "";
  if (frac.length > decimals) return null;
  return BigInt(m[1] || "0") * 10n ** BigInt(decimals) + BigInt(frac.padEnd(decimals, "0") || "0");
}

/** Never rounds up. A value too small for `max` digits is written as "<0.0001". */
export function amount(v: bigint, decimals: number, max = 4): string {
  const one = 10n ** BigInt(decimals);
  const whole = v / one;
  const frac = (v % one).toString().padStart(decimals, "0").slice(0, max).replace(/0+$/, "");
  if (v > 0n && whole === 0n && !frac) return `<0.${"0".repeat(Math.max(0, max - 1))}1`;
  return whole.toLocaleString("en-US") + (frac ? `.${frac}` : "");
}
/** Every digit, for inputs and downloads. */
export function exact(v: bigint, decimals: number): string {
  const one = 10n ** BigInt(decimals);
  const frac = (v % one).toString().padStart(decimals, "0").replace(/0+$/, "");
  return (v / one).toString() + (frac ? `.${frac}` : "");
}
