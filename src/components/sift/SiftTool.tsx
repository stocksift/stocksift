"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { bySymbol, nameAndTicker } from "@/config/contracts";
import { TOO_BUSY } from "@/config/busy.generated";
import { EXAMPLE_SIFT } from "@/config/example";
import { LISTED_TOKENS } from "@/config/tokens.generated";
import { Multiplier } from "@/components/drop/Multiplier";
import { browserIo, countSources } from "@/lib/browserIo";
import { tokenInfo, type TokenInfo } from "@/lib/drops";
import { putList } from "@/lib/handover";
import { HEAD_MARGIN, MAX_RECIPIENTS, MAX_TRANSFERS } from "@/lib/sift/limits";
import { headBlock, tooMuch, type Progress as P } from "@/lib/sift/read";
import { REASONS, type Address, type Reason } from "@/lib/sift/rules";
import { knownTooBusy, runSift, type Draft, type RunResult } from "@/lib/sift/run";
import { blockAt, blockTime } from "@/lib/sift/when";
import { parseAmount } from "@/lib/units";
import { NO_GUARANTEE } from "@/lib/words";
import { Progress } from "./Progress";
import { Result } from "./Result";

const HOLD = [["0", "No"], ["7", "7 days"], ["30", "30 days"], ["90", "90 days"]] as const;

/** One address per line, an optional reason after it. */
export function readExclude(text: string): { ok: Draft["exclude"] } | { error: string } {
  const ok: Draft["exclude"] = [];
  for (const [i, raw] of text.split("\n").entries()) {
    const l = raw.trim();
    if (!l) continue;
    const [a, why = "other", rest] = l.split(/[\s,;]+/);
    if (!/^0x[0-9a-fA-F]{40}$/.test(a) || rest || !Object.hasOwn(REASONS, why)) return { error: `Line ${i + 1} of the left-out addresses is not readable. Write an address and one of: ${Object.keys(REASONS).join(", ")}.` };
    if (ok.some((e) => e.a === a.toLowerCase())) return { error: `Line ${i + 1} repeats an address.` };
    ok.push({ a: a.toLowerCase() as Address, why: why as Reason });
  }
  return { ok };
}

const EMPTY = { token: "", min: "", hold: "0", block: "", keep: false, exclude: "", limit: String(MAX_RECIPIENTS), give: "SPCX", mode: "equal", each: "", total: "" };
type Form = typeof EMPTY;

