import { test } from "node:test";
import assert from "node:assert/strict";
import { spend } from "@/lib/ratelimit";
import { BUDGET, MAX_GAS } from "@/lib/relay";
import { IncompleteRead } from "@/lib/sift/read";
import { runSift } from "@/lib/sift/run";
import { chargeRpc } from "./charge";
import { Turns } from "./queue";
import { siftIo } from "./sift-io";

test("a second run of the same caller is refused while another caller is still served", async () => {
  const t = new Turns(3, 1_000);
  const a = await t.take("n4:10.0.0.1");
  assert.ok("release" in a);
  assert.deepEqual(await t.take("n4:10.0.0.1"), { refused: "yours is running" });
  const b = t.take("n4:10.9.0.1");
  a.release();
  const turn = await b;
  assert.ok("release" in turn);
  // The first caller may line up again, and gets the next turn.
  const again = t.take("n4:10.0.0.1");
  turn.release();
  turn.release();
  assert.ok("release" in (await again));
});
test("the line is short, one network gets two places, and waiting ends", async () => {
  const t = new Turns(3, 30);
  assert.ok("release" in (await t.take("n4:10.0.0.1")));
  const second = t.take("n4:10.0.0.2");
  assert.deepEqual(await t.take("n4:10.0.0.3"), { refused: "full" });
  const more = [t.take("n4:10.1.0.1"), t.take("n4:10.2.0.1")];
  assert.deepEqual(await t.take("n4:10.3.0.1"), { refused: "full" });
  assert.deepEqual(await Promise.all([second, ...more]), [{ refused: "full" }, { refused: "full" }, { refused: "full" }]);
  // Nobody who gave up keeps a place.
  const next = t.take("n4:10.3.0.1");
  assert.deepEqual(await next, { refused: "full" });
});
test("one network can not use up the site's budget", async () => {
  let used = 0;
  for (let host = 1; host <= 254; host++) for (let i = 0; i < 5; i++) if ((await chargeRpc(null, `n4:10.77.0.${host}`, 1_500)) === null) used += 1_500;
  assert.ok(used <= BUDGET.units * BUDGET.networks && used > BUDGET.units, String(used));
  assert.equal(await chargeRpc(null, "n4:10.78.0.1", 1_500), null);
  // Sift starts: one per caller, three per network.
  const start = (ip: string) => spend(null, "sift-test", ip, 1, 1, 180, { aggregate: 3 });
  assert.deepEqual([await start("n4:10.79.0.1"), await start("n4:10.79.0.1"), await start("n4:10.79.0.2"), await start("n4:10.79.0.3"), await start("n4:10.79.0.4"), await start("n4:10.80.0.1")], [true, false, true, true, false, true]);
});

const T = `0x${"c".repeat(40)}` as const;
const draft = { token: T, block: null, min: 1n, holdFrom: null, dropContracts: true, exclude: [], limit: 5, split: { mode: "equal" as const, each: 1n } };
const chain = async (calls: { method: string; params: unknown[] }[]) => {
  const v = (c: { method: string; params: unknown[] }) => (c.method === "eth_blockNumber" ? "0x3e8" : c.method === "eth_getBlockByNumber" ? { number: c.params[0], hash: `0x${"1".repeat(64)}` } : []);
  return { status: 200, text: JSON.stringify({ id: 0, result: v(calls[0]) }) };
};
test("a run that is out of time, out of budget or abandoned ends as an error", async () => {
  let clock = 0;
  const late = siftIo({ maxMs: 10, now: () => (clock += 4), charge: async () => null, send: chain });
  await assert.rejects(runSift(late, draft, { max: 10 }), IncompleteRead);
  let paid = 0;
  const poor = siftIo({ maxMs: 1e6, charge: async (u) => ((paid += u) > 5 ? "Too many chain reads." : null), send: chain });
  await assert.rejects(runSift(poor, draft, { max: 10 }), /Too many chain reads. There is no result./);
  const gone = siftIo({ maxMs: 1e6, signal: AbortSignal.abort(), charge: async () => null, send: chain });
  await assert.rejects(runSift(gone, draft, { max: 10 }), IncompleteRead);
});

test("a host over its own budget no longer moves the counter of its network", async () => {
  const go = (ip: string) => spend(null, "own-first", ip, 1, 2, 600, { aggregate: 3 });
  for (let i = 0; i < 200; i++) await go("n4:10.81.0.1");
  // The network may use 6; the noisy host was only ever charged for its own 2, so two more hosts still fit completely.
  assert.deepEqual([await go("n4:10.81.0.2"), await go("n4:10.81.0.2"), await go("n4:10.81.0.3"), await go("n4:10.81.0.3"), await go("n4:10.81.0.4")], [true, true, true, true, false]);
});
test("every read of a server-side sift carries the gas cap", async () => {
  const seen: { method: string; params: unknown[] }[] = [];
  const io = siftIo({ maxMs: 1e6, charge: async () => null, send: async (calls) => (seen.push(...calls), { status: 200, text: JSON.stringify(calls.length === 1 ? { id: 0, result: "0x" } : calls.map((_, id) => ({ id, result: "0x" }))) }) });
  await io.ask("eth_call", [{ to: T, data: "0x18160ddd" }, "0x1"]);
  await io.ask("eth_call", [{ to: "0xca11bde05977b3631167028862be2a173976ca11", data: "0x82ad56cb" }, "0x1"]);
  await io.ask("eth_blockNumber", []);
  assert.deepEqual(seen.map((c) => (c.params[0] as { gas?: string } | undefined)?.gas), [`0x${MAX_GAS.toString(16)}`, `0x${MAX_GAS.toString(16)}`, undefined]);
});
