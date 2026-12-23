"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { FACES } from "./faces";
import { STEP, Wheel } from "./Wheel";

/* A 24-second film drawn in SVG: every frame is a function of the time, so it can be played, paused and scrubbed. No sound. */
const LENGTH = 24;
const HEAD = { fontFamily: "var(--font-gabarito), sans-serif", fontWeight: 800 } as const;
const MONO = "ui-monospace, Menlo, monospace";
const clamp = (v: number) => Math.min(1, Math.max(0, v));
const ease = (v: number) => 1 - (1 - clamp(v)) ** 4;
/** 1 while a scene is on, with half a second in and out. */
const during = (t: number, a: number, b: number) => ease((t - a) * 2) * (1 - ease((t - b) * 2));

const ROWS: [string, string, boolean][] = [["0x7a3f…c41d", "12,400", true], ["0x1b90…02ae", "8,150", true], ["0x55d2…9f07", "320", false], ["0xe04c…77b1", "5,000", true], ["0xc8e1…6b3a", "contract", false], ["0x9d10…a5f2", "sold on day 9", false]];
const WHEEL = [FACES[1], FACES[5], FACES[2], FACES[3], FACES[0], FACES[4], FACES[1], FACES[5], FACES[2]];

function Frame({ t }: { t: number }) {
  // One place every two seconds, resting between turns.
  const turn = Math.floor(t / 2) + ease(((t % 2) - 1.1) / 0.9);
  const wheel = 1 - ease((t - 7.5) * 2);
  const sift = during(t, 8, 13.6);
  const fund = during(t, 14, 18.6);
  const claim = ease((t - 19) * 2);
  const sum = 20 * ease((t - 14.6) / 2.4);
  const claimed = Math.floor(52 * clamp((t - 19.4) / 2.4));
  const back = clamp((t - 22.4) / 0.8);
  return (
    <>
      <rect width={1600} height={900} fill="#FFE9A6" />
      {wheel > 0 ? (
        <g opacity={wheel}>
          <g transform="translate(800 300) scale(2.3)"><Wheel faces={WHEEL} turn={-turn * STEP} prefix="fl" /></g>
          <rect x={570} y={150} width={460} height={130} rx={18} fill="#fff" />
          <text x={606} y={228} fontSize={38} style={HEAD} fill="#232323">Hand out by rule</text>
          <circle cx={962} cy={215} r={36} fill="none" stroke="#F5F5F5" strokeWidth={13} />
          <circle cx={962} cy={215} r={36} fill="none" stroke="#C08600" strokeWidth={13} strokeDasharray={`${(226 * clamp(0.15 + t / 8)).toFixed(1)} 227`} transform="rotate(-90 962 215)" />
        </g>
      ) : null}
      {sift > 0 ? (
        <g opacity={sift}>
          <text x={140} y={380} fontSize={84} style={HEAD} fill="#2A1D04">The rules sift</text>
          <text x={140} y={470} fontSize={84} style={HEAD} fill="#2A1D04">every holder</text>
          <text x={140} y={540} fontSize={32} fill="#4A3406">At least 1,000 tokens, held for 30 days</text>
          {ROWS.map(([a, b, ok], i) => {
            const p = ease((t - 9 - i * 0.6) * 2);
            return (
              <g key={a} transform={`translate(${880 + (ok ? 0 : p * 60)} ${140 + i * 106})`} opacity={ok ? 1 : 1 - p * 0.45}>
                <rect width={580} height={88} rx={16} fill={p > 0 && ok ? "#F2B824" : "#fff"} />
                <text x={32} y={54} fontSize={28} fontFamily={MONO} fill="#232323">{a}</text>
                <text x={548} y={54} fontSize={28} textAnchor="end" style={HEAD} fill="#2A1D04">{p > 0.5 ? (ok ? "In" : "Out") : b}</text>
              </g>
            );
          })}
        </g>
      ) : null}
      {fund > 0 ? (
        <g opacity={fund}>
          <rect x={360} y={200} width={880} height={480} rx={40} fill="#2A1D04" />
          <text x={800} y={300} fontSize={34} textAnchor="middle" fill="#FFE9A6">Paid in, in full, before anyone can claim</text>
          <text x={800} y={450} fontSize={130} textAnchor="middle" style={HEAD} fill="#F2B824">{sum.toFixed(2)} SPCX</text>
          <text x={800} y={550} fontSize={28} textAnchor="middle" fill="#fff">The rules and the list go on chain with it</text>
          <text x={800} y={604} fontSize={26} textAnchor="middle" fontFamily={MONO} fill="#FFE9A6">list = one Merkle root</text>
        </g>
      ) : null}
      {claim > 0 ? (
        <g opacity={claim}>
          <text x={140} y={380} fontSize={84} style={HEAD} fill="#2A1D04">{back > 0 ? "The rest goes" : "Each holder"}</text>
          <text x={140} y={470} fontSize={84} style={HEAD} fill="#2A1D04">{back > 0 ? "back to you" : "claims a part"}</text>
          <text x={140} y={540} fontSize={32} fill="#4A3406">{back > 0 ? "28 unclaimed parts, after the deadline" : `${claimed} of 80 claimed`}</text>
          {Array.from({ length: 80 }, (_, i) => {
            const gone = i >= 52 ? ease(back) : 0;
            return <circle key={i} cx={900 + (i % 10) * 62 - gone * 60} cy={210 + Math.floor(i / 10) * 66} r={22} fill={i < claimed ? "#C08600" : "#fff"} opacity={1 - gone * 0.85} />;
          })}
        </g>
      ) : null}
      <text x={1560} y={60} fontSize={26} textAnchor="end" fill="#4A3406">Example figures</text>
    </>
  );
}

