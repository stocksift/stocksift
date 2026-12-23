import assert from "node:assert/strict";
import { test } from "node:test";
import { applyRules, candidates, tally, ZERO } from "./compute";
import { makeIo } from "./io";
import { MAX_LOG_READS, MAX_LOGS_PER_ANSWER } from "./limits";
import { KEY, leafOf, packList, proofFrom, rootOf, sortEntries, totalOf, treeOf, unpackList, WALLET, type Entry } from "./list";
import { codeState, IncompleteRead, NotCountable, readTransfers, TooMuchHistory, TRANSFER, type Answer, type Io, type Transfer } from "./read";
import { readRules, RulesError, writeRules, type Address, type SiftRules } from "./rules";
import { TOO_BUSY, TOO_BUSY_OVER } from "../../config/busy.generated";
import { knownTooBusy, MULTICALL3, rebuild, recheckContracts, runSift, type Draft } from "./run";
import { concatHex, decodeFunctionData, encodeFunctionResult, keccak256, parseAbi } from "viem";

const MULTI = parseAbi(["function aggregate3((address target, bool allowFailure, bytes callData)[] calls) view returns ((bool success, bytes returnData)[])"]);
const TOKEN = "0x00000000000000000000000000000000000000aa" as Address;
const addr = (n: number) => `0x${(n + 0x1000).toString(16).padStart(40, "0")}` as Address;
const hex = (n: number | bigint) => `0x${n.toString(16)}`;
const HASH = (n: number) => `0x${n.toString(16).padStart(64, "0")}` as `0x${string}`;

/** A small chain: repeatable transfers, a log limit per answer, a widest range, and switches for bad behaviour. */
function chain(opts: { transfers: number; holders: number; head: number; limit?: number; widest?: number; seed?: number }) {
  let s = opts.seed ?? 7;
  const rand = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
  const bal = new Map<Address, bigint>();
  const logs: Transfer[] = [];
  let supply = 0n;
  for (let i = 0; i < opts.transfers; i++) {
    const block = 10 + Math.floor((i / opts.transfers) * (opts.head - 60));
    const to = addr(Math.floor(rand() * opts.holders));
    const from = i % 5 === 0 ? ZERO : addr(Math.floor(rand() * opts.holders));
    const have = from === ZERO ? 10n ** 21n : (bal.get(from) ?? 0n);
    const value = from === ZERO ? BigInt(Math.floor(rand() * 1e9)) * 10n ** 9n : (have * BigInt(Math.floor(rand() * 1000))) / 1000n;
    if (from === ZERO) supply += value;
    else bal.set(from, have - value);
    bal.set(to, (bal.get(to) ?? 0n) + value);
    logs.push({ block, index: i, from, to, value });
  }
  const state = { supply, code: new Map<string, string>(), cut: false, busyEvery: 0, downAfter: Infinity, dropOne: false, dropPair: null as null | { pair: Transfer[]; times: number }, calls: 0, logCalls: 0, many: false, order: [] as string[] };
  const io: Io = {
    sleep: async () => {},
    ask: async (method, params): Promise<Answer> => {
      state.calls++;
      if (state.calls > state.downAfter) return { ok: false, why: "down" };
      if (state.busyEvery && state.calls % state.busyEvery === 0) return { ok: false, why: "busy" };
      if (method === "eth_blockNumber") return { ok: true, value: hex(opts.head) };
      if (method === "eth_getBlockByNumber") return { ok: true, value: { number: params[0], hash: HASH(Number(params[0])) } };
      if (method === "eth_getCode") return { ok: true, value: state.code.get(params[0] as string) ?? "0x" };
      if (method === "eth_call" && (params[0] as { to: string }).to === MULTICALL3) {
        const { args } = decodeFunctionData({ abi: MULTI, data: (params[0] as { data: `0x${string}` }).data });
        return { ok: true, value: encodeFunctionResult({ abi: MULTI, functionName: "aggregate3", result: args[0].map((c) => ({ success: true, returnData: HASH(0).slice(0, 2).concat((bal.get(`0x${c.callData.slice(-40)}`) ?? 0n).toString(16).padStart(64, "0")) as `0x${string}` })) }) };
      }
      if (method === "eth_call") return { ok: true, value: HASH(0).slice(0, 2) + state.supply.toString(16).padStart(64, "0") };
      state.logCalls++;
      const f = params[0] as { fromBlock: string; toBlock: string };
      const a = Number(f.fromBlock);
      const b = Number(f.toBlock);
      if (b - a + 1 > (opts.widest ?? 1e7)) return { ok: false, why: "refused" };
      let got = logs.filter((l) => l.block >= a && l.block <= b);
      const limit = opts.limit ?? MAX_LOGS_PER_ANSWER;
      if (got.length > limit) {
        if (!state.cut) return { ok: false, why: state.many ? "many" : "refused" };
        got = got.slice(0, MAX_LOGS_PER_ANSWER);
      }
      if (state.dropOne && got.length > 3) got = got.filter((l) => l !== got.filter((x) => x.from !== ZERO && x.from !== x.to).sort((x, y) => (x.value > y.value ? -1 : 1))[0]);
      const hide = state.dropPair;
      if (hide && hide.times > 0 && got.some((l) => hide.pair.includes(l))) {
        hide.times--;
        got = got.filter((l) => !hide.pair.includes(l));
      }
      return {
        ok: true,
        value: got.map((l) => ({ address: TOKEN, topics: [TRANSFER, `0x${l.from.slice(2).padStart(64, "0")}`, `0x${l.to.slice(2).padStart(64, "0")}`], data: `0x${l.value.toString(16).padStart(64, "0")}`, blockNumber: hex(l.block), logIndex: hex(l.index) })),
      };
    },
  };
  return { io, state, logs, bal };
}
const draft = (over: Partial<Draft> = {}): Draft => ({ token: TOKEN, block: null, min: 10n ** 15n, holdFrom: null, dropContracts: true, exclude: [], limit: 500, split: { mode: "equal", each: 1000n }, ...over });

