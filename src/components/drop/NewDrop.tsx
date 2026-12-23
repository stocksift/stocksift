"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import qrcode from "qrcode-generator";
import { decodeEventLog, encodeFunctionData, keccak256, stringToHex, type Abi } from "viem";
import { explorerTx } from "@/config/brand";
import { CONTRACT, LIMITS, NOT_DEPLOYED, bySymbol, isLive, nameAndTicker } from "@/config/contracts";
import { LISTED_TOKENS } from "@/config/tokens.generated";
import { Multiplier } from "@/components/drop/Multiplier";
import { IssuerNote, TxLink } from "@/components/drop/Notes";
import { useWalletModal } from "@/components/wallet/WalletButton";
import { useWallet } from "@/components/wallet/WalletProvider";
import { DROPS_ABI, ERC20_ABI } from "@/lib/abi";
import { explain, precheck, readMany, rpcCall, waitForReceipt } from "@/lib/client";
import { claimLink, newCode, type Code } from "@/lib/codes";
import { readHandList } from "@/lib/handlist";
import { takeList, type Handover } from "@/lib/handover";
import { KEY, WALLET, packList, rootOf, sortEntries, totalOf, type Entry } from "@/lib/sift/list";
import { writeRules, type Address } from "@/lib/sift/rules";
import { amount, exact, parseAmount } from "@/lib/units";
import { NO_GUARANTEE, save, when } from "@/lib/words";

type Mode = "sift" | "hand" | "codes";
const DAYS = [1, 7, 30, 90] as const;
const erc = ERC20_ABI as unknown as Abi;