const PlayIcon = ({ size, on }: { size: number; on: boolean }) => <svg width={size} height={size} viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path d={on ? "M4 3h4v14H4zM12 3h4v14h-4z" : "M4 2.5l13 7.5-13 7.5z"} /></svg>;

export function Film() {
  const [t, setT] = useState(0);
  const [on, setOn] = useState(false);
  const [begun, setBegun] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const time = useRef(0);
  const go = useCallback((v: number) => {
    time.current = v;
    setT(v);
  }, []);
  useEffect(() => {
    if (!on) return;
    let last = performance.now();
    let id = requestAnimationFrame(function step(now) {
      const next = Math.min(LENGTH, time.current + Math.min(0.1, (now - last) / 1000));
      last = now;
      go(next);
      if (next >= LENGTH) setOn(false);
      else id = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(id);
  }, [on, go]);
  const toggle = () => {
    if (!on && time.current >= LENGTH) go(0);
    setBegun(true);
    setOn(!on);
  };
  return (
    <section data-testid="film">
      <h2 className="h-big mb-8 px-6 text-center">How STOCKSIFT works</h2>
      <div ref={box} className="relative aspect-video overflow-hidden rounded-t-[24px] bg-pale">
        <svg viewBox="0 0 1600 900" className="block size-full" onClick={toggle} role="img" aria-label="A short drawn film: cards turn on a wheel, the rules sort holders into in and out, the full amount is paid in, holders claim, and the rest goes back."><Frame t={t} /></svg>
        {!on && (!begun || t >= LENGTH) ? (
          <button type="button" onClick={toggle} aria-label="Play the film" data-testid="film-play" className="absolute top-1/2 left-1/2 grid h-[54px] w-[82px] -translate-1/2 place-items-center rounded-xl bg-night/90 text-white transition-colors duration-500 ease-e hover:bg-bronze lg:h-[104px] lg:w-[162px]"><PlayIcon size={36} on={false} /></button>
        ) : null}
        <div className="absolute inset-x-0 bottom-0 flex h-10 items-center gap-3 bg-night/90 px-3 text-[14px] text-white lg:h-[52px] lg:gap-5 lg:px-6">
          <button type="button" onClick={toggle} aria-label={on ? "Pause" : "Play"} className="grid size-8 place-items-center"><PlayIcon size={16} on={on} /></button>
          <span className="w-9 tabular-nums">0:{String(Math.ceil(LENGTH - t)).padStart(2, "0")}</span>
          <input type="range" min={0} max={LENGTH} step={0.05} value={t} aria-label="Position in the film" className="h-1 min-w-0 flex-1 accent-gold" onChange={(e) => { setBegun(true); go(Number(e.target.value)); }} data-testid="film-scrub" />
          <button type="button" aria-label="Full screen" className="grid size-8 place-items-center" onClick={() => (document.fullscreenElement ? document.exitFullscreen() : box.current?.requestFullscreen?.())}>
            <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M1.5 6V2.5H6M12 2.5h4.5V6M16.5 12v3.5H12M6 15.5H1.5V12" /></svg>
          </button>
        </div>
      </div>
    </section>
  );
}
