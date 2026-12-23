#!/usr/bin/env -S npx tsx
// The sift of the website on the command line, with a much higher history limit.
//
//   npm run sift -- --token 0x… --min 1000 --each 0.002 --give-decimals 18            newest block, equal amounts
//   npm run sift -- --token 0x… --min 1000 --share 0.75 --block 144000000 --hold-from 143000000 --keep-contracts --out list.json
//   npm run sift -- --rules rules.json                                                 repeat a published sift
//
// Same rules, same block, same root as the site: both run src/lib/sift. --rpc sets another endpoint (it must answer eth_getLogs).
import fs from "node:fs";
import { parseUnits } from "viem";
import { httpSend, makeIo } from "../src/lib/sift/io";
import { MAX_TRANSFERS } from "../src/lib/sift/limits";
import { must, type Io } from "../src/lib/sift/read";
import { readRules, type Address, type Reason } from "../src/lib/sift/rules";
import { rebuild, runSift } from "../src/lib/sift/run";
import { proofFrom, treeOf } from "../src/lib/sift/list";
import { rpcRaw } from "./rhrpc.mjs";

const args = process.argv.slice(2);
const flag = (n: string) => args.includes(`--${n}`);
const opt = (n: string) => (flag(n) ? args[args.indexOf(`--${n}`) + 1] : undefined);
const io: Io = makeIo([opt("rpc") ? httpSend(opt("rpc")!) : async (body) => ({ status: 200, text: await rpcRaw(body) })], 0);
const t0 = Date.now();
const run = {
  max: Number(opt("max") ?? MAX_TRANSFERS.cli),
  span: opt("span") ? Number(opt("span")) : undefined,
  onProgress: (p: { step: string; done: number; of: number; transfers: number }) => process.stderr.write(`\r${p.step} ${((100 * p.done) / p.of).toFixed(1)}%  ${p.transfers} transfers   `),
};
const file = opt("rules");
const decimals = async (t: string) => Number(BigInt((await must(io, "eth_call", [{ to: t, data: "0x313ce567" }, "latest"])) as string));
let r;
if (file) {
  const rules = readRules(fs.readFileSync(file, "utf8").trim());
  if (rules.kind !== "sift") throw new Error("That list was written by hand; there are no rules to repeat.");
  r = await rebuild(io, rules, run);
} else {
  const token = (opt("token") ?? "").toLowerCase() as Address;
  if (!/^0x[0-9a-f]{40}$/.test(token)) throw new Error("--token 0x… is needed");
  const give = Number(opt("give-decimals") ?? 18);
  r = await runSift(
    io,
    {
      token,
      block: opt("block") ? Number(opt("block")) : null,
      min: parseUnits(opt("min") ?? "1", await decimals(token)),
      holdFrom: opt("hold-from") ? Number(opt("hold-from")) : null,
      dropContracts: !flag("keep-contracts"),
      exclude: (opt("exclude") ?? "").split(",").filter(Boolean).map((x) => ({ a: x.split(":")[0].toLowerCase() as Address, why: (x.split(":")[1] ?? "other") as Reason })),
      limit: Number(opt("limit") ?? 500),
      split: opt("share") ? { mode: "share", total: parseUnits(opt("share")!, give) } : { mode: "equal", each: parseUnits(opt("each") ?? "0.001", give) },
    },
    run,
  );
}
process.stderr.write("\n");
const out: Record<string, number> = {};
for (const x of r.sifted.out) out[x.why] = (out[x.why] ?? 0) + 1;
console.log(JSON.stringify({ block: r.rules.block, transfers: r.tally.transfers, holders: r.sifted.holders, recipients: r.sifted.entries.length, leftOut: out, total: r.total.toString(), root: r.root, seconds: (Date.now() - t0) / 1000 }, null, 2));
if (opt("out")) {
  const tree = treeOf(r.sifted.entries);
  fs.writeFileSync(opt("out")!, JSON.stringify({ rules: JSON.parse(r.rulesText), root: r.root, total: r.total.toString(), entries: r.sifted.entries.map((e, index) => ({ index, kind: e.kind, account: e.account, amount: e.amount.toString(), proof: proofFrom(tree, index) })) }, null, 2));
  fs.writeFileSync(`${opt("out")}.rules.json`, r.rulesText);
}