function Qr({ text }: { text: string }) {
  const q = useMemo(() => { const x = qrcode(0, "M"); x.addData(text); x.make(); return x; }, [text]);
  const n = q.getModuleCount();
  let d = "";
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`;
  return <svg viewBox={`-2 -2 ${n + 4} ${n + 4}`} width={168} height={168} role="img" aria-label="QR code of the claim link" shapeRendering="crispEdges"><rect x={-2} y={-2} width={n + 4} height={n + 4} fill="#fff" /><path d={d} fill="#2A1D04" /></svg>;
}

export function NewDrop({ start, token }: { start: Mode | null; token: string | null }) {
  const { address, onChain, switchNetwork, sendTransaction } = useWallet();
  const { open } = useWalletModal();
  const [from, setFrom] = useState<Handover | null>(null);
  const [mode, setMode] = useState<Mode>(start ?? "hand");
  const [give, setGive] = useState(token ?? "SPCX");
  const [text, setText] = useState("");
  const [count, setCount] = useState("10");
  const [each, setEach] = useState("");
  const [codes, setCodes] = useState<Code[]>([]);
  const [saved, setSaved] = useState(false);
  const [days, setDays] = useState("7");
  const [bal, setBal] = useState<{ held: bigint; allowed: bigint } | null>(null);
  const [step, setStep] = useState<"" | "approve" | "create">("");
  const [error, setError] = useState<string | null>(null);
  const [made, setMade] = useState<{ id: number; hash: string } | null>(null);
  const [again, setAgain] = useState(0);
  const [shown, setShown] = useState(0);

  useEffect(() => {
    // The list from /sift waits in this tab's own storage, which only exists after the page has loaded.
    const h = takeList();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setFrom(h);
    if (h && (start === "sift" || start === null) && !token) {
      setMode("sift");
      setGive(h.give);
    }
  }, [start, token]);

  const t = bySymbol(mode === "sift" && from ? from.give : give);
  const built = useMemo((): { entries: Entry[]; rules: string; block: number } | { error: string } | null => {
    try {
      if (mode === "sift") return from ? { entries: sortEntries(from.entries.map((e) => ({ kind: WALLET, account: e.account, amount: BigInt(e.amount) }))), rules: from.rulesText, block: from.block } : null;
      const one = each.trim() ? parseAmount(each, t.decimals) : null;
      if (each.trim() && !one) return { error: `The amount for each is not a number with at most ${t.decimals} decimals.` };
      const rules = writeRules({ kind: "list" });
      if (mode === "codes") return codes.length && one ? { entries: sortEntries(codes.map((c) => ({ kind: KEY, account: c.key, amount: one }))), rules, block: 0 } : null;
      const l = readHandList(text, t.decimals, one);
      if ("error" in l) return l;
      return l.ok.length ? { entries: sortEntries(l.ok.map((e) => ({ kind: WALLET, ...e }))), rules, block: 0 } : null;
    } catch (e) {
      return { error: (e as Error).message };
    }
  }, [mode, from, each, codes, text, t.decimals]);
  const ready = built && "entries" in built ? built : null;
  const total = ready ? totalOf(ready.entries) : 0n;

  useEffect(() => {
    if (!address || !isLive()) return;
    let dead = false;
    readMany([{ to: t.token, abi: erc, fn: "balanceOf", args: [address] }, { to: t.token, abi: erc, fn: "allowance", args: [address, CONTRACT.drops] }]).then(
      ([held, allowed]) => !dead && setBal(typeof held === "bigint" && typeof allowed === "bigint" ? { held, allowed } : null),
      () => !dead && setBal(null),
    );
    return () => {
      dead = true;
    };
  }, [address, t.token, again]);

  function draw() {
    const n = Number(count);
    if (!Number.isInteger(n) || n < 1 || n > LIMITS.recipients) return setError(`Between 1 and ${LIMITS.recipients} codes.`);
    setError(null);
    setSaved(false);
    setCodes(Array.from({ length: n }, newCode));
  }
  const saveCodes = (id: number | null) => {
    const each1 = ready ? exact(ready.entries[0].amount, t.decimals) : "";
    save(
      id ? `stocksift-${id}-claim-links.csv` : "stocksift-claim-codes.csv",
      ["code_address,amount,code,link", ...codes.map((c) => `${c.key},${each1},${c.code},${id ? claimLink(window.location.origin, id, c.code) : `${window.location.origin}/claim/NUMBER#${c.code}`}`)].join("\n"),
      "text/csv",
    );
    setSaved(true);
  };

  async function send() {
    if (!ready || !address) return;
    setError(null);
    try {
      const n = Number(days);
      if (!Number.isFinite(n) || n * 24 < LIMITS.minHours || n > LIMITS.maxDays) throw new Error(`The claim period is between one hour and ${LIMITS.maxDays} days.`);
      const [held, allowed] = await readMany([{ to: t.token, abi: erc, fn: "balanceOf", args: [address] }, { to: t.token, abi: erc, fn: "allowance", args: [address, CONTRACT.drops] }]);
      if (typeof held !== "bigint" || typeof allowed !== "bigint") throw new Error("Your balance could not be read. Try again.");
      if (held < total) throw new Error(`This needs ${amount(total, t.decimals, 8)} ${t.symbol}; the wallet holds ${amount(held, t.decimals, 8)}.`);
      if (allowed < total) {
        setStep("approve");
        const data = encodeFunctionData({ abi: ERC20_ABI, functionName: "approve", args: [CONTRACT.drops as Address, total] });
        await precheck(address, t.token, data);
        const r = await waitForReceipt(await sendTransaction({ to: t.token, data }));
        if (!r.ok) throw new Error("The approval failed, so nothing was published.");
      }
      setStep("create");
      // The chain's own clock decides the deadline, not the one of this computer.
      const head = await rpcCall<{ timestamp: string }>("eth_getBlockByNumber", ["latest", false]);
      const deadline = Math.floor(Number(head.timestamp) + n * 86_400) + (n * 24 === LIMITS.minHours ? 120 : 0) - (n === LIMITS.maxDays ? 600 : 0);
      const rules = stringToHex(ready.rules);
      const data = encodeFunctionData({ abi: DROPS_ABI, functionName: "create", args: [t.token as Address, rootOf(ready.entries), keccak256(rules), BigInt(ready.block), total, deadline, rules, packList(ready.entries)] });
      await precheck(address, CONTRACT.drops, data);
      const hash = await sendTransaction({ to: CONTRACT.drops, data });
      const r = await waitForReceipt(hash);
      if (!r.ok) throw new Error("The transaction was included but failed, so nothing was published.");
      const log = r.logs.filter((l) => l.address.toLowerCase() === CONTRACT.drops.toLowerCase()).map((l) => {
        try {
          return decodeEventLog({ abi: DROPS_ABI, topics: l.topics as [`0x${string}`], data: l.data as `0x${string}` });
        } catch {
          return null;
        }
      }).find((l) => l?.eventName === "Created");
      const id = Number((log?.args as { id: bigint } | undefined)?.id ?? 0n);
      if (!id) throw new Error("Published, but its number could not be read. Look at the transaction on the explorer.");
      setMade({ id, hash });
    } catch (e) {
      setError(explain(e));
      setAgain((x) => x + 1);
    } finally {
      setStep("");
    }
  }

  if (made) {
    const link = `${window.location.origin}/claim/${made.id}`;
    return (
      <div className="wrap pb-24">
        <div className="panel mx-auto max-w-[720px]" data-testid="made">
          <h2 className="h-sec">Distribution {made.id} is funded and open</h2>
          <p className="mt-3">{amount(total, t.decimals, 8)} {t.symbol} is in its vault. Nobody can cancel it early, and that includes you.</p>
          {mode === "codes" ? (
            <>
              <p className="err mt-6">Save the links now. This page is the only place that has them, and a lost code can not be made again. What nobody claims comes back to you after the deadline.</p>
              <button type="button" className="btn big mt-5" onClick={() => saveCodes(made.id)} data-testid="save-links">Save all claim links</button>
              <div className="mt-6 flex flex-wrap items-center gap-5">
                <Qr text={claimLink(window.location.origin, made.id, codes[shown].code)} />
                <div className="min-w-0 flex-1">
                  <p className="font-head font-bold">Link {shown + 1} of {codes.length}</p>
                  <p className="mono mt-1" data-testid="code-link">{claimLink(window.location.origin, made.id, codes[shown].code)}</p>
                  <div className="mt-3 flex gap-2">
                    <button type="button" className="btn line sm" disabled={shown === 0} onClick={() => setShown(shown - 1)}>Previous</button>
                    <button type="button" className="btn line sm" disabled={shown >= codes.length - 1} onClick={() => setShown(shown + 1)}>Next</button>
                  </div>
                </div>
              </div>
            </>
          ) : (
            <div className="mt-6 flex flex-wrap items-center gap-5"><Qr text={link} /><div className="min-w-0 flex-1"><p className="font-head font-bold">Share this link</p><p className="mono mt-1" data-testid="share-link">{link}</p></div></div>
          )}
          <p className="mt-6 flex flex-wrap gap-x-6 gap-y-2"><Link className="u" href={`/d/${made.id}`} data-testid="made-details">Rules, list and funding</Link><TxLink href={explorerTx(made.hash)}>Transaction</TxLink></p>
        </div>
      </div>
    );
  }

  const enough = !bal || bal.held >= total;
  return (
    <div className="wrap grid grid-cols-1 gap-8 pb-24 lg:grid-cols-[1fr_360px]">
      <div className="grid min-w-0 content-start gap-8">
        <section className="panel">
          <h2 className="h-sec">1. Who receives</h2>
          <div className="seg mt-5">
            {([["sift", "From a sift"], ["hand", "By hand"], ["codes", "Claim codes"]] as const).map(([m, l]) => <button key={m} type="button" aria-pressed={mode === m} onClick={() => { setMode(m); setError(null); }} data-testid={`mode-${m}`}>{l}</button>)}
          </div>
          {mode === "sift" ? (
            from ? <p className="note mt-6" data-testid="from-sift">{from.entries.length} recipients from the sift of {from.from}, at block {from.block.toLocaleString("en-US")}. Its rules are published with the list. <Link href="/sift" className="u">Sift again</Link></p>
              : <p className="note mt-6">There is no finished sift in this tab. <Link href="/sift" className="u">Sift a token first</Link>.</p>
          ) : (
            <div className="mt-6 grid gap-6">
              <div className="grid gap-6 md:grid-cols-2">
                <label className="field"><span className="flabel">Hand out</span>
                  <select className="in" value={give} onChange={(e) => setGive(e.target.value)} data-testid="new-give">{LISTED_TOKENS.map((x) => <option key={x.symbol} value={x.symbol}>{nameAndTicker(x)}</option>)}</select></label>
                <label className="field"><span className="flabel">{t.symbol} for each</span>
                  <input className="in" inputMode="decimal" value={each} onChange={(e) => setEach(e.target.value)} placeholder="0.1" data-testid="new-each" />
                  {mode === "hand" ? <span className="hint">Used for lines without their own amount.</span> : null}</label>
              </div>
              {mode === "hand" ? (
                <label className="field"><span className="flabel">Addresses, one per line</span>
                  <textarea className="in" value={text} onChange={(e) => setText(e.target.value)} placeholder={"0x… 0.5\n0x… 0.25"} spellCheck={false} data-testid="new-list" />
                  <span className="hint">Address, then an amount if it differs. The page of this distribution will say the list was written by hand.</span></label>
              ) : (
                <div className="grid gap-5">
                  <div className="flex flex-wrap items-end gap-4">
                    <label className="field w-40"><span className="flabel">Number of codes</span><input className="in" inputMode="numeric" value={count} onChange={(e) => setCount(e.target.value)} data-testid="code-count" /></label>
                    <button type="button" className="btn line" onClick={draw} data-testid="make-codes">{codes.length ? "Make new codes" : "Make codes"}</button>
                  </div>
                  {codes.length ? (
                    <div className="note" data-testid="codes-made">
                      <p>{codes.length} codes were made in this browser. They are not sent anywhere: only their addresses go on chain. Whoever has a code can claim its part.</p>
                      <button type="button" className="btn sm mt-3" onClick={() => saveCodes(null)} disabled={!ready} data-testid="save-codes">Save the codes as a file</button>
                      {!ready ? <p className="hint mt-2">Set the amount for each first.</p> : null}
                    </div>
                  ) : null}
                  <p className="hint">A person with a code still needs an address to receive the tokens and somebody who pays the gas.</p>
                </div>
              )}
            </div>
          )}
          {built && "error" in built ? <p className="err mt-5" role="alert" data-testid="list-error">{built.error}</p> : null}
        </section>
        <section className="panel">
          <h2 className="h-sec">2. How long they can claim</h2>
          <div className="seg mt-5">{DAYS.map((x) => <button key={x} type="button" aria-pressed={days === String(x)} onClick={() => setDays(String(x))}>{x === 1 ? "1 day" : `${x} days`}</button>)}</div>
          <label className="field mt-5 max-w-60"><span className="flabel">Days</span><input className="in" inputMode="decimal" value={days} onChange={(e) => setDays(e.target.value)} data-testid="new-days" /></label>
          <p className="hint mt-3">One hour to {LIMITS.maxDays} days. There is no early cancel. After the deadline the rest can go back to you, and only to you.</p>
        </section>
      </div>
      <aside className="grid content-start gap-8">
        <section className="panel">
          <h2 className="h-sec">3. Fund and publish</h2>
          <dl className="facts mt-4">
            {([["Recipients", ready ? String(ready.entries.length) : "0"], ["In all", `${amount(total, t.decimals, 8)} ${t.symbol}`], ["In wallet", address ? (bal ? `${amount(bal.held, t.decimals, 8)} ${t.symbol}` : isLive() ? "Reading" : "Not read") : "Not connected"]] as const).map(([k, v]) => <div key={k} className="grid-cols-[6.5rem_minmax(0,1fr)]!"><dt>{k}</dt><dd data-testid={`sum-${k.toLowerCase().replace(" ", "-")}`}>{v}</dd></div>)}
          </dl>
          <Multiplier t={t} tokens={total || null} />
          <p className="hint mt-4">Two transactions: an approval of exactly this amount, then the publication. The contract counts the list itself and takes the full amount, or refuses.</p>
          {!isLive() ? <p className="note mt-5" data-testid="not-deployed">{NOT_DEPLOYED}</p>
            : !address ? <button type="button" className="btn big mt-5 w-full" onClick={open} data-testid="new-connect">Connect wallet</button>
            : !onChain ? <button type="button" className="btn big mt-5 w-full" onClick={switchNetwork}>Switch to Robinhood Chain</button>
            : <button type="button" className="btn big mt-5 w-full" onClick={send} disabled={!ready || step !== "" || !enough || (mode === "codes" && !saved)} data-testid="new-send">{step === "approve" ? "Approving, 1 of 2" : step === "create" ? "Publishing, 2 of 2" : "Fund and publish"}</button>}
          {isLive() && address && ready && !enough ? <p className="err mt-4" data-testid="not-enough">The wallet does not hold enough {t.symbol}.</p> : null}
          {mode === "codes" && codes.length > 0 && !saved && isLive() ? <p className="hint mt-3">Save the codes first.</p> : null}
          {error ? <p className="err mt-4" role="alert" data-testid="new-error">{error}</p> : null}
          {ready && Number(days) > 0 && Number(days) <= LIMITS.maxDays ? <Until days={Number(days)} /> : null}
        </section>
        <IssuerNote symbol={t.symbol} />
        <p className="hint">Rules, addresses and amounts are published on chain and can not be removed. {NO_GUARANTEE}</p>
      </aside>
    </div>
  );
}

function Until({ days }: { days: number }) {
  const [now, setNow] = useState(0);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setNow(Math.floor(Date.now() / 1000));
  }, [days]);
  return now ? <p className="hint mt-3">Claims would close about {when(now + days * 86_400)}.</p> : null;
}
