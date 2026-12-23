import { test } from "node:test";
import assert from "node:assert/strict";
import { sourceWords } from "./browserIo";
import { multiplierWords } from "./multiplier";
import { applyRules, tally, ZERO } from "./sift/compute";
import type { Address, SiftRules } from "./sift/rules";
import type { CodeState } from "./sift/read";
import { rebuiltVerdict, rulesProblem } from "./verdict";
import { answerFor, whyShort } from "./words";

const A = `0x${"a1".repeat(20)}` as Address;
const rules: SiftRules = { kind: "sift", token: `0x${"cc".repeat(20)}`, block: 100, blockHash: `0x${"1".repeat(64)}`, min: 1n, holdFrom: null, contracts: { drop: true, at: 100, list: [A] }, exclude: [], limit: 5, split: { mode: "equal", each: 1n } };
const sifted = applyRules(tally([{ block: 1, index: 0, from: ZERO, to: A, value: 5n }], 100, null), rules);
const says = (codes: Map<Address, CodeState> | null) => {
  const x = answerFor(sifted, A.toUpperCase().replace("0X", "0x"), codes);
  return x.in ? "" : `${x.text} | ${whyShort(sifted.out[0], codes)}`;
};

test("there is code at this address: only after reading it", () => {
  assert.match(says(new Map([[A, "code"]])), /^There is code at this address/);
  for (const codes of [null, new Map(), new Map([[A, "none"]]), new Map([[A, "delegated"]])] as (Map<Address, CodeState> | null)[]) assert.doesNotMatch(says(codes), /There is code at this address/);
  assert.match(says(new Map([[A, "none"]])), /The creator listed this as a contract; there is no code there now/);
  assert.match(says(new Map([[A, "delegated"]])), /delegates \(EIP-7702\)/);
  assert.match(says(null), /could not be read/);
});

test("the verdict is good only when nothing speaks against the list", () => {
  const ok = { code: new Map<Address, CodeState>([[A, "code"]]), noCodeNow: [], delegatedNow: [], codeNow: [] };
  assert.equal(rebuiltVerdict(true, ok, null).good, true);
  assert.equal(rebuiltVerdict(true, { ...ok, noCodeNow: [A] }, null).good, false);
  assert.equal(rebuiltVerdict(true, { ...ok, delegatedNow: [A] }, null).good, false);
  assert.equal(rebuiltVerdict(true, { ...ok, code: null }, null).good, false);
  const unread = rebuiltVerdict(true, { ...ok, codeNow: null }, null);
  assert.deepEqual([unread.good, /one check missing/.test(unread.title)], [false, true]);
  const added = rebuiltVerdict(true, { ...ok, codeNow: [A] }, null);
  assert.equal(added.good, false);
  assert.match(added.text, /may have been added after the snapshot.* not proof of cheating/);
  // Rules that keep contracts in leave nothing to confirm.
  assert.equal(rebuiltVerdict(true, { code: new Map(), noCodeNow: [], delegatedNow: [], codeNow: [] }, null).good, true);
  assert.equal(rebuiltVerdict(true, ok, "blocks differ").good, false);
  const other = rebuiltVerdict(false, ok, null);
  assert.equal(other.good, false);
  // Another root may be the chain's fault, so the creator is not accused.
  assert.match(other.text, /or the chain's answers were incomplete/);
});

test("the contract's block and the rules' block are compared, and unreadable rules are not called hand-written", () => {
  assert.equal(rulesProblem(rules, 100), null);
  assert.match(rulesProblem(rules, 99)!, /block 99 .* block 100/);
  assert.equal(rulesProblem({ kind: "list" }, 0), null);
  assert.match(rulesProblem({ kind: "list" }, 7)!, /by hand/);
  assert.match(rulesProblem({ kind: "unread" }, 0)!, /not readable/);
});

test("the multiplier is named only where it is not one", () => {
  const E = 10n ** 18n;
  assert.equal(multiplierWords("SPCX", 18, E, E), null);
  assert.match(multiplierWords("SNDK", 18, 8n * E, E / 10n)!, /One SNDK token counts as 8 units.* 0\.1 SNDK here is 0\.8 units/);
  assert.match(multiplierWords("SNDK", 18, null, null)!, /could not be read/);
});

test("where the data came from", () => {
  assert.match(sourceWords(17, 0), /^This browser read .* directly \(17 requests\)\.$/);
  assert.match(sourceWords(0, 1), /through this site's server \(1 request\)/);
  assert.match(sourceWords(3, 9), /directly \(3 requests\); the rest .* \(9 requests\)/);
});
