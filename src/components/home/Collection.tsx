"use client";

import Link from "next/link";
import { useState } from "react";
import { bySymbol, nameAndTicker } from "@/config/contracts";
import { LOGOS, PALE } from "@/config/logos.generated";
import { LISTED_TOKENS } from "@/config/tokens.generated";
import { ArrowRight } from "@/components/site/Icons";
import { useJson } from "@/lib/useJson";
import { amount } from "@/lib/units";

type Board = { readAt: number; rows: { symbol: string; supply: string | null; price: string | null }[] };
const FIRST = ["SPCX", "NVDA", "TSLA", "AAPL", "GOOGL"];
const stocks = LISTED_TOKENS.filter((t) => t.symbol !== "USDG");
const lead = <T extends { symbol: string }>(l: T[]) => [...FIRST.flatMap((s) => l.filter((t) => t.symbol === s)), ...l.filter((t) => !FIRST.includes(t.symbol))];
const GROUPS = [
  { name: "With a Chainlink price", list: lead(stocks.filter((t) => t.feed)) },
  { name: "Funds and trusts", list: stocks.filter((t) => /\b(ETF|Trust|Fund)\b/.test(t.name)) },
  { name: "Every listed token", list: lead(stocks) },
].map((g) => ({ ...g, list: g.list.map((t) => t.symbol) }));
const SHADES = ["#F2B824", "#F4DFB0", "#FFE9A6", "#E3B65A", "#FFD75E"];
const money = (v: number) => (v >= 1e6 ? `$${(v / 1e6).toFixed(1)}M` : v >= 1e3 ? `$${(v / 1e3).toFixed(1)}K` : `$${v.toFixed(0)}`);

function Picture({ symbol, shade, tile }: { symbol: string; shade: string; tile: string }) {
  return (
    <div className="art absolute inset-0 grid place-items-center" style={{ background: shade }}>
      <svg className="absolute inset-0 size-full" viewBox="0 0 536 439" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        {[330, 250, 175].map((r, i) => <circle key={r} cx={268} cy={220} r={r} fill="#fff" fillOpacity={0.14 + i * 0.05} />)}
      </svg>
      <span className={`relative block rounded-full bg-white p-[2.5%] ${tile}`}>
        {LOGOS.has(symbol) ? (
          <img src={`/stocks/${symbol.toLowerCase()}.webp`} alt="" width={128} height={128} className={`block aspect-square w-full rounded-full object-contain ${PALE.has(symbol) ? "bg-night" : ""}`} />
        ) : (
          <span className="grid aspect-square w-full place-items-center rounded-full font-head font-bold text-bronze" style={{ containerType: "inline-size" }}><span className="text-[22cqw]">{symbol.slice(0, 5)}</span></span>
        )}
      </span>
    </div>
  );
}

export function Collection() {
  const { data, error } = useJson<Board>("/api/board", 60_000);
  const [group, setGroup] = useState(0);
  const [page, setPage] = useState(0);
  const [shown, setShown] = useState(3);
  const list = GROUPS[group].list;
  const pages = Math.ceil(list.length / 5);
  const rows = new Map(data?.rows.map((r) => [r.symbol, r]) ?? []);
  const value = (s: string) => {
    const r = rows.get(s);
    return r?.price && r.supply ? (Number(BigInt(r.supply) / 10n ** 10n) / 1e8) * (Number(BigInt(r.price)) / 1e8) : null;
  };
  const top = Math.max(1, ...stocks.map((t) => value(t.symbol) ?? 0));
  const facts = (s: string) => {
    const r = rows.get(s);
    const v = value(s);
    return {
      supply: r?.supply ? `Supply ${amount(BigInt(r.supply), bySymbol(s).decimals, 0)}` : data || error ? "Supply not read" : "Reading supply",
      share: v === null ? 0 : v / top,
      label: v !== null ? `${money(v)} on chain` : data ? "No Chainlink price" : error ? "Price not read" : "Reading price",
    };
  };
  const text = (s: string) => {
    const f = facts(s);
    return (
      <>
        <p className="line-clamp-2 min-h-[2.4em] leading-[1.2] font-head font-bold">{nameAndTicker(bySymbol(s))}</p>
        <div className="bar mt-3 lg:mt-5"><i style={{ width: `${f.share > 0 ? Math.max(1, f.share * 100) : 0}%` }} /></div>
        <p className="mt-1.5 font-head text-[14px] font-bold">{f.label}</p>
      </>
    );
  };
  return (
    <section className="wrap pt-28 pb-[72px] lg:pt-[168px]" data-testid="collection">
      <h2 className="h-sec">Stock tokens you can hand out</h2>
      <div className="mt-8 mb-6 flex items-center justify-between gap-4">
        <span className="relative inline-flex min-w-0">
          <select value={group} aria-label="Group of tokens" className="btn line min-h-10! appearance-none pr-11! text-left!" data-testid="collection-group"
            onChange={(e) => { setGroup(Number(e.target.value)); setPage(0); setShown(3); }}>
            {GROUPS.map((g, i) => <option key={g.name} value={i}>{g.name}</option>)}
          </select>
          <svg className="pointer-events-none absolute top-1/2 right-5 -translate-y-1/2" width="12" height="8" viewBox="0 0 12 8" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M1.5 1.5 6 6l4.5-4.5" /></svg>
        </span>
        <span className="hidden shrink-0 gap-2 lg:flex">
          <button type="button" className="round" aria-label="Previous tokens" disabled={page === 0} onClick={() => setPage(page - 1)}><span className="rotate-180"><ArrowRight size={14} /></span></button>
          <button type="button" className="round" aria-label="Next tokens" disabled={page >= pages - 1} onClick={() => setPage(page + 1)} data-testid="collection-next"><ArrowRight size={14} /></button>
        </span>
      </div>

      <div key={`${group}-${page}`} className="fade hidden grid-cols-2 gap-x-8 lg:grid">
        {[list.slice(page * 5, page * 5 + 1), list.slice(page * 5 + 1, page * 5 + 5)].map((part, small) => (
          <div key={small} className={small ? "grid grid-cols-2 content-start gap-x-4" : ""}>
            {part.map((s, i) => (
              <Link key={s} href={`/new?token=${s}`} className="tcard" data-testid="token-card">
                <div className={`pic ${small ? "aspect-[260/148]" : "aspect-[536/439]"}`}>
                  <Picture symbol={s} shade={SHADES[(page * 5 + i + small) % 5]} tile={small ? "w-[34%]" : "w-[40%]"} />
                  <span className="badge">{facts(s).supply}</span>
                </div>
                <div className="px-3 pt-5 pb-[26px]">{text(s)}</div>
              </Link>
            ))}
          </div>
        ))}
      </div>

      <div className="lg:hidden">
        {list.slice(0, shown).map((s, i) => (
          <Link key={s} href={`/new?token=${s}`} className="tcard fade mb-6 flex gap-4">
            <div className="pic size-28 shrink-0"><Picture symbol={s} shade={SHADES[i % 5]} tile="w-[58%]" /></div>
            <div className="min-w-0 flex-1">
              <p className="mb-1 text-[14px] text-muted">{facts(s).supply}</p>
              {text(s)}
            </div>
          </Link>
        ))}
        {shown < list.length ? <button type="button" className="btn line mt-2" onClick={() => setShown(shown + 5)}>Show more</button> : null}
      </div>
      <p className="mt-6 text-[14px] text-muted">
        On chain: total supply times the last Chainlink price. The bar compares it with the largest listed token. Being listed is not a recommendation.
        {error && !data ? " The chain could not be read just now." : ""}
      </p>
    </section>
  );
}
