import type { ReactNode } from "react";
import type { Slot } from "@/config/assets";

/*
 * The wheel of cards. A card is a slice of a ring: outer radius 1143, inner 925, 14.7 degrees wide, corners of 28, one card every
 * 15.9 degrees. Card coordinates start at the middle of the outer edge; x runs from about -145 to 145, y from 0 to 218.
 */
export const RADIUS = 1143;
export const STEP = 15.9;
const DEPTH = 218;
const HALF = (7.35 * Math.PI) / 180;
const CORNER = 28;

const at = (r: number, a: number) => `${(r * Math.sin(a)).toFixed(2)} ${(RADIUS - r * Math.cos(a)).toFixed(2)}`;
export const WEDGE = (() => {
  const ro = RADIUS;
  const ri = RADIUS - DEPTH;
  const co = CORNER / ro;
  const ci = CORNER / ri;
  return [
    `M${at(ro, -HALF + co)}`,
    `A${ro} ${ro} 0 0 1 ${at(ro, HALF - co)}`,
    `Q${at(ro, HALF)} ${at(ro - CORNER, HALF)}`,
    `L${at(ri + CORNER, HALF)}`,
    `Q${at(ri, HALF)} ${at(ri, HALF - ci)}`,
    `A${ri} ${ri} 0 0 0 ${at(ri, -HALF + ci)}`,
    `Q${at(ri, -HALF)} ${at(ri + CORNER, -HALF)}`,
    `L${at(ro - CORNER, -HALF)}`,
    `Q${at(ro, -HALF)} ${at(ro, -HALF + co)}Z`,
  ].join("");
})();

export type Face =
  | { kind: "drop"; symbol: string; line: string; under: string; share: number; count: string; example: boolean }
  | { kind: "list"; rows: [string, string, boolean][] }
  | { kind: "code"; cells: boolean[][] }
  | { kind: "clock"; big: string; under: string; share: number }
  | { kind: "back"; big: string; under: string };

const HEAD = "var(--font-gabarito), system-ui, sans-serif";
const TEXT = "var(--font-figtree), system-ui, sans-serif";
function T({ x, y, size, children, fill = "#2A1D04", bold = false, anchor = "start" }: { x: number; y: number; size: number; children: ReactNode; fill?: string; bold?: boolean; anchor?: "start" | "middle" | "end" }) {
  return <text x={x} y={y} fontSize={size} fill={fill} textAnchor={anchor} fontFamily={bold ? HEAD : TEXT} fontWeight={bold ? 800 : 500}>{children}</text>;
}
function Example({ x = -112, y = 182, dark = false }: { x?: number; y?: number; dark?: boolean }) {
  return (
    <g>
      <rect x={x} y={y} width={62} height={20} rx={5} fill={dark ? "#FFE9A6" : "#2A1D04"} fillOpacity={dark ? 1 : 0.72} />
      <T x={x + 31} y={y + 14} size={12} fill={dark ? "#4A3406" : "#fff"} anchor="middle">Example</T>
    </g>
  );
}
const BG = { drop: "#F2B824", list: "#FFF6DA", code: "#4A3406", clock: "#F4DFB0", back: "#2A1D04" } as const;

