import { test } from "node:test";
import assert from "node:assert/strict";
import { recoverTypedDataAddress } from "viem";
import { CLAIM_TYPES, claimDomain, claimLink, newCode, openCode, signClaim } from "./codes";

const C = "0x00000000000000000000000000000000000000c1" as const;
const R = "0x00000000000000000000000000000000000000a1" as const;

test("a code opens to the address in the list and signs one recipient", async () => {
  const a = newCode();
  assert.equal(openCode(a.code)!.address.toLowerCase(), a.key);
  const sig = await signClaim(a.code, C, 7, 3, R);
  const who = await recoverTypedDataAddress({ domain: claimDomain(C), types: CLAIM_TYPES, primaryType: "ClaimWithKey", message: { id: 7n, index: 3n, recipient: R }, signature: sig });
  assert.equal(who.toLowerCase(), a.key);
  assert.equal(sig.length, 132);
});
test("a code only ever sits after the # of a link", () => {
  const a = newCode();
  const u = new URL(claimLink("https://stocksift.xyz", 7, a.code));
  assert.equal(u.hash.slice(1), a.code);
  assert.ok(!(u.pathname + u.search).includes(a.code));
});
test("damaged codes are refused", () => {
  const { code } = newCode();
  for (const bad of ["", code.slice(1), `${code}A`, code.replace(/.$/, "!"), "A".repeat(43)]) assert.equal(openCode(bad), null);
});