test("the same rules and block give the same root, whatever the chunking, order of answers or later transfers", async () => {
  const base = { transfers: 3000, holders: 120, head: 90_000 };
  const a = await runSift(chain(base).io, draft({ block: 50_000, split: { mode: "share", total: 10n ** 18n } }), { max: 1e6 });
  const b = await runSift(chain({ ...base, limit: 90, widest: 5_000 }).io, draft({ block: 50_000, split: { mode: "share", total: 10n ** 18n } }), { max: 1e6, span: 777 });
  const c = chain({ ...base, limit: 41, widest: 900 });
  c.state.busyEvery = 3;
  const again = await rebuild(c.io, a.rules, { max: 1e6, span: 13_333 });
  assert.ok(a.root && a.sifted.entries.length > 20);
  assert.equal(b.root, a.root);
  assert.equal(b.rulesText, a.rulesText);
  assert.equal(again.root, a.root);
  assert.deepEqual(again.sifted.entries, a.sifted.entries);
  assert.equal(packList(again.sifted.entries), packList(a.sifted.entries));
  const other = await rebuild(chain(base).io, { ...a.rules, min: a.rules.min * 1000n }, { max: 1e6 });
  assert.notEqual(other.root, a.root);
});

test("counted balances equal the chain's, at the head", async () => {
  const c = chain({ transfers: 2000, holders: 50, head: 40_000 });
  const r = await runSift(c.io, draft(), { max: 1e6 });
  for (const [a, h] of r.tally.at) assert.equal(h.balance, c.bal.get(a) ?? 0n);
  assert.equal(r.supply, c.state.supply);
});

