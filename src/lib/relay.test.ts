import { test } from "node:test";
import assert from "node:assert/strict";
import { decodeFunctionData, encodeFunctionData, encodeFunctionResult } from "viem";
import { bySymbol } from "@/config/contracts";
import { MULTICALL_ABI } from "@/lib/abi";
import { makeIo } from "@/lib/sift/io";
import { LOG_LIMIT, MAX_SPAN } from "@/lib/sift/limits";
import { TRANSFER } from "@/lib/sift/read";
import { MULTICALL3, runSift } from "@/lib/sift/run";
import { BUDGET, COST, MAX_CALLS, MAX_GAS, MAX_INNER, MIN_UNITS, readAggregate, checkBatch, runRelay, type Call } from "./relay";

const A = bySymbol("SPCX").token;
const OTHER = "0x000000000000000000000000000000000000dEaD";
const call = (to: string, data = "0x", extra: Record<string, unknown> = {}, tag = "latest") => ({ method: "eth_call", params: [{ to, data, ...extra }, tag] });
const logs = (f: Record<string, unknown>) => [{ method: "eth_getLogs", params: [{ address: OTHER, topics: [TRANSFER], fromBlock: "0x0", toBlock: "0x10", ...f }] }];
const passes = (b: Parameters<typeof checkBatch>[0]) => "units" in checkBatch(b);

test("listed tokens, their feeds and plain reads of any token pass", () => {
  assert.ok(passes([call(A, "0x18160ddd")]));
  assert.ok(passes([call(bySymbol("SPCX").feed, "0xfeaf968c")]));
  assert.ok(passes([call(OTHER, "0x18160ddd", {}, "0x8abcdef")]));
  assert.ok(passes([call(OTHER, `0x70a08231${"0".repeat(64)}`)]));
  assert.ok(!passes([call(OTHER, `0xa9059cbb${"0".repeat(128)}`)]));
  assert.ok(!passes([{ method: "eth_estimateGas", params: [{ to: OTHER, data: "0x18160ddd" }] }]));
});
test("overrides, other field spellings, value and large gas are refused", () => {
  assert.ok(!passes([{ method: "eth_call", params: [{ to: A, data: "0x" }, "latest", { [A]: { code: "0x00" } }] }]));
  for (const x of [{ TO: A }, { value: "0x1" }, { gas: "0xffffffff" }, { from: "me" }]) assert.ok(!passes([call(A, "0x00", x)]));
  assert.ok(!passes([{ method: "eth_sendRawTransaction", params: ["0x00"] }]));
  assert.ok(!passes([{ method: "constructor", params: [] }]));
  assert.ok(!passes([{ method: "eth_getBlockByNumber", params: ["latest", true] }]));
  assert.ok(!passes(Array.from({ length: MAX_CALLS + 1 }, () => call(A))));
});
test("logs: one address, Transfer only, a bounded range, and not in a batch", () => {
  assert.ok(passes(logs({})));
  assert.ok(passes(logs({ toBlock: `0x${(MAX_SPAN - 1).toString(16)}` })));
  for (const x of [{ toBlock: `0x${MAX_SPAN.toString(16)}` }, { topics: [] }, { topics: [null] }, { topics: [`0x${"1".repeat(64)}`] }, { address: [OTHER, A] }, { address: undefined }, { toBlock: "latest" }, { blockHash: "0x" }, { fromBlock: "0x20" }]) assert.ok(!passes(logs(x)), JSON.stringify(x));
  assert.ok(!passes([...logs({}), ...logs({})]));
});
test("a refused or over-budget request never reaches the chain", async () => {
  let reached = 0;
  let units = 0;
  const deps = { charge: async (u: number) => ((units += u) > 1 ? "slow down" : null), one: async () => (reached++, { result: 1 }), many: async () => (reached++, []) };
  assert.equal((await runRelay(call(OTHER), deps)).status, 400);
  assert.equal(units, MIN_UNITS);
  assert.equal((await runRelay(call(A), deps)).status, 429);
  // Over budget, the body is not even read.
  let opened = 0;
  assert.equal((await runRelay(async () => (opened++, call(A)), deps)).status, 429);
  assert.equal(opened, 0);
  assert.equal(reached, 0);
});

const read = (target: string, callData = `0x70a08231${"0".repeat(64)}`) => ({ target: target as `0x${string}`, allowFailure: false, callData: callData as `0x${string}` });
const multi = (inner: ReturnType<typeof read>[]) => encodeFunctionData({ abi: MULTICALL_ABI, functionName: "aggregate3", args: [inner] });

