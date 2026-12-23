"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { encodeFunctionData } from "viem";
import { explorerAddress, explorerTx, shortAddress } from "@/config/brand";
import { CONTRACT, bySymbol, listedToken } from "@/config/contracts";
import { Multiplier } from "@/components/drop/Multiplier";
import { IssuerNote, TxLink } from "@/components/drop/Notes";
import { useDrop } from "@/components/drop/useDrop";
import { Progress } from "@/components/sift/Progress";
import { Result } from "@/components/sift/Result";
import { RulesWords } from "@/components/sift/RulesWords";
import { useWalletModal } from "@/components/wallet/WalletButton";
import { useWallet } from "@/components/wallet/WalletProvider";
import { DROPS_ABI } from "@/lib/abi";
import { browserIo, countSources } from "@/lib/browserIo";
import { explain, precheck, rpcCall, waitForReceipt } from "@/lib/client";
import { tokenInfo, type TokenInfo } from "@/lib/drops";
import { MAX_TRANSFERS } from "@/lib/sift/limits";
import { codeState, type CodeState, type Progress as P } from "@/lib/sift/read";
import { rebuild, recheckContracts, type Recheck, type RunResult } from "@/lib/sift/run";
import { amount, exact } from "@/lib/units";
import { rebuiltVerdict, rulesProblem } from "@/lib/verdict";
import { NO_GUARANTEE, answerFor, contractWords, left, save, when } from "@/lib/words";

type Rebuilt = Recheck & { r: RunResult; same: boolean; source: string };