test("a partial read is an error, never a result", async () => {
  const base = { transfers: 2000, holders: 50, head: 40_000 };
  const down = chain(base);
  down.state.downAfter = 5;
  await assert.rejects(runSift(down.io, draft(), { max: 1e6, span: 2_000 }), IncompleteRead);
  const missing = chain(base);
  missing.state.dropOne = true;
  await assert.rejects(runSift(missing.io, draft(), { max: 1e6 }), (e) => e instanceof NotCountable || e instanceof IncompleteRead);
  const refusing = chain({ ...base, widest: 0 });
  await assert.rejects(runSift(refusing.io, draft(), { max: 1e6 }), IncompleteRead);
  await assert.rejects(runSift(chain(base).io, draft(), { max: 1_999 }), TooMuchHistory);
  const supply = chain(base);
  supply.state.supply += 1n;
  await assert.rejects(runSift(supply.io, draft(), { max: 1e6 }), NotCountable);
});

test("an answer that is cut at the node's limit is read again in halves", async () => {
  const c = chain({ transfers: 24_000, holders: 60, head: 200_000 });
  c.state.cut = true;
  const all = await readTransfers(c.io, { token: TOKEN, from: 0, to: 200_000, max: 1e6 });
  assert.equal(all.length, 24_000);
});

test("answers about another token, block or event are refused", async () => {
  const c = chain({ transfers: 20, holders: 5, head: 1_000 });
  const twist = (change: (l: Record<string, unknown>) => void): Io => ({ sleep: async () => {}, ask: async (m, p) => {
    const a = await c.io.ask(m, p);
    if (m === "eth_getLogs" && a.ok) change((a.value as Record<string, unknown>[])[3]);
    return a;
  } });
  const go = (io: Io) => readTransfers(io, { token: TOKEN, from: 0, to: 900, max: 1e6 });
  await assert.rejects(go(twist((l) => (l.address = addr(1)))), IncompleteRead);
  await assert.rejects(go(twist((l) => (l.blockNumber = "0xfffff"))), IncompleteRead);
  await assert.rejects(go(twist((l) => (l.removed = true))), IncompleteRead);
  await assert.rejects(go(twist((l) => (l.logIndex = "0x2", l.blockNumber = hex(c.logs[2].block)))), IncompleteRead);
  await assert.rejects(go(twist((l) => (l.topics as string[]).push(HASH(1)))), NotCountable);
});

const T = (block: number, index: number, from: Address, to: Address, value: bigint): Transfer => ({ block, index, from, to, value });
const rules = (over: Partial<SiftRules> = {}): SiftRules => ({ kind: "sift", token: TOKEN, block: 100, blockHash: HASH(100), min: 100n, holdFrom: null, contracts: { drop: true, at: 100, list: [] }, exclude: [], limit: 500, split: { mode: "equal", each: 5n }, ...over });

test("holding period: a dip inside it counts, before it or after the snapshot does not", () => {
  const [a, b, c, d, e] = [addr(1), addr(2), addr(3), addr(4), addr(5)];
  const ts = [
    T(1, 0, ZERO, a, 500n), T(1, 1, ZERO, b, 500n), T(1, 2, ZERO, c, 500n), T(2, 0, ZERO, e, 100n),
    T(10, 0, a, d, 450n), T(11, 0, d, a, 450n), // a dips before the period
    T(50, 0, b, d, 450n), T(51, 0, d, b, 450n), // b dips inside
    T(60, 0, ZERO, d, 900n), // d arrives inside
    T(100, 0, e, e, 100n), // to itself: no change
    T(101, 0, c, d, 500n), // c leaves after the snapshot
  ];
  const t = tally(ts, 100, 20);
  assert.deepEqual(candidates(t, { min: 100n, holdFrom: 20 }), [a, c, e]);
  const s = applyRules(t, rules({ holdFrom: 20 }));
  assert.equal(s.out.find((x) => x.account === b)?.why, "dipped");
  assert.equal(s.out.find((x) => x.account === d)?.why, "dipped");
  assert.equal(s.holders, 5);
  // A transfer in the start block itself belongs to the time before the period.
  assert.equal(tally([T(20, 0, ZERO, a, 100n)], 100, 20).at.get(a)?.lowest, 100n);
  assert.equal(tally([T(21, 0, ZERO, a, 100n)], 100, 20).at.get(a)?.lowest, 0n);
});