test("a multicall is opened: every inner call has to pass by itself", () => {
  assert.ok(passes([call(MULTICALL3, multi([read(OTHER), read(A, "0x18160ddd")]))]));
  // An unlisted target with anything but a plain read.
  assert.ok(!passes([call(MULTICALL3, multi([read(OTHER), read(OTHER, `0xa9059cbb${"0".repeat(128)}`)]))]));
  assert.ok(!passes([call(MULTICALL3, multi([read(OTHER, "0xdeadbeef")]))]));
  // Nested, other functions of the same contract, extra bytes, value, and gas estimates.
  assert.ok(!passes([call(MULTICALL3, multi([read(MULTICALL3, multi([read(OTHER)]))]))]));
  assert.ok(!passes([call(MULTICALL3, "0x252dba42")]));
  assert.ok(!passes([call(MULTICALL3, "0x4d2301cc" + "0".repeat(64))]));
  assert.ok(!passes([call(MULTICALL3, "0x18160ddd")]));
  assert.ok(!passes([call(MULTICALL3, `${multi([read(OTHER)])}${"0".repeat(64)}`)]));
  assert.ok(!passes([call(MULTICALL3, multi([read(OTHER)]), { value: "0x1" })]));
  assert.ok(!passes([{ method: "eth_estimateGas", params: [{ to: MULTICALL3, data: multi([read(OTHER)]) }] }]));
});
test("inner calls are counted and paid for", () => {
  const n = (k: number) => checkBatch([call(MULTICALL3, multi(Array.from({ length: k }, () => read(OTHER))))]);
  assert.deepEqual(n(1), { units: 3 });
  assert.deepEqual(n(MAX_INNER), { units: 2 + Math.ceil(MAX_INNER / 4) });
  assert.ok("error" in n(MAX_INNER + 1));
  assert.ok("error" in n(0));
});
test("the multicalls a sift really sends pass", async () => {
  const sent: unknown[] = [];
  const holders = Array.from({ length: 600 }, (_, i) => `0xb${(i + 1).toString(16).padStart(39, "0")}` as `0x${string}`);
  const word = (v: bigint | string) => (typeof v === "string" ? `0x${v.slice(2).padStart(64, "0")}` : `0x${v.toString(16).padStart(64, "0")}`);
  const io = {
    ask: async (method: string, params: unknown[]) => {
      sent.push({ method, params });
      const tx = params[0] as { to?: string; data?: `0x${string}` };
      const value =
        method === "eth_blockNumber" ? "0x3e8"
        : method === "eth_getBlockByNumber" ? { number: params[0], hash: `0x${"1".repeat(64)}` }
        : method === "eth_getLogs" ? holders.map((h, i) => ({ address: OTHER.toLowerCase(), topics: [TRANSFER, word(0n), word(h)], data: word(5n), blockNumber: "0x1", logIndex: `0x${i.toString(16)}` }))
        : method === "eth_getCode" ? "0x"
        : tx.to === MULTICALL3 ? encodeFunctionResult({ abi: MULTICALL_ABI, functionName: "aggregate3", result: decodeFunctionData({ abi: MULTICALL_ABI, data: tx.data! }).args[0].map(() => ({ success: true, returnData: word(5n) as `0x${string}` })) })
        : word(3000n);
      return { ok: true as const, value };
    },
  };
  const r = await runSift(io, { token: OTHER.toLowerCase() as `0x${string}`, block: null, min: 1n, holdFrom: null, dropContracts: true, exclude: [], limit: 500, split: { mode: "equal", each: 1n } }, { max: 1000 });
  assert.equal(r.sifted.in.length, 500);
  const multis = (sent as Call[]).filter((c) => (c.params?.[0] as { to?: string })?.to === MULTICALL3);
  assert.equal(multis.length, 3);
  for (const c of sent as Call[]) assert.ok(passes([c]), JSON.stringify(c).slice(0, 200));
});
test("the relay passes on that a range is too full, as a fixed text", async () => {
  const out = await runRelay(logs({})[0], { charge: async () => null, one: async () => ({ error: { code: -32000, message: LOG_LIMIT } }), many: async () => [] });
  const io = makeIo([async () => ({ status: out.status, text: JSON.stringify(out.body) })]);
  assert.deepEqual(await io.ask("eth_getLogs", []), { ok: false, why: "many" });
});
test("a call without a gas limit is forwarded with one", async () => {
  const seen: { method: string; params: unknown[] }[] = [];
  const deps = { charge: async () => null, one: async (method: string, params: unknown[]) => (seen.push({ method, params }), { result: "0x" }), many: async (c: { method: string; params: unknown[] }[]) => (seen.push(...c), c.map(() => "0x")) };
  await runRelay(call(A, "0x18160ddd"), deps);
  await runRelay([call(A, "0x18160ddd"), call(A, "0x18160ddd", { gas: "0x5208" })], deps);
  await runRelay({ method: "eth_estimateGas", params: [{ to: A, data: "0x" }] }, deps);
  const gas = seen.map((c) => Number((c.params[0] as { gas: string }).gas));
  assert.deepEqual(gas, [MAX_GAS, MAX_GAS, 0x5208, MAX_GAS]);
  assert.ok("error" in checkBatch([call(A, "0x", { gas: `0x${(MAX_GAS + 1).toString(16)}` })]));
});
test("a visit and the heaviest browser sift fit one budget, and one network stays a small part of the site", () => {
  const sift = 70 * COST.eth_getLogs + 8 * (COST.eth_call + Math.ceil(MAX_INNER / 4)) + 2_000 * COST.eth_getCode + 40;
  assert.ok(sift + 60 <= BUDGET.units, String(sift));
  // 100,000 transfers in the last ten million blocks, 90 days of holding: 45 log reads, then 38 again.
  assert.ok(sift + (45 + 38 - 70) * COST.eth_getLogs + 60 <= BUDGET.units);
  assert.ok(BUDGET.networks >= 2 && BUDGET.networks <= 4);
  assert.ok(BUDGET.units * BUDGET.networks <= BUDGET.siteUnits / 4);
});

