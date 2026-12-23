import { CHAIN } from "@/config/brand";
import { httpSend, makeIo } from "@/lib/sift/io";

/** A sift in the browser asks the chain's public RPC itself; where the browser can not use its answer, this site's relay is asked. */
let io: ReturnType<typeof makeIo> | null = null;
export const browserIo = () => (io ??= makeIo([httpSend(CHAIN.rpc), httpSend("/api/rpc")]));

/** Call before a run; the result says which way that run's data came. */
export function countSources(): () => string {
  const [direct, relayed] = browserIo().served;
  return () => {
    const now = browserIo().served;
    return sourceWords(now[0] - direct, now[1] - relayed);
  };
}
const n = (v: number) => `${v.toLocaleString("en-US")} ${v === 1 ? "request" : "requests"}`;
export function sourceWords(direct: number, relayed: number): string {
  if (relayed === 0) return `This browser read the chain's public RPC directly (${n(direct)}).`;
  const why = "because this browser could not use the public RPC's answers";
  if (direct === 0) return `The chain was read through this site's server (${n(relayed)}), ${why}.`;
  return `This browser read the chain's public RPC directly (${n(direct)}); the rest went through this site's server (${n(relayed)}), ${why}.`;
}
