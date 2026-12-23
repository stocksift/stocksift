import { BRAND, CHAIN, TOKEN } from "@/config/brand";
import { CONTRACT, EVIDENCE_TXS, LIMITS, isLive } from "@/config/contracts";
import { TOO_BUSY } from "@/config/busy.generated";
import { LISTED_TOKENS, TOKENS_READ_TO } from "@/config/tokens.generated";
import sums from "@/lib/contracts/sums.json";
import { dropCount } from "@/lib/drops-server";
import { allowPublic, tooMany } from "@/lib/guard";
import { publicError } from "@/lib/server/public-error";
import { ok } from "@/lib/server/respond";
import { getStore } from "@/lib/server/store";
import { HEAD_MARGIN, MAX_CANDIDATES, MAX_LOGS_PER_ANSWER, MAX_SPAN, MAX_TRANSFERS } from "@/lib/sift/limits";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/* GET /api/proof: what the site states, with the address or number behind it. */
export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "proof", 20, 400))) return tooMany();
  const distributions = isLive() ? await dropCount().catch((e) => ({ error: publicError("count", e) })) : 0;
  return ok(
    {
      project: BRAND.name,
      what: BRAND.description,
      chain: { name: CHAIN.name, id: CHAIN.id },
      contract: { deployed: isLive(), address: CONTRACT.drops || null, deployBlock: CONTRACT.deployBlock || null, sourceCreationCodeSha256: sums },
      powers: { owner: null, admin: null, fee: 0, pause: false, upgrade: false, creatorCanCancelEarly: false },
      distributions,
      limits: { recipientsPerDistribution: LIMITS.recipients, claimPeriodHours: LIMITS.minHours, claimPeriodDays: LIMITS.maxDays, transfersRead: MAX_TRANSFERS, listedTokensOverTheBrowserLimit: TOO_BUSY.size, addressesChecked: MAX_CANDIDATES, blocksPerRequest: MAX_SPAN, logsPerAnswer: MAX_LOGS_PER_ANSWER, blocksBehindHead: HEAD_MARGIN },
      token: { symbol: BRAND.symbol, address: TOKEN.isLive ? BRAND.ca : null, neededToUseTheSite: false },
      listedTokens: { readToBlock: TOKENS_READ_TO, tokens: LISTED_TOKENS.map((t) => ({ symbol: t.symbol, address: t.token, feed: t.feed || null })) },
      evidenceTxs: EVIDENCE_TXS,
    },
    15,
  );
}
