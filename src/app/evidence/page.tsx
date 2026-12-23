import Link from "next/link";
import { PageHead } from "@/components/site/PageHead";
import { CHAIN, explorerAddress, explorerTx } from "@/config/brand";
import { CONTRACT, EVIDENCE_TXS, isLive, plainName } from "@/config/contracts";
import { LISTED_TOKENS, TOKENS_READ_TO } from "@/config/tokens.generated";
import sums from "@/lib/contracts/sums.json";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({ path: "/evidence", title: "Evidence | STOCKSIFT", description: "Contract address, code hashes, team transactions, measured limits and the full list of accepted tokens." });
const NOBODY = [["Owner or admin", "None. There is no such role in the code."], ["Fee", "None. There is no code that takes one."], ["Pause or upgrade", "None."], ["Cancel early", "Nobody, including the creator."], ["Return the rest", "Anyone, after the deadline, only to the creator."], ["Change the token list", "Nobody. It is set at deployment."]];
export default function Page() {
  return (
    <>
      <PageHead tag="Check it yourself" title="Evidence">What is deployed, what has been measured, and what does not exist yet.</PageHead>
      <div className="wrap grid grid-cols-1 gap-8 pb-24 lg:grid-cols-2">
        <section className="panel">
          <h2 className="h-sec">Contract</h2>
          <dl className="facts mt-4" data-testid="contract-facts">
            <div><dt>Address</dt><dd>{isLive() ? <a className="u mono" href={explorerAddress(CONTRACT.drops)} target="_blank" rel="noreferrer">{CONTRACT.drops}</a> : "Not deployed yet"}</dd></div>
            <div><dt>Network</dt><dd>{CHAIN.name}, chain id {CHAIN.id}</dd></div>
            <div><dt>Creation code, SHA-256</dt><dd className="mono">{sums.StockSiftDrops}</dd></div>
            <div><dt>Gas</dt><dd>{isLive() && EVIDENCE_TXS.length ? "See the transactions below" : "Not deployed yet, so there is no gas used to show"}</dd></div>
          </dl>
          <p className="hint mt-4">The same facts as JSON: <a className="u" href="/api/proof">/api/proof</a>. A script in the source code compares the deployed code with the repository.</p>
        </section>
        <section className="panel">
          <h2 className="h-sec">Who can do what</h2>
          <dl className="facts mt-4">{NOBODY.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
          <p className="hint mt-4">The issuer of a stock token does have powers. <Link href="/rules#issuer" className="u">Read them</Link>.</p>
        </section>
        <section className="panel">
          <h2 className="h-sec">Transactions by the team</h2>
          {EVIDENCE_TXS.length ? <ul className="mt-4 grid gap-3">{EVIDENCE_TXS.map((x) => <li key={x.hash}>{x.what}<br /><a className="u mono" href={explorerTx(x.hash)} target="_blank" rel="noreferrer">{x.hash}</a></li>)}</ul> : <p className="mt-4">None yet. They will be listed here after deployment, marked as the team&apos;s own.</p>}
        </section>
        <section className="panel">
          <h2 className="h-sec">Measured on 23 December 2026</h2>
          <table className="rows mt-4">
            <thead><tr><th>Token</th><th>Transfers read</th><th className="r">Time</th></tr></thead>
            <tbody>{[["KEYSIGHT", "260, all, with every check", "10 s"], ["RKLB", "51,884, history only", "18 s"], ["NBIS", "91,771, history only", "17 s"], ["SPCX", "over 100,000, stopped", "4 s"]].map(([a, b, c]) => <tr key={a}><td>{a}</td><td>{b}</td><td className="r">{c}</td></tr>)}</tbody>
          </table>
          <p className="hint mt-4">Public RPC of {CHAIN.name}, two requests at a time. One answer holds at most 10,000 events and 10,000,000 blocks. &quot;Stopped&quot; means the refusals of the RPC already proved that the token has more than our limit. &quot;History only&quot; is without the checks of balances and code.</p>
        </section>
        <section className="panel lg:col-span-2">
          <h2 className="h-sec">Accepted tokens ({LISTED_TOKENS.length})</h2>
          <p className="mt-2 text-muted">Read at block {TOKENS_READ_TO.toLocaleString("en-US")}. Each stock token was made by the issuer&apos;s factory, runs its shared code and has a supply. Look-alikes with the same ticker fail this.</p>
          <ul className="mt-5 grid grid-cols-1 gap-x-8 sm:grid-cols-2 lg:grid-cols-3">{LISTED_TOKENS.map((t) => <li key={t.token} className="min-w-0 border-b border-line py-2"><a className="flex min-w-0 items-baseline justify-between gap-3 hover:underline" href={explorerAddress(t.token)} target="_blank" rel="noreferrer"><b className="shrink-0">{t.symbol}</b><span className="truncate text-[14px] text-muted">{t.name === t.symbol ? "" : plainName(t.name)}</span></a></li>)}</ul>
        </section>
      </div>
    </>
  );
}
