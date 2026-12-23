import type { Progress as P } from "@/lib/sift/read";

const STEP: Record<P["step"], string> = { blocks: "Finding the snapshot block", transfers: "Reading transfers", again: "Reading the holding period a second time", check: "Comparing with balances on chain", code: "Looking for contracts" };
export function Progress({ p }: { p: P | null }) {
  const share = p && p.of > 0 ? Math.min(1, p.done / p.of) : 0;
  return (
    <div className="soft" role="status" aria-live="polite" data-testid="progress">
      <p className="font-head font-bold">{p ? STEP[p.step] : "Starting"}</p>
      <div className="bar mt-3"><i style={{ width: `${Math.max(2, share * 100)}%` }} /></div>
      <p className="hint mt-2">{(p?.transfers ?? 0).toLocaleString("en-US")} transfers read. Keep this tab open; there is no result until everything is read.</p>
    </div>
  );
}