export function SiftTool() {
  const router = useRouter();
  const [f, setF] = useState<Form>(EMPTY);
  const [info, setInfo] = useState<TokenInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [p, setP] = useState<P | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ r: RunResult; info: TokenInfo; at: number; give: string; example: boolean; source: string } | null>(null);
  const progress = useRef<HTMLDivElement>(null);
  const result = useRef<HTMLDivElement>(null);
  const seen = useRef("");
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const give = bySymbol(f.give);
  const busyToken = knownTooBusy(f.token.trim(), MAX_TRANSFERS.browser);
  // The form is longer than a screen: go where something happens.
  useEffect(() => {
    if (busy) progress.current?.scrollIntoView({ block: "center" });
  }, [busy]);
  useEffect(() => {
    if (done) result.current?.scrollIntoView({ block: "start" });
  }, [done]);

  async function look(token: string) {
    const t = token.trim().toLowerCase();
    seen.current = t;
    setInfo(null);
    if (!/^0x[0-9a-f]{40}$/.test(t)) return;
    if (knownTooBusy(t, MAX_TRANSFERS.browser)) return setError(null);
    try {
      const i = await tokenInfo(t as Address);
      if (seen.current === t) setInfo(i);
      setError(null);
    } catch (e) {
      if (seen.current === t) setError((e as Error).message);
    }
  }

  /** One click: real values for a real token, then the same run as any other. */
  function example() {
    const next: Form = { ...EMPTY, token: EXAMPLE_SIFT.token, min: EXAMPLE_SIFT.min, give: EXAMPLE_SIFT.give, each: EXAMPLE_SIFT.each };
    seen.current = next.token;
    setF(next);
    run(next, true);
  }

  async function run(f: Form, example = false) {
    const give = bySymbol(f.give);
    setError(null);
    setDone(null);
    const token = f.token.trim().toLowerCase();
    if (!/^0x[0-9a-f]{40}$/.test(token)) return setError("Paste the address of the token whose holders you want to sift.");
    if (knownTooBusy(token, MAX_TRANSFERS.browser)) return setError(tooMuch(MAX_TRANSFERS.browser));
    setBusy(true);
    setP(null);
    try {
      const i = info?.token === token ? info : await tokenInfo(token as Address);
      setInfo(i);
      const min = parseAmount(f.min, i.decimals);
      if (!min) throw new Error(`Set a minimum balance above zero, with at most ${i.decimals} decimals.`);
      const amountText = f.mode === "equal" ? f.each : f.total;
      const out = parseAmount(amountText, give.decimals);
      if (!out) throw new Error(`Set how much ${give.symbol} to hand out.`);
      const limit = Number(f.limit);
      if (!Number.isInteger(limit) || limit < 1 || limit > MAX_RECIPIENTS) throw new Error(`Between 1 and ${MAX_RECIPIENTS} recipients.`);
      const ex = readExclude(f.exclude);
      if ("error" in ex) throw new Error(ex.error);
      const io = browserIo();
      const source = countSources();
      const head = await headBlock(io);
      const block = f.block.trim() ? Number(f.block.replace(/[,\s]/g, "")) : head;
      if (!Number.isInteger(block) || block < 1) throw new Error("The snapshot must be a block number.");
      if (block > head) throw new Error(`Block ${block} is not old enough yet. The newest usable block is ${head}.`);
      const at = await blockTime(io, block);
      const holdFrom = f.hold === "0" ? null : await blockAt(io, at - Number(f.hold) * 86_400, block);
      const r = await runSift(io, { token: token as Address, block, min, holdFrom, dropContracts: !f.keep, exclude: ex.ok, limit, split: f.mode === "equal" ? { mode: "equal", each: out } : { mode: "share", total: out } }, { max: MAX_TRANSFERS.browser, onProgress: setP });
      setDone({ r, info: i, at, give: f.give, example, source: source() });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function use() {
    if (!done) return;
    const ok = putList({ give: done.give, rulesText: done.r.rulesText, block: done.r.rules.block, entries: done.r.sifted.entries.map((e) => ({ account: e.account, amount: e.amount.toString() })), from: `${done.info.name} (${done.info.symbol})` });
    if (ok) router.push("/new?list=sift");
    else setError("This browser does not let the page keep the list. Download it as CSV and paste it as a hand-written list.");
  }

  return (
    <div className="wrap pb-24">
      <div className="soft mx-auto mb-8 flex max-w-[820px] flex-wrap items-center justify-between gap-4" data-testid="try">
        <p className="min-w-0 flex-1 basis-72">No token at hand? Sift the holders of {EXAMPLE_SIFT.name}, a real token by the same team. It reads the chain now and publishes nothing.</p>
        <button type="button" className="btn" disabled={busy} onClick={example} data-testid="try-go">Try it with {EXAMPLE_SIFT.name}</button>
      </div>
      <form className="panel mx-auto grid max-w-[820px] gap-7" onSubmit={(e) => { e.preventDefault(); if (!busy) run(f); }} data-testid="sift-form">
        <label className="field">
          <span className="flabel">Token whose holders you sift</span>
          <input className="in mono" value={f.token} placeholder="0x…" spellCheck={false} autoComplete="off" onChange={(e) => { setF({ ...f, token: e.target.value }); look(e.target.value); }} data-testid="sift-token" />
          <span className="hint" data-testid="sift-token-name">{info ? `${info.name} (${info.symbol}), ${info.decimals} decimals` : `Any ERC-20 on Robinhood Chain with up to ${MAX_TRANSFERS.browser.toLocaleString("en-US")} transfers.`} {TOO_BUSY.size} of the {LISTED_TOKENS.length} tokens you can hand out have more than that, so use the token of your own community here.</span>
          {busyToken ? <span className="err" role="alert" data-testid="too-busy">{tooMuch(MAX_TRANSFERS.browser)}</span> : null}
        </label>
        <div className="grid gap-7 md:grid-cols-2">
          <label className="field">
            <span className="flabel">Minimum balance</span>
            <input className="in" inputMode="decimal" value={f.min} onChange={set("min")} placeholder="1,000" data-testid="sift-min" />
            <span className="hint">In {info?.symbol ?? "the token's"} units, at the snapshot.</span>
          </label>
          <label className="field">
            <span className="flabel">Snapshot block</span>
            <input className="in" inputMode="numeric" value={f.block} onChange={set("block")} placeholder="Newest" data-testid="sift-block" />
            <span className="hint">Empty means the newest block less {HEAD_MARGIN}.</span>
          </label>
        </div>
        <div className="field">
          <span className="flabel">Held it without going below the minimum?</span>
          <div className="seg">{HOLD.map(([v, l]) => <button key={v} type="button" aria-pressed={f.hold === v} onClick={() => setF({ ...f, hold: v })} data-testid={`hold-${v}`}>{l}</button>)}</div>
          <span className="hint">Counted back from the snapshot.</span>
        </div>
        <label className="flex items-start gap-3">
          <input type="checkbox" className="mt-1 size-5 accent-bronze" checked={!f.keep} onChange={(e) => setF({ ...f, keep: !e.target.checked })} />
          <span><span className="flabel">Leave contracts out</span><br /><span className="hint">Trading pools and lockers are contracts. So are some wallets, for example multisigs; add those by keeping contracts in.</span></span>
        </label>
        <details>
          <summary className="flabel cursor-pointer">Leave out addresses by name</summary>
          <label className="field mt-3">
            <textarea className="in" value={f.exclude} onChange={set("exclude")} placeholder={"0x… team\n0x… exchange"} spellCheck={false} aria-label="Addresses to leave out" data-testid="sift-exclude" />
            <span className="hint">One per line, then a reason: {Object.entries(REASONS).map(([k, v]) => `${k} (${v.toLowerCase()})`).join(", ")}. The list is published with the rules.</span>
          </label>
        </details>
        <div className="border-t border-line pt-7">
          <div className="grid gap-7 md:grid-cols-2">
            <label className="field">
              <span className="flabel">Hand out</span>
              <select className="in" value={f.give} onChange={set("give")} data-testid="sift-give">{LISTED_TOKENS.map((t) => <option key={t.symbol} value={t.symbol}>{nameAndTicker(t)}</option>)}</select>
            </label>
            <label className="field">
              <span className="flabel">At most this many recipients</span>
              <input className="in" inputMode="numeric" value={f.limit} onChange={set("limit")} data-testid="sift-limit" />
              <span className="hint">Up to {MAX_RECIPIENTS}. Largest balances first.</span>
            </label>
          </div>
          <div className="mt-6 seg">
            <button type="button" aria-pressed={f.mode === "equal"} onClick={() => setF({ ...f, mode: "equal" })}>Same for everyone</button>
            <button type="button" aria-pressed={f.mode === "share"} onClick={() => setF({ ...f, mode: "share" })} data-testid="mode-share">By balance</button>
          </div>
          <label className="field mt-4">
            <span className="flabel">{f.mode === "equal" ? `${give.symbol} for each recipient` : `${give.symbol} to split in all`}</span>
            <input className="in" inputMode="decimal" value={f.mode === "equal" ? f.each : f.total} onChange={set(f.mode === "equal" ? "each" : "total")} placeholder="0.1" data-testid="sift-amount" />
            <Multiplier t={give} tokens={parseAmount(f.mode === "equal" ? f.each : f.total, give.decimals)} />
          </label>
        </div>
        <button className="btn big justify-self-start" disabled={busy || busyToken} data-testid="sift-run">{busy ? "Sifting" : "Sift holders"}</button>
        {error ? <p className="err" role="alert" data-testid="sift-error">{error}</p> : null}
        {busy ? <div ref={progress}><Progress p={p} /></div> : null}
      </form>
      {done ? (
        <div ref={result} className="panel mx-auto mt-8 max-w-[820px]" style={{ scrollMarginTop: 96 }} data-testid="sift-done">
          {done.example ? <p className="mb-4"><span className="tag" data-testid="example-label">Real read of a real token, example amounts</span></p> : null}
          <h2 className="h-sec mb-2">Holders of {done.info.symbol} at block {done.r.rules.block.toLocaleString("en-US")}</h2>
          <p className="hint mb-6">
            {done.r.sifted.holders.toLocaleString("en-US")} holders. The counted balances match the token&apos;s own supply and balances at block {done.r.suppliedAt?.toLocaleString("en-US")}.
          </p>
          <p className="hint mb-6" data-testid="sift-source">{done.source}</p>
          <Result r={done.r} info={done.info} give={bySymbol(done.give)} />
          <p className="note mt-8">{NO_GUARANTEE}</p>
          <button type="button" className="btn big mt-6" disabled={!done.r.root} onClick={use} data-testid="sift-use">Use this list</button>
        </div>
      ) : null}
    </div>
  );
}