test("each holder gets one answer, in the fixed order of the rules", () => {
  const ts = [1, 2, 3, 4, 5, 6].map((n) => T(1, n, ZERO, addr(n), BigInt(n) * 100n));
  ts.push(T(1, 9, ZERO, "0x000000000000000000000000000000000000dead", 999n));
  const s = applyRules(tally(ts, 100, null), rules({ min: 200n, contracts: { drop: true, at: 1, list: [addr(3)] }, exclude: [{ a: addr(3), why: "team" }, { a: addr(4), why: "team" }], limit: 1 }));
  const why = Object.fromEntries(s.out.map((x) => [x.account, x.why]));
  assert.deepEqual(why, { "0x000000000000000000000000000000000000dead": "burn", [addr(1)]: "below", [addr(2)]: "over-limit", [addr(3)]: "contract", [addr(4)]: "left-out", [addr(5)]: "over-limit" });
  assert.deepEqual(s.in.map((x) => x.account), [addr(6)]);
  assert.equal(s.holders, s.in.length + s.out.length);
});

test("ties at the recipient limit go to the lower address", () => {
  const ts = [9, 3, 7, 5].map((n, i) => T(1, i, ZERO, addr(n), 100n));
  assert.deepEqual(applyRules(tally(ts, 100, null), rules({ limit: 2 })).in.map((x) => x.account), [addr(3), addr(5)]);
});

test("shares never add up to more than the total, and a share of zero is left out", () => {
  const ts = [T(1, 0, ZERO, addr(1), 10n ** 24n), T(1, 1, ZERO, addr(2), 100n), T(1, 2, ZERO, addr(3), 3n * 10n ** 23n)];
  const s = applyRules(tally(ts, 100, null), rules({ split: { mode: "share", total: 1_000_003n } }));
  assert.ok(totalOf(s.entries) <= 1_000_003n && totalOf(s.entries) > 1_000_000n);
  assert.equal(s.out.find((x) => x.account === addr(2))?.why, "too-small");
});

test("a token that moves balances without events is refused", () => {
  assert.throws(() => tally([T(1, 0, addr(1), addr(2), 5n)], 100, null), NotCountable);
});

test("rules have exactly one text form", () => {
  const r = rules({ holdFrom: 20, contracts: { drop: true, at: 120, list: [addr(1), addr(2)] }, exclude: [{ a: addr(3), why: "exchange" }], split: { mode: "share", total: 7n } });
  const text = writeRules(r);
  assert.deepEqual(readRules(text), r);
  assert.equal(writeRules(readRules(text)), text);
  assert.deepEqual(readRules(writeRules({ kind: "list" })), { kind: "list" });
  for (const bad of [` ${text}`, text.replace('"v":1', '"v":2'), text.replace("4663", "1"), text.replace('"min":"100"', '"min":"0100"'), text.replace('"limit":500', '"limit":501'), text.replace("exchange", "because"), text.replace("}", ',"x":1}'), "{", "null"])
    assert.throws(() => readRules(bad), RulesError, bad);
  assert.throws(() => writeRules({ ...r, exclude: [{ a: addr(9), why: "team" }, { a: addr(1), why: "team" }] }), RulesError);
  assert.throws(() => writeRules({ ...r, holdFrom: 100 }), RulesError);
});

test("list: packing, order, repeats, and every proof climbs to the root", () => {
  for (const n of [1, 2, 3, 7, 12, 500]) {
    const e = sortEntries(Array.from({ length: n }, (_, i): Entry => ({ kind: i % 4 === 3 ? KEY : WALLET, account: addr((i * 7919) % 100_003), amount: BigInt(i + 1) })));
    assert.deepEqual(unpackList(packList(e)), e);
    const tree = treeOf(e);
    for (let i = 0; i < n; i += Math.ceil(n / 9)) {
      const top = proofFrom(tree, i).reduce((h, p) => keccak256(h < p ? concatHex([h, p]) : concatHex([p, h])), leafOf(i, e[i]));
      assert.equal(top, rootOf(e));
    }
  }
  assert.throws(() => sortEntries([{ kind: 0, account: addr(1), amount: 1n }, { kind: 0, account: addr(1), amount: 2n }]), /twice/);
  assert.throws(() => sortEntries([{ kind: 0, account: addr(1), amount: 0n }]), /amount/);
});