const w = (n: number | bigint) => n.toString(16).padStart(64, "0");
const HEAD = "0x82ad56cb";
test("crafted multicall layouts are refused in time bounded by their size", () => {
  const element = `${w(BigInt(OTHER))}${w(0)}${w(96)}${w(36)}${`70a08231${"0".repeat(64)}`.padEnd(128, "0")}`;
  const list = (n: number, offsets: (i: number) => number | bigint, tail: string) => `${HEAD}${w(32)}${w(n)}${Array.from({ length: n }, (_, i) => w(offsets(i))).join("")}${tail}`;
  // The standard layout by hand equals the encoder's, so the bad ones below differ only in what they name.
  assert.equal(list(2, (i) => 64 + i * 192, element + element), multi([read(OTHER), read(OTHER)]).toLowerCase());
  assert.equal(readAggregate(list(2, (i) => 64 + i * 192, element + element))?.length, 2);
  const filler = "0".repeat(60_000 - (60_000 % 64));
  const bad = {
    "all offsets at one element": list(250, () => 250 * 32, element + filler),
    "overlapping offsets": list(2, (i) => 64 + i * 32, element + element),
    "falling offsets": list(2, (i) => 256 - i * 192, element + element),
    "offset out of bounds": list(1, () => 1_000_000, element),
    "huge offset": list(1, () => (1n << 256n) - 32n, element),
    "huge length word": `${HEAD}${w(32)}${w((1n << 256n) - 1n)}${filler}`,
    "large length word": `${HEAD}${w(32)}${w(0xffffffff)}${filler}`,
    "outer offset elsewhere": `${HEAD}${w(64)}${w(0)}${w(1)}${w(32)}${element}`,
    "huge inner data": list(1, () => 32, `${w(BigInt(OTHER))}${w(0)}${w(96)}${w(0xfffffff)}${filler}`),
    "inner data over the cap": list(1, () => 32, `${w(BigInt(OTHER))}${w(0)}${w(96)}${w(128)}${"0".repeat(256)}`),
    "bytes after the end": list(1, () => 32, element + w(0)),
  };
  const start = performance.now();
  for (let i = 0; i < 50; i++) for (const [name, data] of Object.entries(bad)) assert.ok(!passes([call(MULTICALL3, data)]), name);
  const ms = performance.now() - start;
  assert.ok(ms < 1_500, `${ms} ms for ${50 * Object.keys(bad).length} refusals`);
});
test("the size of a whole batch is checked before any call is opened", () => {
  const big = multi(Array.from({ length: MAX_INNER }, () => read(OTHER)));
  assert.ok(passes([call(MULTICALL3, big)]));
  assert.deepEqual(checkBatch([call(MULTICALL3, big), call(MULTICALL3, big)]), { error: "Call data too large." });
});
