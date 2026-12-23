import { bytesToHex, hexToBytes } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { CHAIN } from "@/config/brand";
import type { Address } from "@/lib/sift/rules";

/*
 * Claim codes. A code is a one-time private key; the list only holds its address. Whoever has the code can claim that one entry, so
 * it is made in the creator's browser and travels only after the "#" of a link, which browsers never send to a server.
 */
const TEXT = /^[A-Za-z0-9_-]{43}$/;
const toText = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

export type Code = { code: string; key: Address };
export function newCode(): Code {
  for (;;) {
    const b = crypto.getRandomValues(new Uint8Array(32));
    try {
      return { code: toText(b), key: privateKeyToAccount(bytesToHex(b)).address.toLowerCase() as Address };
    } catch {
      // not a valid key (practically never): draw again
    }
  }
}
export function openCode(code: string) {
  const c = code.trim();
  if (!TEXT.test(c)) return null;
  try {
    const bin = atob(c.replace(/-/g, "+").replace(/_/g, "/"));
    const account = privateKeyToAccount(bytesToHex(Uint8Array.from(bin, (x) => x.charCodeAt(0))));
    return toText(hexToBytes(bytesToHex(Uint8Array.from(bin, (x) => x.charCodeAt(0))))) === c ? account : null;
  } catch {
    return null;
  }
}
export const claimDomain = (contract: Address) => ({ name: "StockSiftDrops", version: "1", chainId: CHAIN.id, verifyingContract: contract }) as const;
export const CLAIM_TYPES = { ClaimWithKey: [{ name: "id", type: "uint256" }, { name: "index", type: "uint256" }, { name: "recipient", type: "address" }] } as const;

export function signClaim(code: string, contract: Address, id: number, index: number, recipient: Address) {
  const account = openCode(code);
  if (!account) throw new Error("This claim code is not complete.");
  return account.signTypedData({ domain: claimDomain(contract), types: CLAIM_TYPES, primaryType: "ClaimWithKey", message: { id: BigInt(id), index: BigInt(index), recipient } });
}
export const claimLink = (origin: string, id: number, code: string) => `${origin}/claim/${id}#${code}`;