test("contracts are written into the rules; a delegated wallet is still a wallet; later changes are reported", async () => {
  assert.equal(codeState("0x"), "none");
  assert.equal(codeState(`0xef0100${"11".repeat(20)}`), "delegated");
  assert.equal(codeState("0x6001"), "code");
  // The marker alone, or with more behind it, is not a delegation.
  assert.equal(codeState("0xef0100"), "code");
  assert.equal(codeState(`0xef0100${"11".repeat(21)}`), "code");
  const c = chain({ transfers: 500, holders: 20, head: 9_000 });
  c.state.code.set(addr(4), "0x6001");
  const r = await runSift(c.io, draft({ min: 1n }), { max: 1e6 });
  assert.deepEqual(r.rules.contracts.list, [addr(4)]);
  assert.equal(r.sifted.out.find((x) => x.account === addr(4))?.why, "contract");
  c.state.code.clear();
  c.state.code.set(addr(5), "0x6001");
  const again = await rebuild(c.io, r.rules, { max: 1e6 });
  assert.equal(again.root, r.root);
  assert.equal(r.code?.get(addr(4)), "code");
  assert.equal(again.code, null, "a rebuild has not looked at any code yet");
  const c1 = await recheckContracts(c.io, again);
  assert.deepEqual([c1.noCodeNow, c1.delegatedNow, c1.codeNow], [[addr(4)], [], [addr(5)]]);
  // Turned into a delegating wallet since: neither "no code" nor "a contract".
  c.state.code.set(addr(4), `0xef0100${"11".repeat(20)}`);
  const c2 = await recheckContracts(c.io, again);
  assert.deepEqual([c2.noCodeNow, c2.delegatedNow, c2.code?.get(addr(4))], [[], [addr(4)], "delegated"]);
  // The chain gives no answer: that is reported, and nothing is claimed.
  c.state.downAfter = c.state.calls;
  const c3 = await recheckContracts(c.io, again);
  assert.deepEqual([c3.code, c3.codeNow, c3.noCodeNow], [null, null, []]);
});

test("a wallet that the creator calls a contract is named as such, also when it holds too little to be looked at", async () => {
  const c = chain({ transfers: 500, holders: 20, head: 9_000 });
  const r = await runSift(c.io, draft({ min: 1n }), { max: 1e6 });
  const victim = r.sifted.in[0].account;
  const stranger = addr(900);
  const forged = { ...r.rules, contracts: { ...r.rules.contracts, list: [victim, stranger].sort() } };
  const again = await rebuild(c.io, readRules(writeRules(forged)) as SiftRules, { max: 1e6 });
  assert.equal(again.sifted.out.find((x) => x.account === victim)?.why, "contract");
  assert.deepEqual((await recheckContracts(c.io, again)).noCodeNow, [victim, stranger].sort());
});

test("too much history is refused from the refusals alone, before the events are read", async () => {
  const c = chain({ transfers: 260_000, holders: 20, head: 40_000_000 });
  c.state.many = true;
  await assert.rejects(readTransfers(c.io, { token: TOKEN, from: 0, to: 40_000_000, max: 100_000 }), TooMuchHistory);
  assert.ok(c.state.logCalls <= 20, String(c.state.logCalls));
  // Under the limit the same refusals do not stop it, and nothing is missing.
  assert.equal((await readTransfers(c.io, { token: TOKEN, from: 0, to: 40_000_000, max: 260_000 })).length, 260_000);
  // A refusal that names no number proves nothing and is only read again in halves.
  c.state.many = false;
  assert.equal((await readTransfers(c.io, { token: TOKEN, from: 0, to: 40_000_000, max: 260_000 })).length, 260_000);
});

