import "server-only";
import { spend } from "@/lib/ratelimit";
import { BUDGET } from "@/lib/relay";
import type { Store } from "@/lib/server/store";

/** One budget for every chain read made for a caller, whether through /api/rpc or /api/sift. Null = paid, text = refused. */
export async function chargeRpc(store: Store | null, ip: string, units: number): Promise<string | null> {
  if (!(await spend(store, "rpc", ip, units, BUDGET.units, BUDGET.windowSec, { aggregate: BUDGET.networks }))) return "Too many chain reads from your network. Slow down a little.";
  // Reached only by calls the caller's own budgets accepted, so one network can not use up the site's total.
  if (!(await spend(store, "rpc-site", "all", units, BUDGET.siteUnits, BUDGET.windowSec))) return "The relay is busy. Try again shortly.";
  return null;
}
