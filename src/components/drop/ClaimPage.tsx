"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { encodeFunctionData } from "viem";
import { explorerTx } from "@/config/brand";
import { CONTRACT, bySymbol, listedToken } from "@/config/contracts";
import { Multiplier } from "@/components/drop/Multiplier";
import { IssuerNote, TxLink } from "@/components/drop/Notes";
import { useDrop } from "@/components/drop/useDrop";
import { useWalletModal } from "@/components/wallet/WalletButton";
import { useWallet } from "@/components/wallet/WalletProvider";
import { DROPS_ABI } from "@/lib/abi";
import { explain, precheck, waitForReceipt } from "@/lib/client";
import { openCode, signClaim } from "@/lib/codes";
import { proofFrom, treeOf } from "@/lib/sift/list";
import type { Address } from "@/lib/sift/rules";
import { amount } from "@/lib/units";
import { rulesProblem } from "@/lib/verdict";
import { left, when } from "@/lib/words";

const isAddr = (v: string): v is Address => /^0x[0-9a-fA-F]{40}$/.test(v);

export function ClaimPage({ id }: { id: number }) {
  const { d, error, reload, now } = useDrop(id);
  const { address, onChain, switchNetwork, sendTransaction } = useWallet();
  const { open } = useWalletModal();
  const [code, setCode] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [fail, setFail] = useState<string | null>(null);
  const [hash, setHash] = useState<string | null>(null);
  const [got, setGot] = useState(false);
  useEffect(() => {
    // The code sits after the "#", which the browser keeps to itself.
    const read = () => setCode(window.location.hash.length > 1 ? window.location.hash.slice(1) : null);
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  const key = useMemo(() => (code ? openCode(code) : null), [code]);
  const who = (typed.trim() || address || "").toLowerCase();
  const t = d ? listedToken(d.token) ?? bySymbol("SPCX") : null;
  const account = code ? key?.address.toLowerCase() : isAddr(who) ? who : null;
  const index = d && account ? d.entries.findIndex((e) => e.account === account && e.kind === (code ? 1 : 0)) : -1;
  const entry = d && index >= 0 ? d.entries[index] : null;
  const closed = Boolean(d && now > d.deadline);
  const claimed = Boolean(d && index >= 0 && d.claimed[index]) || got;
  const to = code ? who : account;
  const problem = d ? rulesProblem(d.rules, d.snapshotBlock) : null;

  async function claim() {
    if (!d || !entry || !address || !to || !isAddr(to)) return;
    setBusy(true);
    setFail(null);
    try {
      const proof = proofFrom(treeOf(d.entries), index);
      const n = [BigInt(d.id), BigInt(index)] as const;
      const data = code
        ? encodeFunctionData({ abi: DROPS_ABI, functionName: "claimWithKey", args: [...n, entry.account, entry.amount, to, proof, await signClaim(code, CONTRACT.drops as Address, d.id, index, to)] })
        : encodeFunctionData({ abi: DROPS_ABI, functionName: "claim", args: [...n, entry.account, entry.amount, proof] });
      await precheck(address, CONTRACT.drops, data);
      const tx = await sendTransaction({ to: CONTRACT.drops, data });
      setHash(tx);
      const r = await waitForReceipt(tx);
      if (!r.ok) throw new Error("The transaction was included but failed, so nothing was claimed.");
      setGot(true);
      await reload();
    } catch (e) {
      setFail(explain(e));
    } finally {
      setBusy(false);
    }
  }

  if (error && !d) return <div className="wrap pb-24"><p className="note mx-auto max-w-[620px]" data-testid="claim-error">{error}</p></div>;
  if (!d || !t) return <div className="wrap pb-24"><p className="hint text-center" role="status">Reading the distribution from the chain</p></div>;
  return (
    <div className="wrap pb-24">
      <div className="panel mx-auto max-w-[620px]" data-testid="claim-panel">
        <p className="flex flex-wrap items-center justify-between gap-2"><span className="tag">Distribution {d.id}</span><span className="hint">{closed ? `Closed ${when(d.deadline)}` : `${left(d.deadline - now)} left, until ${when(d.deadline)}`}</span></p>
        {code && !key ? <p className="err mt-6">This claim code is not complete. Copy the whole link again, including everything after the # sign.</p> : null}
        {!code || key ? (
          <>
            <label className="field mt-6">
              <span className="flabel">{code ? "Send the tokens to" : "Address on the list"}</span>
              <input className="in mono" value={typed} onChange={(e) => { setTyped(e.target.value); setGot(false); setHash(null); }} placeholder={address ?? "0x…"} spellCheck={false} autoComplete="off" data-testid="claim-address" />
              <span className="hint">{code ? "Any address that can hold tokens on Robinhood Chain. Check it: a claim can not be taken back." : address ? "Empty means the connected wallet. Tokens always go to the address on the list." : "Paste an address, or connect the wallet that is on the list."}</span>
            </label>
            {account && entry ? (
              <div className="mt-6 rounded-2xl bg-gold p-6 text-center text-night" data-testid="claim-entry">
                <p>{code ? "This code holds" : "In. This address can claim"}</p>
                <p className="font-head text-[40px] leading-tight font-extrabold" style={{ overflowWrap: "anywhere" }}>{amount(entry.amount, t.decimals, 8)} {t.symbol}</p>
                <p>{claimed ? "Claimed" : closed ? "Not claimed in time" : "Not claimed yet"}</p>
              </div>
            ) : account ? (
              <p className="note mt-6" data-testid="claim-entry">{code ? "This code is not part of this distribution. Check that the link has the right number." : "Out. This address is not on the list. "}{code ? null : <Link className="u" href={`/d/${d.id}?a=${account}#check`}>{d.rules.kind === "sift" ? "See which rule decided" : "Look at the list"}</Link>}</p>
            ) : null}
            {entry ? <Multiplier t={t} tokens={entry.amount} /> : null}
            {entry && !claimed && !closed ? (
              !address ? <button type="button" className="btn big mt-6 w-full" onClick={open} data-testid="claim-connect">Connect a wallet to send the claim</button>
              : !onChain ? <button type="button" className="btn big mt-6 w-full" onClick={switchNetwork}>Switch to Robinhood Chain</button>
              : <button type="button" className="btn big mt-6 w-full" disabled={busy || !to || !isAddr(to)} onClick={claim} data-testid="claim-send">{busy ? (hash ? "Waiting for the chain" : "Check your wallet") : "Claim"}</button>
            ) : null}
            {hash ? <p className="hint mt-3"><TxLink href={explorerTx(hash)}>Transaction on the explorer</TxLink></p> : null}
            {got ? <p className="note mt-4" role="status" data-testid="claim-done">Claimed. The tokens are at {to}.</p> : null}
            {fail ? <p className="err mt-4" role="alert" data-testid="claim-fail">{fail}</p> : null}
          </>
        ) : null}
        {problem ? <p className="err mt-6" data-testid="rules-problem">{problem}</p> : null}
        <p className="mt-6">A claim never asks for an approval or for your recovery phrase. The wallet pays a small amount of ETH for gas; any wallet may pay it for a listed address.</p>
        {code ? <p className="mt-3">Whoever has this link can claim. Do not share it.</p> : null}
        <div className="mt-6"><IssuerNote symbol={t.symbol} /></div>
        <p className="mt-6"><Link href={`/d/${d.id}`} className="u">Rules, full list and funding of this distribution</Link></p>
      </div>
    </div>
  );
}