test("a node that refuses everything ends the read quickly", async () => {
  let asked = 0;
  const io: Io = { sleep: async () => {}, ask: async () => (asked++, { ok: false, why: "refused" }) };
  const t0 = Date.now();
  await assert.rejects(readTransfers(io, { token: TOKEN, from: 0, to: 9_999_999, max: 1e5 }), IncompleteRead);
  await assert.rejects(readTransfers(io, { token: TOKEN, from: 0, to: 144_000_000, max: 1e5 }), IncompleteRead);
  assert.ok(asked <= 2 * 65 && Date.now() - t0 < 500, `${asked} requests, ${Date.now() - t0} ms`);
});
test("a node that starts to refuse in the middle does not fill the queue", async () => {
  // Answers ranges up to 64 blocks, then nothing any more.
  let asked = 0;
  const io: Io = { sleep: async () => {}, ask: async (_, p) => {
    const f = p[0] as { fromBlock: string; toBlock: string };
    return ++asked < 500 && Number(f.toBlock) - Number(f.fromBlock) < 64 ? { ok: true, value: [] } : { ok: false, why: "refused" };
  } };
  await assert.rejects(readTransfers(io, { token: TOKEN, from: 0, to: 144_000_000, max: 1e5 }), IncompleteRead);
  assert.ok(asked < 700, String(asked));
  // One that answers only tiny pieces for ever is ended by the limit on reads.
  asked = -1e9;
  await assert.rejects(readTransfers(io, { token: TOKEN, from: 0, to: 144_000_000, max: 1e5 }), /very small pieces/);
  assert.ok(asked + 1e9 <= MAX_LOG_READS + 2);
});
test("a node that refuses only wide ranges gives the same root", async () => {
  const base = { transfers: 3_000, holders: 60, head: 10_000_000 };
  const a = await runSift(chain(base).io, draft({ block: 9_000_000, holdFrom: 5_000_000 }), { max: 1e6 });
  const c = chain({ ...base, widest: 40_000 });
  const b = await runSift(c.io, draft({ block: 9_000_000, holdFrom: 5_000_000 }), { max: 1e6 });
  assert.ok(a.root);
  assert.equal(b.root, a.root);
  assert.equal(b.rulesText, a.rulesText);
  // 9.0 and 4.9 million blocks in pieces of 20,000 to 40,000, with some refusals on the way.
  assert.ok(c.state.logCalls < 1_100, String(c.state.logCalls));
});
test("the worker loop itself stops when the run is over", async () => {
  let asked = 0;
  const io: Io = { sleep: async () => {}, check: () => { if (asked >= 3) throw new IncompleteRead("closed"); }, ask: async () => (asked++, { ok: true, value: [] }) };
  await assert.rejects(readTransfers(io, { token: TOKEN, from: 0, to: 144_000_000, max: 1e5 }), /closed/);
  assert.ok(asked <= 4, String(asked));
});

test("a range said to be too full that then gives fewer events is an error", async () => {
  const c = chain({ transfers: 200, holders: 20, head: 9_000 });
  const io: Io = { sleep: async () => {}, ask: async (m, p) => (m === "eth_getLogs" && Number((p[0] as { toBlock: string }).toBlock) - Number((p[0] as { fromBlock: string }).fromBlock) > 6_000 ? { ok: false, why: "many" } : c.io.ask(m, p)) };
  await assert.rejects(readTransfers(io, { token: TOKEN, from: 0, to: 8_900, max: 1e6 }), IncompleteRead);
});

test("listed tokens known to be too busy are refused without a single request", async () => {
  assert.ok(TOO_BUSY.size > 0);
  const [token] = TOO_BUSY;
  const none: Io = { ask: async () => assert.fail("asked the chain") };
  await assert.rejects(runSift(none, draft({ token: token as Address }), { max: TOO_BUSY_OVER }), TooMuchHistory);
  await assert.rejects(rebuild(none, rules({ token: token as Address }), { max: 20_000 }), TooMuchHistory);
  assert.equal(knownTooBusy(token.toUpperCase().replace("0X", "0x"), 100_000), true);
  assert.equal(knownTooBusy(token, 2_000_000), false, "the command line may still try");
  assert.equal(knownTooBusy(TOKEN, 100_000), false);
});

