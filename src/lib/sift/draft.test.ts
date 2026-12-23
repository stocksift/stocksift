import { test } from "node:test";
import assert from "node:assert/strict";
import { readDraft } from "./draft";

const T = `0x${"Ab".repeat(20)}`;
const ok = { token: T, min: "1", each: "5" };
test("a draft from JSON is read strictly", () => {
  const d = readDraft({ ...ok, exclude: [{ a: T, why: "team" }] });
  assert.ok(!("error" in d) && d.token === T.toLowerCase() && d.dropContracts && d.limit === 500 && d.exclude[0].a === T.toLowerCase());
  for (const bad of [{ token: "x" }, { min: 1 }, { min: "0" }, { min: "1.5" }, { share: "5" }, { each: undefined }, { limit: 501 }, { limit: 0 }, { block: -1 }, { block: "9" }, { holdFrom: 1.5 }, { exclude: [{ a: T, why: "constructor" }] }, { exclude: [{ a: T, why: "team" }, { a: T.toLowerCase(), why: "paid" }] }]) assert.ok("error" in readDraft({ ...ok, ...bad }), JSON.stringify(bad));
});