export function DropPage({ id, ask }: { id: number; ask: string }) {
  const { d, error, reload, now } = useDrop(id);
  const { address, onChain, switchNetwork, sendTransaction } = useWallet();
  const { open } = useWalletModal();
  const [info, setInfo] = useState<TokenInfo | null>(null);
  const [who, setWho] = useState(ask);
  const [p, setP] = useState<P | null>(null);
  const [busy, setBusy] = useState<"" | "rebuild" | "reclaim">("");
  const [done, setDone] = useState<Rebuilt | null>(null);
  const [fail, setFail] = useState<string | null>(null);
  const [note, setNote] = useState<{ hash: string; text: string } | null>(null);
  const [more, setMore] = useState(20);
  const source = d?.rules.kind === "sift" ? d.rules.token : null;
  useEffect(() => {
    if (source) tokenInfo(source).then(setInfo, () => undefined);
  }, [source]);
  const asked = who.trim().toLowerCase() as `0x${string}`;
  const named = d?.rules.kind === "sift" && d.rules.contracts.drop && d.rules.contracts.list.includes(asked);
  // The creator's word that an address is a contract is checked the moment somebody asks about it.
  const [code, setCode] = useState<{ a: string; state: CodeState | null } | null>(null);
  useEffect(() => {
    if (!named) return;
    let dead = false;
    const set = (state: CodeState | null) => !dead && setCode({ a: asked, state });
    rpcCall<string>("eth_getCode", [asked, "latest"]).then((c) => set(typeof c === "string" && c.startsWith("0x") ? codeState(c) : null), () => set(null));
    return () => {
      dead = true;
    };
  }, [named, asked]);

  if (error && !d) return <div className="wrap pb-24"><p className="note mx-auto max-w-[620px]" data-testid="drop-error">{error}</p></div>;
  if (!d) return <div className="wrap pb-24"><p className="hint text-center" role="status">Reading the distribution from the chain</p></div>;
  const t = listedToken(d.token) ?? bySymbol("SPCX");
  const n = (v: bigint) => `${amount(v, t.decimals, 8)} ${t.symbol}`;
  const closed = now > d.deadline;
  const a = asked;
  const valid = /^0x[0-9a-f]{40}$/.test(a);
  const index = valid ? d.entries.findIndex((e) => e.account === a) : -1;
  const why = valid && index < 0 && done?.same ? answerFor(done.r.sifted, a, done.code) : null;
  const problem = rulesProblem(d.rules, d.snapshotBlock);
  const verdict = done ? rebuiltVerdict(done.same, done, problem) : null;

  async function again() {
    if (!d || d.rules.kind !== "sift") return;
    setBusy("rebuild");
    setFail(null);
    setDone(null);
    setP(null);
    try {
      const source = countSources();
      const r = await rebuild(browserIo(), d.rules, { max: MAX_TRANSFERS.browser, onProgress: setP });
      const c = await recheckContracts(browserIo(), r, setP);
      setDone({ ...c, r: { ...r, code: c.code }, same: r.root === d.root, source: source() });
    } catch (e) {
      setFail(`${(e as Error).message}`);
    } finally {
      setBusy("");
    }
  }
  async function reclaim() {
    if (!d) return;
    if (!address) return open();
    if (!onChain) return switchNetwork();
    setBusy("reclaim");
    setFail(null);
    try {
      const data = encodeFunctionData({ abi: DROPS_ABI, functionName: "reclaim", args: [BigInt(d.id)] });
      await precheck(address, CONTRACT.drops, data);
      const hash = await sendTransaction({ to: CONTRACT.drops, data });
      const r = await waitForReceipt(hash);
      if (!r.ok) throw new Error("The transaction was included but failed, so nothing moved.");
      setNote({ hash, text: "The rest went back to the creator." });
      await reload();
    } catch (e) {
      setFail(explain(e));
    } finally {
      setBusy("");
    }
  }
  const csv = () => ["index,kind,address,amount,claimed", ...d.entries.map((e, i) => `${i},${e.kind ? "code" : "wallet"},${e.account},${exact(e.amount, t.decimals)},${d.claimed[i] ? "yes" : "no"}`)].join("\n");

  return (
    <div className="wrap grid grid-cols-1 gap-8 pb-24 lg:grid-cols-[1fr_360px]">
      <div className="grid min-w-0 content-start gap-8">
        <section className="panel" id="check" style={{ scrollMarginTop: 96 }}>
          <h2 className="h-sec">Check an address</h2>
          <input className="in mono mt-5" aria-label="Address to check" value={who} onChange={(e) => setWho(e.target.value)} placeholder="0x…" spellCheck={false} autoComplete="off" data-testid="drop-ask" />
          {who && !valid ? <p className="hint mt-2">An address is 0x and 40 characters.</p> : null}
          {valid ? (
            <div className="note mt-4" data-testid="drop-answer">
              {index >= 0 ? (
                <p><b>In: {n(d.entries[index].amount)}.</b> {d.claimed[index] ? "Already claimed." : closed ? "Not claimed before the deadline." : "Not claimed yet."} {d.rules.kind === "sift" ? "It is on the published list." : d.rules.kind === "list" ? "The creator wrote this address on the list." : "The published rules are not readable, so there is no reason to show."}</p>
              ) : (
                <>
                  <p><b>Out.</b> {why && !why.in ? why.text : "This address is not on the list."}{why && !why.in && why.balance !== null && info ? ` Balance at the snapshot: ${amount(why.balance, info.decimals)} ${info.symbol}.` : ""}</p>
                  {!why && named ? <p data-testid="named-contract">{code?.a === a ? contractWords(a, code.state ? new Map([[asked, code.state]]) : null).long : "The creator listed this as a contract. Looking for code there now."}</p> : null}
                  {!why && d.rules.kind === "sift" ? <button type="button" className="btn sm mt-3" disabled={busy !== ""} onClick={again} data-testid="drop-why">Find out why</button> : null}
                  {d.rules.kind === "list" ? <p>The creator wrote this list by hand, so there is no rule to name.</p> : null}
                  {d.rules.kind === "unread" ? <p>The published rules are not readable, so there is no reason to show.</p> : null}
                </>
              )}
            </div>
          ) : null}
        </section>

        <section className="panel" id="rebuild" style={{ scrollMarginTop: 96 }}>
          <h2 className="h-sec">Rules</h2>
          {problem ? <p className="err mt-5" role="alert" data-testid="rules-problem">{problem}</p> : null}
          <div className="mt-5"><RulesWords rules={d.rules} info={info} give={t} /></div>
          {d.rules.kind === "sift" ? (
            <>
              <button type="button" className="btn mt-6" disabled={busy !== ""} onClick={again} data-testid="rebuild">{busy === "rebuild" ? "Rebuilding" : "Rebuild this list"}</button>
              <p className="hint mt-2">This page reads the history again, applies these rules and compares the root with the contract. No wallet needed. It works for tokens with up to {MAX_TRANSFERS.browser.toLocaleString("en-US")} transfers.</p>
            </>
          ) : null}
          {busy === "rebuild" ? <div className="mt-5"><Progress p={p} /></div> : null}
          {fail ? <p className="err mt-5" role="alert" data-testid="drop-fail">{fail}</p> : null}
          {done ? (
            <div className="mt-6" data-testid="rebuilt">
              <p className={verdict?.good ? "note" : "err"} data-testid="rebuilt-verdict"><b>{verdict?.title}</b> {verdict?.text}</p>
              {d.rules.kind === "sift" && d.rules.contracts.drop ? (
                <p className="mt-3 text-[15px]" data-testid="contracts-check">
                  {done.code && done.code.size > 0 && done.noCodeNow.length + done.delegatedNow.length === 0 ? "Every address named as a contract has code now. " : ""}
                  {done.code === null ? "The addresses named as contracts could not be looked up just now. " : ""}
                  {done.noCodeNow.length ? `Named as a contract, but there is no code now: ${done.noCodeNow.join(", ")}. An honest list has none of these, except when a contract was destroyed later. ` : ""}
                  {done.delegatedNow.length ? `Named as a contract, but now a wallet that delegates (EIP-7702): ${done.delegatedNow.join(", ")}. ` : ""}
                  {done.codeNow === null ? "Whether a contract was treated as a wallet could not be read. " : ""}
                  {done.codeNow?.length === 0 ? "No address treated as a wallet has contract code now." : ""}
                  {done.codeNow?.length ? `Has code today but was treated as a wallet: ${done.codeNow.join(", ")}. Code can be added later, so this alone proves nothing.` : ""}
                </p>
              ) : null}
              <details className="mt-4"><summary className="cursor-pointer font-semibold">Everyone in and out</summary><div className="mt-4"><Result r={done.r} info={info} give={t} /></div></details>
              <p className="hint mt-4" data-testid="rebuilt-source">{done.source}</p>
              <p className="hint mt-2">{NO_GUARANTEE}</p>
            </div>
          ) : null}
          <details className="mt-6"><summary className="cursor-pointer font-semibold">Published rules, as written on chain</summary><pre className="mono mt-3 max-h-64 overflow-auto whitespace-pre-wrap rounded-lg bg-panel p-4">{d.rulesText}</pre></details>
        </section>

        <section className="panel">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="h-sec">The list</h2>
            <button type="button" className="btn line sm" onClick={() => save(`stocksift-${d.id}.csv`, csv(), "text/csv")}>Download as CSV</button>
          </div>
          <table className="rows mt-4" data-testid="drop-list">
            <thead><tr><th>Recipient</th><th>Gets</th><th className="r">State</th></tr></thead>
            <tbody>
              {d.entries.slice(0, more).map((e, i) => (
                <tr key={i}>
                  <td>{e.kind ? <span className="hint">Claim code {shortAddress(e.account)}</span> : <a className="mono hover:underline" href={explorerAddress(e.account)} target="_blank" rel="noreferrer">{shortAddress(e.account, 8, 6)}</a>}</td>
                  <td>{amount(e.amount, t.decimals, 6)}</td>
                  <td className="r">{d.claimed[i] ? "Claimed" : closed ? "Not claimed" : "Open"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {d.entries.length > more ? <button type="button" className="btn line sm mt-4" onClick={() => setMore(more + 100)}>Show more</button> : null}
        </section>
      </div>

      <aside className="grid content-start gap-8">
        <section className="panel" data-testid="drop-facts">
          <p className="font-head text-[32px] leading-tight font-extrabold" style={{ overflowWrap: "anywhere" }}>{n(d.total)}</p>
          <p className="text-muted">For {d.recipients} {d.recipients === 1 ? "recipient" : "recipients"}</p>
          <Multiplier t={t} tokens={d.total} />
          <div className="bar mt-5"><i style={{ width: `${(d.claimedCount / d.recipients) * 100}%` }} /></div>
          <p className="mt-1.5 font-head text-[14px] font-bold" data-testid="drop-claimed">{d.claimedCount} of {d.recipients} claimed</p>
          <dl className="facts mt-4">
            {([["Deadline", `${when(d.deadline)} (${closed ? "closed" : `${left(d.deadline - now)} left`})`], ["Still owed", n(d.owed)], ["Held now", n(d.held)]] as const).map(([k, v]) => <div key={k} className="grid-cols-[6.5rem_minmax(0,1fr)]!"><dt>{k}</dt><dd>{v}</dd></div>)}
            <div className="grid-cols-[6.5rem_minmax(0,1fr)]!"><dt>Creator</dt><dd><TxLink href={explorerAddress(d.creator)}><span className="mono">{shortAddress(d.creator)}</span></TxLink></dd></div>
            <div className="grid-cols-[6.5rem_minmax(0,1fr)]!"><dt>Vault</dt><dd><TxLink href={explorerAddress(d.vault)}><span className="mono">{shortAddress(d.vault)}</span></TxLink></dd></div>
            <div className="grid-cols-[6.5rem_minmax(0,1fr)]!"><dt>Root</dt><dd className="mono" data-testid="drop-root">{d.root}</dd></div>
          </dl>
          {!closed && d.held < d.owed ? <p className="err mt-4" data-testid="short">The vault holds less than it owes. The issuer of the token has burned some here, so the last claims will fail.</p> : null}
          {closed ? (
            d.held > 0n ? (
              <>
                <button type="button" className="btn mt-5 w-full" disabled={busy !== ""} onClick={reclaim} data-testid="reclaim">{busy === "reclaim" ? "Check your wallet" : "Return the rest to the creator"}</button>
                <p className="hint mt-2">Anyone may send this; the tokens can only go to {shortAddress(d.creator)}.</p>
              </>
            ) : <p className="note mt-5">Nothing is left. The rest went back to the creator, or everything was claimed.</p>
          ) : <Link href={`/claim/${d.id}`} className="btn mt-5 w-full" data-testid="to-claim">Open the claim page</Link>}
          {note ? <p className="note mt-4" role="status" data-testid="reclaim-done">{note.text} <TxLink href={explorerTx(note.hash)}>Transaction</TxLink></p> : null}
        </section>
        <IssuerNote symbol={t.symbol} />
      </aside>
    </div>
  );
}
