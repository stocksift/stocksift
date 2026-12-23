import { amount } from "@/lib/units";

/* Stock tokens carry a multiplier (18 decimals) for splits and dividends: units = tokens x multiplier. Amounts on this site are tokens. */
const ONE = 10n ** 18n;
export function multiplierWords(symbol: string, decimals: number, multiplier: bigint | null, tokens: bigint | null): string | null {
  if (multiplier === null) return `The unit multiplier of ${symbol} could not be read just now. If it is not 1, one token counts as more or less than one unit.`;
  if (multiplier === ONE) return null;
  const sum = tokens ? ` ${amount(tokens, decimals, 8)} ${symbol} here is ${amount((tokens * multiplier) / ONE, decimals, 6)} units.` : "";
  return `Amounts here are tokens. One ${symbol} token counts as ${amount(multiplier, 18, 6)} units: its issuer set this multiplier for splits and dividends, and some wallets show units.${sum}`;
}
