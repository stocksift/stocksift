"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ASSETS } from "@/config/assets";

const HEAD = { fontFamily: "var(--font-gabarito), sans-serif", fontWeight: 700 } as const;
const line = (y: number, w: number, x = 28) => <rect key={`${x}${y}`} x={x} y={y} width={w} height={14} rx={7} fill="#ECECEC" />;

/* Three small screens, drawn at 318 x 428 like the picture slot. */
const RULES = (
  <>
    <text x={28} y={66} fontSize={18} style={HEAD} fill="#232323">Set your rules</text>
    <rect x={28} y={86} width={262} height={44} rx={6} fill="#fff" stroke="#D8D8D8" />
    <text x={42} y={114} fontSize={15} fill="#6F6F6F">Minimum</text>
    <text x={276} y={114} fontSize={16} textAnchor="end" style={HEAD} fill="#232323">1,000 tokens</text>
    <rect x={28} y={146} width={262} height={188} rx={12} fill="#4A3406" />
    <path d="M140 176h38M145 176c0 12 6 15 14 21-8 6-14 9-14 21M173 176c0 12-6 15-14 21 8 6 14 9 14 21M140 218h38" fill="none" stroke="#FFE9A6" strokeWidth={3} strokeLinecap="round" />
    {["Held it for 30 days", "without going below", "the minimum"].map((t, i) => <text key={t} x={159} y={256 + i * 24} fontSize={18} textAnchor="middle" fill="#FFE9A6">{t}</text>)}
    {line(356, 170)}{line(382, 220)}{line(408, 130)}
  </>
);
const CHECK = (
  <>
    <text x={28} y={66} fontSize={18} style={HEAD} fill="#232323">Who is in, who is out</text>
    {([["0x7a3f…c41d", "In", 1], ["0x1b90…02ae", "In", 1], ["0x55d2…9f07", "Below minimum", 0], ["0xe04c…77b1", "In", 1], ["0xc8e1…6b3a", "Contract", 0], ["0x9d10…a5f2", "Sold too early", 0]] as const).map(([a, w, ok], i) => (
      <g key={a} transform={`translate(28 ${86 + i * 56})`}>
        <rect width={262} height={46} rx={8} fill={ok ? "#FFE9A6" : "#fff"} stroke={ok ? "#C08600" : "#D8D8D8"} />
        <text x={14} y={29} fontSize={14} fontFamily="ui-monospace, Menlo, monospace" fill="#232323">{a}</text>
        <text x={248} y={29} fontSize={15} textAnchor="end" style={HEAD} fill={ok ? "#4A3406" : "#6F6F6F"}>{w}</text>
      </g>
    ))}
  </>
);
const CLAIM = (
  <>
    <text x={159} y={66} fontSize={18} textAnchor="middle" style={HEAD} fill="#232323">Your entry</text>
    <rect x={28} y={86} width={262} height={176} rx={12} fill="#F2B824" />
    <circle cx={159} cy={142} r={34} fill="#fff" />
    <text x={159} y={148} fontSize={17} textAnchor="middle" style={{ ...HEAD, fontWeight: 800 }} fill="#4A3406">SPCX</text>
    <text x={159} y={220} fontSize={32} textAnchor="middle" style={{ ...HEAD, fontWeight: 800 }} fill="#2A1D04">0.25 SPCX</text>
    <text x={159} y={246} fontSize={15} textAnchor="middle" fill="#2A1D04">6 days left to claim</text>
    <rect x={28} y={280} width={262} height={52} rx={26} fill="#4A3406" />
    <text x={159} y={312} fontSize={17} textAnchor="middle" style={HEAD} fill="#FFE9A6">Claim</text>
    <text x={159} y={362} fontSize={14} textAnchor="middle" fill="#6F6F6F">No approval is asked</text>
    {line(384, 150, 84)}{line(408, 110, 104)}
  </>
);
const SCREENS = [RULES, CHECK, CLAIM];
const COLOURS = ["#FFE9A6", "#F4DFB0", "#F2B824"];
const STEPS: { title: string; text: string; foot?: ReactNode }[] = [
  { title: "Choose a token, set the rules", text: "Pick a minimum balance, a holding period and who to leave out. The page reads the whole transfer history.", foot: <>No history to read? <Link href="/new?list=hand" className="u">Write the list by hand</Link>.</> },
  { title: "See who is in, out, and why", text: "Every holder gets one answer. If part of the history can not be read, you get an error, not a list." },
  { title: "Fund it and share one link", text: "The contract takes the full amount at once. Recipients claim until the deadline; the rest goes back to you." },
];

export function Steps() {
  const [on, setOn] = useState(0);
  const [held, setHeld] = useState(false);
  const [seen, setSeen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setSeen(e.isIntersecting), { threshold: 0.2 });
    if (box.current) io.observe(box.current);
    return () => io.disconnect();
  }, []);
  return (
    <section className="edge-top" ref={box} data-testid="steps">
      <div className="wrap grid gap-10 pt-6 pb-24 lg:grid-cols-2 lg:gap-[110px] lg:pt-[120px]">
        <div className="step-pic self-start" style={{ backgroundColor: COLOURS[on] }}>
          {SCREENS.map((s, i) => {
            const slot = ASSETS.steps[i];
            return slot.src ? (
               
              <img key={i} src={slot.src} alt={slot.alt} className={`card ${i === on ? "on" : ""}`} />
            ) : (
              <svg key={i} viewBox="0 0 318 428" className={`card ${i === on ? "on" : ""}`} role="img" aria-label={`${slot.alt}, example`} aria-hidden={i !== on}>
                <path d="M0 428V36A36 36 0 0 1 36 0H282a36 36 0 0 1 36 36V428Z" fill="#fff" />
                <text x={290} y={32} fontSize={12} textAnchor="end" fill="#6F6F6F">Example</text>
                {s}
              </svg>
            );
          })}
          <button type="button" className="round absolute top-3 right-3 border-0!" aria-label={held ? "Play the steps" : "Pause the steps"} onClick={() => setHeld(!held)} data-testid="steps-pause">
            <svg width="12" height="12" viewBox="0 0 12 12" fill="currentColor" aria-hidden="true"><path d={held ? "M2.5 1l8 5-8 5z" : "M2 1h2.4v10H2zM7.6 1H10v10H7.6z"} /></svg>
          </button>
        </div>
        <div>
          <h2 className="h-mid mb-8">Sift, check and hand out in three steps</h2>
          {STEPS.map((s, i) => (
            <div key={s.title} className={`flex gap-3.5 pb-6 ${i ? "border-t border-line pt-3.5" : ""}`}>
              <button type="button" aria-label={`Show step ${i + 1}`} aria-current={i === on ? "step" : undefined} onClick={() => setOn(i)} className={`step-no ${i === on ? "on" : ""} ${held || !seen ? "held" : ""}`}>
                <svg width="50" height="50" viewBox="0 0 50 50" aria-hidden="true"><circle cx="25" cy="25" r="24" onAnimationEnd={() => setOn((i + 1) % 3)} /></svg>
                {i + 1}
              </button>
              <div className="min-w-0">
                <h3 className="text-[20px] leading-[1.15] lg:text-[24px]">{s.title}</h3>
                <p className="mt-2 text-muted">{s.text}</p>
                {s.foot ? <p className="mt-3 text-[14px] text-muted">{s.foot}</p> : null}
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
