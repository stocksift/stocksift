"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ASSETS } from "@/config/assets";
import { FACES } from "./faces";
import { Wheel } from "./Wheel";

const HEAD = { fontFamily: "var(--font-gabarito), sans-serif", fontWeight: 700 } as const;
const MONO = "ui-monospace, Menlo, monospace";
const draw = (w: number, h: number, bg: string, kids: ReactNode) => <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="xMidYMid slice" className="block size-full" aria-hidden="true"><rect width={w} height={h} fill={bg} />{kids}</svg>;

const PICS = [
  draw(552, 311, "#2A1D04", (
    <>
      <g fill="#4A3406"><path d="M20 90L150 60 190 311H0V200Z" /><path d="M532 90L402 60 362 311H552V200Z" /></g>
      <path d="M176 311V60a30 30 0 0 1 30-30h140a30 30 0 0 1 30 30v251Z" fill="#fff" />
      <text x={276} y={66} fontSize={15} textAnchor="middle" style={HEAD} fill="#232323">Rebuild this list</text>
      <text x={276} y={92} fontSize={12} textAnchor="middle" fill="#6F6F6F">Root in the contract</text>
      <text x={276} y={110} fontSize={13} textAnchor="middle" fontFamily={MONO} fill="#232323">0xaa57…4391</text>
      <text x={276} y={138} fontSize={12} textAnchor="middle" fill="#6F6F6F">Root from the chain</text>
      <text x={276} y={156} fontSize={13} textAnchor="middle" fontFamily={MONO} fill="#232323">0xaa57…4391</text>
      <rect x={194} y={176} width={164} height={64} rx={10} fill="#F2B824" />
      <path d="M212 208l8 8 14-16" fill="none" stroke="#2A1D04" strokeWidth={3.5} strokeLinecap="round" />
      <text x={246} y={205} fontSize={15} style={HEAD} fill="#2A1D04">Same root</text>
      <text x={246} y={223} fontSize={12} fill="#2A1D04">so the same list</text>
      <text x={276} y={268} fontSize={12} textAnchor="middle" fill="#6F6F6F">Example</text>
    </>
  )),
  draw(352, 224, "#F2B824", <g transform="translate(176 40) scale(0.86)"><Wheel faces={[FACES[1], FACES[3], FACES[4]]} first={-1} prefix="tp" /></g>),
  draw(352, 224, "#F4DFB0", (
    <>
      <rect x={76} y={48} width={200} height={220} rx={14} fill="#fff" />
      {["0x7a3f…c41d  0.5", "0x1b90…02ae  0.5", "0xe04c…77b1  0.25", "0x9d10…a5f2  0.25"].map((t, i) => <g key={t}><rect x={92} y={66 + i * 38} width={168} height={28} rx={6} fill={i % 2 ? "#FAFAFA" : "#FFF6DA"} /><text x={104} y={84 + i * 38} fontSize={12.5} fontFamily={MONO} fill="#232323" xmlSpace="preserve">{t}</text></g>)}
    </>
  )),
  draw(352, 224, "#FFE9A6", ["Owner", "Fee", "Pause", "Early cancel"].map((t, i) => (
    <g key={t} transform={`translate(110 ${20 + i * 48})`}>
      <rect width={220} height={38} rx={19} fill="#fff" />
      <text x={20} y={25} fontSize={16} style={HEAD} fill="#232323">{t}</text>
      <text x={200} y={25} fontSize={15} textAnchor="end" fill="#6B4A00">none</text>
    </g>
  ))),
];
const TOPICS = [
  { tag: "No wallet needed", title: "Rebuild any list made by a sift", text: "The page reads the token's history again, applies the published rules and compares the result with the root in the contract.", href: "/rules#rebuild" },
  { tag: "Codes", title: "Claim codes for people without a wallet yet", href: "/new?list=codes" },
  { tag: "By hand", title: "A list you write yourself, up to 500 addresses", href: "/new?list=hand" },
  { tag: "Contract", title: "What nobody can do, and that includes us", href: "/evidence" },
];

export function Topics() {
  const row = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0);
  useEffect(() => {
    const el = row.current;
    if (!el) return;
    const on = () => setAt(Math.round(el.scrollLeft / Math.max(1, el.clientWidth)));
    el.addEventListener("scroll", on, { passive: true });
    return () => el.removeEventListener("scroll", on);
  }, []);
  return (
    <section className="wrap pt-24 pb-[104px] lg:pt-[168px]" data-testid="topics">
      <h2 className="h-sec mb-6">More ways to use it</h2>
      <div ref={row} className="snap">
        {TOPICS.map((t, i) => {
          const slot = ASSETS.topics[i];
          return (
            <Link key={t.title} href={t.href} className="topic">
              <div className={`relative overflow-hidden max-lg:aspect-[342/228] ${i ? "lg:aspect-[352/224]" : "lg:h-[311px] lg:w-1/2"}`}>
                { }
                {slot.src ? <img src={slot.src} alt={slot.alt} className="block size-full object-cover" /> : PICS[i]}
                <span className="tag white absolute top-4 left-4">{t.tag}</span>
              </div>
              <div className={`flex flex-1 flex-col p-6 ${i ? "" : "lg:w-1/2 lg:justify-center lg:p-16"}`}>
                <h3 className="text-[20px] leading-[1.15]">{t.title}</h3>
                {t.text ? <p className="mt-2 text-muted">{t.text}</p> : null}
                <span className={i ? "mt-auto pt-6" : "pt-8 max-lg:mt-auto"}><span className="more">Learn more <svg width="6" height="10" viewBox="0 0 6 10" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true"><path d="M1 1l4 4-4 4" /></svg></span></span>
              </div>
            </Link>
          );
        })}
      </div>
      <div className="mt-6 flex justify-center gap-2 lg:hidden" aria-hidden="true">{TOPICS.map((t, i) => <span key={t.title} className={`dot ${i === at ? "on" : ""}`} />)}</div>
    </section>
  );
}
