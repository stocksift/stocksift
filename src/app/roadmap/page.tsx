import { PageHead } from "@/components/site/PageHead";
import { isLive } from "@/config/contracts";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({ path: "/roadmap", title: "Roadmap | STOCKSIFT", description: "What works in this version, and what is planned without a date." });
export default function Page() {
  const now = [
    ["Sift a token", "Works today, without a wallet."],
    ["Publish, claim, return", isLive() ? "Open. The contract is deployed." : "Built. Opens once the contract is deployed."],
    ["Rebuild a list, check an address", isLive() ? "Works for every list made by a sift, up to the history limit." : "Built. Needs a first distribution."],
    ["Claim codes and hand-written lists", isLive() ? "Open." : "Built. Opens with the contract."],
  ];
  const later = [
    ["Sift across several tokens", "One list from holders of more than one token, for example both or either."],
    ["Repeating distributions", "The same rules at a new snapshot every month, each funded and published on its own."],
  ];
  return (
    <>
      <PageHead tag="Two stages" title="Roadmap">Planned things have no date, and they may change.</PageHead>
      <div className="wrap grid grid-cols-1 gap-8 pb-24 lg:grid-cols-2">
        {([["Stage 1", "This version", now], ["Stage 2", "Planned", later]] as const).map(([s, tag, l]) => (
          <section key={s} className="panel">
            <p className="flex items-center justify-between"><span className="font-head text-[28px] font-extrabold">{s}</span><span className={`tag ${tag === "Planned" ? "dark" : ""}`}>{tag}</span></p>
            <ul className="mt-4">{l.map(([a, b]) => <li key={a} className="border-b border-line py-4 last:border-0"><b className="text-[18px]">{a}</b><p className="text-muted">{b}</p></li>)}</ul>
          </section>
        ))}
      </div>
    </>
  );
}
