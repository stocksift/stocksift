import { BRAND, CHAIN, TOKEN, explorerAddress, hasGithub } from "@/config/brand";
import { CONTRACT, LIMITS, isLive } from "@/config/contracts";
import { TOO_BUSY } from "@/config/busy.generated";
import { LISTED_TOKENS } from "@/config/tokens.generated";
import { MAX_TRANSFERS } from "@/lib/sift/limits";

export const dynamic = "force-static";
const PAGES = [["/sift", "sift a token's holders, no wallet needed"], ["/new", "publish and fund a distribution"], ["/claim", "open a claim, check an address"], ["/rules", "rules in order, limits, issuer powers"], ["/evidence", "addresses, hashes, measurements"], ["/roadmap", "built and planned"], ["/token", "the token"]];
export function GET() {
  const body = `# ${BRAND.name}

> ${BRAND.slogan} ${BRAND.tagline}

Network: ${CHAIN.name}, chain id ${CHAIN.id}
Contract StockSiftDrops: ${isLive() ? `${CONTRACT.drops} ${explorerAddress(CONTRACT.drops)}` : "not deployed yet; sifting works, publishing and claiming do not"}
Token: ${BRAND.symbol}, ${TOKEN.isLive ? BRAND.ca : "TBA (not launched; any token sold under this name today is not ours)"}. Not needed to use the site.

## What it does
It replays a token's Transfer events, applies published rules (minimum balance, holding period, contracts, names left out, limit) and gives a Merkle root. The contract takes the rules, the list and the full amount in one transaction. Recipients claim one of ${LISTED_TOKENS.length - 1} stock tokens or USDG until a deadline; the rest goes back to the creator.

## Limits
- ${LIMITS.recipients} recipients, ${LIMITS.minHours} hour to ${LIMITS.maxDays} days
- ${MAX_TRANSFERS.browser} transfers of history in a browser, ${MAX_TRANSFERS.api} through the API
- ${TOO_BUSY.size} of the ${LISTED_TOKENS.length} accepted tokens have more transfers than that and are refused at once; sift the token of a community instead
- A read that fails, or does not add up to the token's supply and balances, is an error and never a result. A matching pair of transfers (out and back) that a node leaves out in two separate reads is not noticed
- Reasons per address and "Rebuild this list" exist for lists made by a sift, not for hand-written lists or claim codes. The addresses a creator calls contracts are looked up again in the chain, and the page says so when there is no code
- Stock tokens are tokenised debt notes of Robinhood Assets (Jersey) Limited without shareholder rights, not offered to US persons. The issuer can pause, block and burn. ${BRAND.name} is not affiliated with it, and is not a government program.

## Pages
${PAGES.map(([p, d]) => `- [${p}](${BRAND.url}${p}): ${d}`).join("\n")}

## Data
- ${BRAND.url}/api/proof : the facts above as JSON
- ${BRAND.url}/api/board : supply and Chainlink price of the listed tokens
- POST ${BRAND.url}/api/sift : {"token":"0x…","min":"1000000000000000000","each":"100000000000000000"}, amounts in smallest units; optional block, holdFrom, share (instead of each), limit, keepContracts, exclude
${hasGithub ? `\nSource: ${BRAND.github}\n` : ""}`;
  return new Response(body, { headers: { "content-type": "text/plain; charset=utf-8" } });
}
