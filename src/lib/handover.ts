import { storageKey } from "@/config/storage";
import type { Address } from "@/lib/sift/rules";

/** Passes a finished sift from /sift to /new inside this tab. Nothing is sent anywhere. */
export type Handover = { give: string; rulesText: string; block: number; entries: { account: Address; amount: string }[]; from: string };
const KEY = storageKey("list");
export function putList(h: Handover) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(h));
    return true;
  } catch {
    return false;
  }
}
export function takeList(): Handover | null {
  try {
    const h = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as Handover | null;
    return h && Array.isArray(h.entries) && typeof h.rulesText === "string" ? h : null;
  } catch {
    return null;
  }
}