/** One holder sells everything inside the holding period and buys the same amount back. */
function sale(times: number) {
  const c = chain({ transfers: 0, holders: 1, head: 1_040 });
  const [a, b] = [addr(1), addr(2)];
  c.logs.push({ block: 10, index: 0, from: ZERO, to: a, value: 1_000n }, { block: 11, index: 1, from: ZERO, to: b, value: 1_000n }, { block: 500, index: 2, from: a, to: b, value: 1_000n }, { block: 600, index: 3, from: b, to: a, value: 1_000n });
  c.bal.set(a, 1_000n).set(b, 1_000n);
  c.state.supply = 2_000n;
  c.state.dropPair = { pair: c.logs.slice(2, 4), times };
  return c;
}
test("a sale and buy-back that one read leaves out is caught by the second read", async () => {
  const d = draft({ min: 100n, holdFrom: 100 });
  const honest = await runSift(sale(0).io, d, { max: 1e6 });
  assert.equal(honest.sifted.out.find((x) => x.account === addr(1))?.why, "dipped");
  await assert.rejects(runSift(sale(1).io, d, { max: 1e6 }), /Two reads of the same blocks/);
  await assert.rejects(rebuild(sale(1).io, honest.rules, { max: 1e6 }), /Two reads of the same blocks/);
  // Around the snapshot too, where it would change the balance itself.
  await assert.rejects(runSift(sale(1).io, draft({ min: 100n, block: 550 }), { max: 1e6 }), /Two reads of the same blocks/);
  // The known limit, written on /rules: the same pair left out both times is not noticed.
  const blind = await runSift(sale(2).io, d, { max: 1e6 });
  assert.ok(blind.sifted.in.some((x) => x.account === addr(1)));
});
test("a sift without a holding period at the newest block reads nothing twice", async () => {
  const c = sale(0);
  await runSift(c.io, draft({ min: 100n }), { max: 1e6 });
  assert.equal(c.state.logCalls, 1);
});

test("http: a limit error is a refusal, 429 is busy, a dead endpoint falls through to the next", async () => {
  const reply = (x: unknown, status = 200) => async () => ({ status, text: JSON.stringify(x) });
  const one = (send: () => Promise<{ status: number; text: string }>) => makeIo([send]).ask("eth_getLogs", []);
  assert.deepEqual(await one(reply({ error: { code: -32000, message: "query spans 20000000 blocks, only 10000000 are allowed" } })), { ok: false, why: "refused" });
  const many = await makeIo([reply({ error: { code: -32000, message: "logs matched by query exceeds limit of 10000" } })]).ask("eth_getLogs", []);
  assert.deepEqual(many, { ok: false, why: "many" });
  assert.deepEqual(await one(reply({ error: { code: 429, message: "Too Many Requests" } })), { ok: false, why: "busy" });
  assert.deepEqual(await one(reply({}, 429)), { ok: false, why: "busy" });
  assert.deepEqual(await one(async () => ({ status: 200, text: "<html>" })), { ok: false, why: "down" });
  assert.deepEqual(await one(async () => ({ status: 200, text: '{"jsonrpc":"2.0","result":[{' })), { ok: false, why: "down" });
  let first = 0;
  const io = makeIo([async () => { first++; throw new Error("dns"); }, reply({ result: "0x1" })]);
  assert.deepEqual(await io.ask("eth_blockNumber", []), { ok: true, value: "0x1" });
  assert.deepEqual(await io.ask("eth_blockNumber", []), { ok: true, value: "0x1" });
  assert.equal(first, 1);
  assert.deepEqual(io.served, [0, 2]);
  const batches: number[] = [];
  const codes = makeIo([async (body) => { const b = JSON.parse(body) as { id: number }[]; batches.push(b.length); return { status: 200, text: JSON.stringify(b.map((x) => ({ id: x.id, result: "0x" })).reverse()) }; }]);
  assert.ok((await Promise.all(Array.from({ length: 60 }, () => codes.ask("eth_getCode", [])))).every((a) => a.ok));
  assert.deepEqual(batches, [25, 25, 10]);
});
