import { REASONS } from "@/lib/sift/rules";
import type { Out, Sifted, Why } from "@/lib/sift/compute";
import type { CodeState } from "@/lib/sift/read";
import type { Address } from "@/lib/sift/rules";

export const NO_GUARANTEE = "A list that passes every check here shows that the rules were applied. It says nothing about who is behind an address, and it is no guarantee about the token or its issuer.";

export const WHY: Record<Why, { short: string; long: string }> = {
  burn: { short: "Burn address", long: "Nobody can use this address, so it is always left out." },
  below: { short: "Below the minimum", long: "Its balance at the snapshot was below the minimum." },
  dipped: { short: "Went below the minimum", long: "Its balance was below the minimum at some moment in the holding period." },
  contract: { short: "Listed as a contract", long: "The creator listed this address as a contract." },
  "left-out": { short: "Left out by the creator", long: "The creator left this address out by name." },
  "over-limit": { short: "Outside the limit", long: "It passed every rule, but only the largest balances up to the limit are in." },
  "too-small": { short: "Part too small", long: "Its part of the total rounds to zero." },
};
/** Code read at the addresses the rules call contracts, or null when nobody has looked. */
export type Codes = ReadonlyMap<Address, CodeState> | null;
/** That there is code at an address is said only when this program has read it. */
const CONTRACT: Record<CodeState | "unread", { short: string; long: string }> = {
  code: { short: "Contract", long: "There is code at this address, and the creator leaves contracts out." },
  none: { short: "Listed as a contract, no code now", long: "The creator listed this as a contract; there is no code there now. It may be a wallet that was kept out this way, or a contract that was destroyed later. The chain can not tell which." },
  delegated: { short: "Listed as a contract, now a delegating wallet", long: "The creator listed this as a contract; there is no contract there now, only a wallet that delegates (EIP-7702). These rules count such an address as a wallet." },
  unread: { short: "Listed as a contract, not confirmed", long: "The creator listed this as a contract. Whether there is code there now could not be read." },
};
export const contractWords = (account: string, codes: Codes) => CONTRACT[codes?.get(account.toLowerCase() as Address) ?? "unread"];
export const whyShort = (o: Out, codes: Codes) => (o.why === "contract" ? contractWords(o.account, codes).short : o.why === "left-out" && o.reason ? REASONS[o.reason] : WHY[o.why].short);

/** The one answer an address gets. */
export function answerFor(s: Sifted, address: string, codes: Codes): { in: true; amount: bigint; balance: bigint } | { in: false; text: string; balance: bigint | null } {
  const a = address.toLowerCase();
  const yes = s.in.find((x) => x.account === a);
  if (yes) return { in: true, amount: yes.amount, balance: yes.balance };
  const no = s.out.find((x) => x.account === a);
  if (no?.why === "contract") return { in: false, text: contractWords(a, codes).long, balance: no.balance };
  if (no) return { in: false, text: no.why === "left-out" && no.reason ? `${WHY[no.why].long} Reason given: ${REASONS[no.reason]}.` : WHY[no.why].long, balance: no.balance };
  return { in: false, text: "It held none of this token at the snapshot.", balance: null };
}
export const when = (t: number) => new Date(t * 1000).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }) + " UTC";
export function left(sec: number): string {
  if (sec <= 0) return "closed";
  if (sec < 3600) return `${Math.max(1, Math.floor(sec / 60))} min`;
  if (sec < 172_800) return `${Math.floor(sec / 3600)} hours`;
  return `${Math.floor(sec / 86_400)} days`;
}
export function save(name: string, text: string, type = "text/plain") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5_000);
}
