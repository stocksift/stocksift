"use client";

import { useState } from "react";
import { explorerAddress } from "@/config/brand";
import type { TokenInfo } from "@/lib/drops";
import type { RunResult } from "@/lib/sift/run";
import { amount, exact } from "@/lib/units";
import { answerFor, save, whyShort } from "@/lib/words";

/** Who is in, who is out, and why. Works on any finished run, new or rebuilt. */
export function Result({ r, info, give }: { r: RunResult; info: TokenInfo | null; give: { symbol: string; decimals: number } }) {
  const [side, setSide] = useState<"in" | "out">("in");
  const [more, setMore] = useState(20);
  const [ask, setAsk] = useState("");
  const dec = info?.decimals ?? 0;
  const sym = info?.symbol ?? "units";
  const ok = /^0x[0-9a-fA-F]{40}$/.test(ask.trim());
  const answer = ok ? answerFor(r.sifted, ask.trim(), r.code) : null;
  const csv = () =>
    [
      "address,balance,answer,amount",
      ...r.sifted.in.map((x) => `${x.account},${exact(x.balance, dec)},in,${exact(x.amount, give.decimals)}`),
      ...r.sifted.out.map((x) => `${x.account},${exact(x.balance, dec)},${whyShort(x, r.code)},0`),
    ].join("\n");
  const rows = side === "in" ? r.sifted.in : r.sifted.out;
  return (
    <div data-testid="result">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[["In", r.sifted.in.length.toLocaleString("en-US")], ["Out", r.sifted.out.length.toLocaleString("en-US")], ["Transfers read", r.tally.transfers.toLocaleString("en-US")], ["Needed in all", `${amount(r.total, give.decimals)} ${give.symbol}`]].map(([k, v]) => (
          <div key={k} className="soft p-4!"><p className="hint">{k}</p><p className="font-head text-[22px] leading-tight font-bold" style={{ overflowWrap: "anywhere" }}>{v}</p></div>
        ))}
      </div>
      <p className="mt-4"><span className="hint">Merkle root</span><br /><span className="mono" data-testid="root">{r.root ?? "none, because nobody is in"}</span></p>
      <label className="field mt-6">
        <span className="flabel">Check an address in this result</span>
        <input className="in mono" value={ask} onChange={(e) => setAsk(e.target.value)} placeholder="0x…" spellCheck={false} autoComplete="off" data-testid="result-ask" />
      </label>
      {ask && !ok ? <p className="hint mt-2">An address is 0x and 40 characters.</p> : null}
      {answer ? (
        <p className="note mt-3" data-testid="result-answer">
          <b>{answer.in ? `In: ${amount(answer.amount, give.decimals, 8)} ${give.symbol}.` : "Out."}</b> {answer.in ? "It passed every rule." : answer.text} {answer.balance !== null ? `Balance at the snapshot: ${amount(answer.balance, dec)} ${sym}.` : ""}
        </p>
      ) : null}
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <div className="seg">
          <button type="button" aria-pressed={side === "in"} onClick={() => { setSide("in"); setMore(20); }}>In ({r.sifted.in.length})</button>
          <button type="button" aria-pressed={side === "out"} onClick={() => { setSide("out"); setMore(20); }} data-testid="show-out">Out ({r.sifted.out.length})</button>
        </div>
        <button type="button" className="btn line sm" onClick={() => save("stocksift-list.csv", csv(), "text/csv")}>Download as CSV</button>
      </div>
      <table className="rows mt-3">
        <thead><tr><th>Address</th><th className="max-sm:hidden">Balance</th><th className="r">{side === "in" ? "Gets" : "Why"}</th></tr></thead>
        <tbody>
          {rows.slice(0, more).map((x) => (
            <tr key={x.account}>
              <td><a className="mono hover:underline" href={explorerAddress(x.account)} target="_blank" rel="noreferrer"><span className="lg:hidden">{x.account.slice(0, 8)}…{x.account.slice(-6)}</span><span className="hidden lg:inline">{x.account}</span></a></td>
              <td className="max-sm:hidden">{amount(x.balance, dec)}</td>
              <td className="r">{"amount" in x ? `${amount(x.amount, give.decimals, 8)} ${give.symbol}` : whyShort(x, r.code)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length === 0 ? <p className="hint mt-3">Nobody.</p> : null}
      {rows.length > more ? <button type="button" className="btn line sm mt-4" onClick={() => setMore(more + 100)}>Show more</button> : null}
    </div>
  );
}
