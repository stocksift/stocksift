import { isAddress } from "@/config/brand";
import { LISTED_TOKENS } from "@/config/tokens.generated";

/*
 * StockSiftDrops on Robinhood Chain. Every page, the API, llms.txt and `npm run verify-deployment` read DEPLOYED. With an empty
 * address the site says "not deployed yet": sifting works, publishing and claiming do not.
 */
type Addr = `0x${string}` | "";
export type Deployment = { drops: Addr; deployBlock: number };
export const DEPLOYED: Deployment = { drops: "0x8415160c43457fb287451adf920be6a192140a74", deployBlock: 144727932 };

/** Local end-to-end runs (anvil, RPC on 127.0.0.1) may point the site at their own deployment. Ignored on any other RPC. */
const LOCAL_RPC = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/.test(process.env.NEXT_PUBLIC_ROBINHOOD_RPC_URL ?? "");
const LOCAL = process.env.NEXT_PUBLIC_STOCKSIFT_LOCAL ?? "";
export const CONTRACT: Deployment = LOCAL_RPC && isAddress(LOCAL) ? { drops: LOCAL, deployBlock: 0 } : DEPLOYED;
export const isLive = () => isAddress(CONTRACT.drops);
/** One line for the home page while the contract is missing. */
export const NOT_YET = "The contract is not deployed yet: sifting works today, publishing and claiming do not.";
export const NOT_DEPLOYED = "The contract is not deployed yet, so nothing can be published or claimed today. Sifting a token works now.";

/** Distributions funded by the team that the home page shows. Distributions of other people are never listed anywhere. */
export const TEAM_DROPS: number[] = [];
/** Team transactions shown on /evidence once they exist: hash + what it proves. */
export const EVIDENCE_TXS: { hash: `0x${string}`; what: string }[] = [
  { hash: "0x030283987502a2e7b20b01b1e13042d806639f1a89e5f395403be7f6611640ca", what: "Deployment of StockSiftDrops by the team, 7,682,263 gas" },
];

export const LIMITS = { recipients: 500, minHours: 1, maxDays: 365 } as const;
/** Constructor argument of the contract: the listed tokens in this order. */
export const CONSTRUCTOR_TOKENS = LISTED_TOKENS.map((t) => t.token);
const BY_ADDRESS = new Map(LISTED_TOKENS.map((t) => [t.token.toLowerCase(), t]));
export const listedToken = (a: string) => BY_ADDRESS.get(a.toLowerCase());
export const bySymbol = (s: string) => LISTED_TOKENS.find((t) => t.symbol === s)!;
/** "NVIDIA • Robinhood Token" -> "NVIDIA" */
export const plainName = (name: string) => name.replace(/\s*•\s*Robinhood Token$/, "");
/** "NVIDIA (NVDA)", or only the ticker where the list gives no name. */
export const nameAndTicker = (t: { name: string; symbol: string }) => (t.name === t.symbol ? t.symbol : `${plainName(t.name)} (${t.symbol})`);
