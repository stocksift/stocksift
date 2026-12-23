import { test } from "node:test";
import assert from "node:assert/strict";
import type { Io } from "./read";
import { blockAt } from "./when";

test("the block at a time is exact, also with uneven blocks", async () => {
  const time = (n: number) => 1_000 + Math.floor(n / 9) + (n > 700 ? 500 : 0);
  let asked = 0;
  const io: Io = { ask: async (_m, p) => (asked++, { ok: true, value: { number: p[0], timestamp: `0x${time(Number(p[0])).toString(16)}` } }) };
  for (const t of [1_000, 1_001, 1_050, 1_077, 1_200, 1_600, 1_610]) {
    const n = await blockAt(io, t, 1_000);
    assert.ok(time(n) <= t && (n === 1_000 || time(n + 1) > t), `${t} -> ${n}`);
  }
  assert.equal(await blockAt(io, 10, 1_000), 0);
  assert.ok(asked < 250, String(asked));
});
