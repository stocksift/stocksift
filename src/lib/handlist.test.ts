import { test } from "node:test";
import assert from "node:assert/strict";
import { readHandList } from "./handlist";

const A = `0x${"Aa".repeat(20)}`;
const B = `0x${"bb".repeat(20)}`;
test("a hand-written list is read whole or refused with the line", () => {
  const r = readHandList(`${A} 0.5\n\n${B},2`, 18, null);
  assert.ok("ok" in r && r.ok.length === 2 && r.ok[0].account === A.toLowerCase() && r.ok[1].amount === 2n * 10n ** 18n);
  assert.ok("ok" in readHandList(A, 18, 5n));
  const line = (t: string) => { const x = readHandList(t, 18, null); return "error" in x ? x.error : ""; };
  assert.match(line(`${A} 1\n${A.toLowerCase()} 2`), /Line 2 repeats/);
  assert.match(line(`${A} 1\nhello 1`), /Line 2 is not/);
  assert.match(line(A), /Line 1 has no valid amount/);
  assert.match(line(`${A} 1 2`), /Line 1/);
  assert.match(line(`0x${"0".repeat(40)} 1`), /zero address/);
  assert.match(line(Array.from({ length: 501 }, (_, i) => `0x${(i + 1).toString(16).padStart(40, "0")} 1`).join("\n")), /501/);
});
