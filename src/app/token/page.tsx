import { CaPill } from "@/components/site/CaPill";
import { PageHead } from "@/components/site/PageHead";
import { BRAND, CHAIN, LAUNCHPAD, TOKEN, buyUrl, chartUrl } from "@/config/brand";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({ path: "/token", title: "The $STOCKSIFT token | STOCKSIFT", description: TOKEN.isLive ? "The only address of the $STOCKSIFT token, and what it does and does not do." : "The $STOCKSIFT token is not launched yet. What it does and does not do." });
export default function Page() {
  return (
    <>
      <PageHead tag={TOKEN.isLive ? "Launched" : "Not launched yet"} title={`The ${BRAND.symbol} token`}>{BRAND.name} works without it. Nobody needs the token to sift, publish, claim or check.</PageHead>
      <div className="wrap grid grid-cols-1 gap-8 pb-24 lg:grid-cols-2">
        <section className="panel">
          <h2 className="h-sec">Address</h2>
          <div className="mt-5"><CaPill testid="token-ca" /></div>
          <p className="mt-5">{TOKEN.isLive ? `This is its only address, on ${CHAIN.name}. Anything else with this name is not ours.` : `Any token sold under this name today is not ours. The one real address will appear here, on ${CHAIN.name}.`}</p>
          {TOKEN.isLive ? <p className="mt-5 flex flex-wrap gap-3"><a className="btn" href={buyUrl()} target="_blank" rel="noreferrer">Trade on {LAUNCHPAD.name}</a><a className="btn line" href={chartUrl(BRAND.ca) ?? "#"} target="_blank" rel="noreferrer">Chart on DEXTools</a></p> : null}
          <p className="hint mt-5">It gives no claim on anything, and its price can fall to zero.</p>
        </section>
        <section className="panel">
          <p className="flex items-center justify-between gap-3"><span className="h-sec font-head font-bold">Token features</span><span className="tag dark">Concept</span></p>
          <p className="mt-4 text-muted">Ideas. None of this is built, and none has a date.</p>
          <ul className="mt-3">
            <li className="border-b border-line py-4"><b className="text-[18px]">Longer lists</b><p className="text-muted">Distributions with more than 500 recipients, split over several vaults.</p></li>
            <li className="py-4"><b className="text-[18px]">Own look</b><p className="text-muted">A claim page with the giver&apos;s name, colours and picture.</p></li>
          </ul>
        </section>
      </div>
    </>
  );
}
