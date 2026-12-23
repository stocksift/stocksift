import { test } from "node:test";
import assert from "node:assert/strict";
import { amount, exact, parseAmount } from "./units";

test("amounts go in and out without floating point", () => {
  assert.equal(parseAmount("1,250.5", 18), 1250500000000000000000n);
  assert.equal(parseAmount(".5", 6), 500000n);
  assert.equal(parseAmount("0.0000001", 6), null);
  for (const bad of ["", ".", "-1", "1e5", "1,5", "abc"]) assert.equal(parseAmount(bad, 18), null, bad);
  assert.equal(amount(1999999999999999999n, 18), "1.9999");
  assert.equal(amount(1n, 18), "<0.0001");
  assert.equal(amount(0n, 18), "0");
  assert.equal(exact(1000001n, 6), "1.000001");
  assert.equal(parseAmount(exact(123456789012345678901n, 18), 18), 123456789012345678901n);
});