function Inner({ f }: { f: Face }) {
  switch (f.kind) {
    case "drop":
      return (
        <>
          <circle cx={92} cy={30} r={110} fill="#FFD75E" />
          <circle cx={92} cy={30} r={66} fill="#FFE9A6" />
          <circle cx={84} cy={60} r={33} fill="#fff" />
          <T x={84} y={65.5} size={17} bold fill="#4A3406" anchor="middle">{f.symbol}</T>
          <T x={-112} y={76} size={31} bold>{f.line}</T>
          <T x={-112} y={104} size={16}>{f.under}</T>
          <rect x={-112} y={128} width={224} height={9} rx={4.5} fill="#2A1D04" fillOpacity={0.16} />
          <rect x={-112} y={128} width={224 * f.share} height={9} rx={4.5} fill="#4A3406" />
          <T x={-112} y={162} size={15} bold>{f.count}</T>
          {f.example ? <Example x={48} y={148} /> : null}
        </>
      );
    case "list":
      return (
        <>
          {f.rows.map(([a, why, ok], i) => (
            <g key={a} transform={`translate(-114 ${26 + i * 36})`}>
              <rect width={228} height={30} rx={8} fill={ok ? "#FFE9A6" : "#fff"} stroke={ok ? "#C08600" : "#D8D8D8"} />
              <circle cx={16} cy={15} r={7.5} fill={ok ? "#4A3406" : "#fff"} stroke={ok ? "#4A3406" : "#8c8c8b"} strokeWidth={1.5} />
              <path d={ok ? "M12.5 15.2l2.5 2.5 4.6-5" : "M13 15h6"} fill="none" stroke={ok ? "#FFE9A6" : "#6f6f6f"} strokeWidth={1.8} />
              <text x={32} y={20} fontSize={12.5} fontFamily="ui-monospace, Menlo, monospace" fill="#232323">{a}</text>
              <T x={218} y={20} size={12.5} anchor="end" fill={ok ? "#4A3406" : "#6f6f6f"}>{why}</T>
            </g>
          ))}
          <Example x={-31} y={174} />
        </>
      );
    case "code": {
      const c = 116 / f.cells.length;
      return (
        <>
          <circle cx={-90} cy={190} r={120} fill="#5D430C" />
          <rect x={-114} y={36} width={136} height={136} rx={12} fill="#fff" />
          <path transform="translate(-104 46)" fill="#2A1D04" d={f.cells.flatMap((r, y) => r.map((on, x) => (on ? `M${(x * c).toFixed(2)} ${(y * c).toFixed(2)}h${c.toFixed(2)}v${c.toFixed(2)}h-${c.toFixed(2)}z` : ""))).join("")} />
          <T x={38} y={72} size={25} bold fill="#FFE9A6">Claim</T>
          <T x={38} y={98} size={25} bold fill="#FFE9A6">code</T>
          <T x={38} y={124} size={14} fill="#fff">works once</T>
          <Example dark x={38} y={142} />
        </>
      );
    }
    case "clock":
      return (
        <>
          <circle cx={74} cy={98} r={48} fill="#fff" />
          <circle cx={74} cy={98} r={40} fill="none" stroke="#FFE9A6" strokeWidth={12} />
          <circle cx={74} cy={98} r={40} fill="none" stroke="#C08600" strokeWidth={12} strokeDasharray={`${(251.3 * f.share).toFixed(1)} 252`} transform="rotate(-90 74 98)" />
          <T x={-112} y={90} size={34} bold>{f.big}</T>
          <T x={-112} y={115} size={16}>{f.under}</T>
          <Example x={-112} y={134} />
        </>
      );
    case "back":
      return (
        <>
          <circle cx={100} cy={200} r={130} fill="#3D2C0A" />
          <path d="M-64 72a24 24 0 1 1-22-28" fill="none" stroke="#F2B824" strokeWidth={8} strokeLinecap="round" />
          <path d="M-90 32l10 12-13 9" fill="none" stroke="#F2B824" strokeWidth={8} strokeLinecap="round" strokeLinejoin="round" />
          <T x={-112} y={132} size={30} bold fill="#FFE9A6">{f.big}</T>
          <T x={-112} y={156} size={15} fill="#fff">{f.under}</T>
          <Example dark x={50} y={62} />
        </>
      );
  }
}

/** Cards set on the wheel, `turn` in degrees. `slots[i].src` replaces a drawing with a picture in the same crop. */
export function Wheel({ faces, prefix, turn = 0, first = -2, slots }: { faces: Face[]; prefix: string; turn?: number; first?: number; slots?: Slot[] }) {
  return (
    <g transform={`rotate(${turn} 0 ${RADIUS})`}>
      {faces.map((f, i) => {
        const id = `${prefix}${i}`;
        const src = slots?.[i]?.src;
        return (
          <g key={id} transform={`rotate(${(first + i) * STEP} 0 ${RADIUS})`}>
            <clipPath id={id}><path d={WEDGE} /></clipPath>
            <g clipPath={`url(#${id})`}>
              <rect x={-150} y={-2} width={300} height={232} fill={BG[f.kind]} />
              {src ? <image href={src} x={-150} y={-2} width={300} height={232} preserveAspectRatio="xMidYMid slice" /> : <Inner f={f} />}
            </g>
          </g>
        );
      })}
    </g>
  );
}
