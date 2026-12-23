#!/usr/bin/env node
// Writes src/config/tokens.generated.ts: the tokens StockSiftDrops accepts. Source = the stock factory's own deploy events, then
// every token is checked on chain: factory.tokenAddress(uid) names it, its runtime code hash is the official proxy's, its beacon
// slot is the official beacon, and its supply is above zero. USDG is added first. Ticker symbols are never used to decide.
//   node scripts/stocks.mjs            check and write
// Run it again RIGHT BEFORE THE DEPLOYMENT (new tokens appear, and tokens without supply may have got one), then: npx tsx
// scripts/busy.mts --new, npm run explorer-kit, npm run test:fork. After the deployment the list is fixed for good: never again.
import fs from "node:fs";
import { decodeAbiParameters, keccak256 } from "viem";
import { rpc, rpcRaw } from "./rhrpc.mjs";

const FACTORY = "0x4783c67b63de2b358ac5951a7d41f47a38f3c046";
const TOPIC = "0xd9b0c6a1c0de228715ad0fa09f3259686ee84f8cc675e03ef7e47a9cdafa76d6";
const BEACON = "0xe10b6f6b275de231345c20d14ab812db62151b00";
const CODEHASH = "0x6c1fdd40002dcb440c7fff6a84171404d279ccb057803b65826f7546acd65630";
const BEACON_SLOT = "0xa3f0ad74e5423aebfd80d3ef4346578335a9a72aeaee59ff6cb3582b35133d50";
const USDG = "0x5fc5360d0400a0fd4f2af552add042d716f1d168";
// Left out by choice although they pass every check. Named by address, never by ticker. One line per token: delete the line to take
// it in again (possible only until the deployment).
const EXCLUDED = new Map([
  ["0x1d11f0496982706c5e14a514d4e79f2e6bde4516", "DJT: avoids any impression of a political link"],
  ["0xbbb6c29bcc3a1028a2b54310df73f4f7a3bcb373", "PEACH_DEFI_1: the name reads like a test token of the issuer, not a stock or a fund"],
]);
/** Text from the chain enters a file only when it matches these, and only through JSON.stringify. */
const SYMBOL = /^[A-Z0-9][A-Z0-9._-]{0,19}$/;
const NAME = /^[\p{L}\p{N}][\p{L}\p{N} .,&'\u2019()+/\u2022-]{0,119}$/u;
const hex = (n) => "0x" + n.toString(16);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function batch(calls) {
  const out = [];
  for (let i = 0; i < calls.length; i += 20) {
    const part = calls.slice(i, i + 20);
    for (let a = 0; ; a++) {
      const j = JSON.parse(await rpcRaw(JSON.stringify(part.map(([method, params], id) => ({ jsonrpc: "2.0", id, method, params })))));
      if (Array.isArray(j)) {
        const bad = j.find((x) => x.error);
        if (bad) throw new Error(JSON.stringify(bad.error));
        out.push(...j.sort((x, y) => x.id - y.id).map((x) => x.result));
        break;
      }
      if (a > 25) throw new Error(JSON.stringify(j));
      await sleep(2000 + a * 300);
    }
    await sleep(900);
  }
  return out;
}

const head = parseInt(await rpc("eth_blockNumber"), 16) - 60;
const events = [];
for (let f = 0; f <= head; f += 1e7) {
  events.push(...(await rpc("eth_getLogs", [{ address: FACTORY, topics: [TOPIC], fromBlock: hex(f), toBlock: hex(Math.min(head, f + 1e7 - 1)) }])));
  await sleep(350);
}
const found = events.map((l) => {
  const [token, name, symbol] = decodeAbiParameters([{ type: "address" }, { type: "string" }, { type: "string" }], l.data);
  return { uid: l.topics[1], token: token.toLowerCase(), name, symbol, block: parseInt(l.blockNumber, 16) };
});
const code = await batch(found.map((t) => ["eth_getCode", [t.token, "latest"]]));
const slot = await batch(found.map((t) => ["eth_getStorageAt", [t.token, BEACON_SLOT, "latest"]]));
const supply = await batch(found.map((t) => ["eth_call", [{ to: t.token, data: "0x18160ddd" }, "latest"]]));
// tokenAddress(bytes32)
// These are shown by ticker, without a company name or logo.
const TICKER_ONLY = new Set(["SPCX", "DJT"]);
const named = await batch(found.map((t) => ["eth_call", [{ to: FACTORY, data: keccak256(new TextEncoder().encode("tokenAddress(bytes32)")).slice(0, 10) + t.uid.slice(2) }, "latest"]]));
const kept = [];
for (const a of EXCLUDED.keys()) if (!found.some((t) => t.token === a)) throw new Error(`EXCLUDED names ${a}, which the factory did not make`);
const dropped = [];
found.forEach((t, i) => {
  const why = [];
  if (keccak256(code[i]) !== CODEHASH) why.push("code hash");
  if (("0x" + slot[i].slice(-40)).toLowerCase() !== BEACON) why.push("beacon slot");
  if (BigInt(supply[i]) === 0n) why.push("no supply");
  if (("0x" + named[i].slice(-40)).toLowerCase() !== t.token) why.push("factory names another address");
  if (EXCLUDED.has(t.token)) why.push(`left out by choice (${EXCLUDED.get(t.token)})`);
  if (!why.length && !(SYMBOL.test(t.symbol) && NAME.test(t.name))) throw new Error(`Unexpected text in the symbol or name of ${t.token}: ${JSON.stringify([t.symbol, t.name])}. Look at it, then widen the pattern or add it to EXCLUDED.`);
  if (why.length) dropped.push(`${JSON.stringify(t.symbol)} ${t.token}: ${why.join(", ")}`);
  else kept.push(t);
});
const feeds = await (await fetch("https://reference-data-directory.vercel.app/feeds-robinhood-mainnet.json")).json();
const feedOf = (symbol) => {
  const f = feeds.find((x) => x.name === `Robinhood ${symbol} / USD` || x.name === `${symbol} / USD`);
  return f ? (f.proxyAddress ?? "").toLowerCase() : "";
};
const [usdgCode, usdgDecimals] = await batch([["eth_getCode", [USDG, "latest"]], ["eth_call", [{ to: USDG, data: "0x313ce567" }, "latest"]]]);
if (usdgCode === "0x" || BigInt(usdgDecimals) !== 6n) throw new Error("USDG is not what it was");
const rows = [
  { token: USDG, symbol: "USDG", name: "Global Dollar", decimals: 6, feed: "" },
  ...kept.map((t) => ({ token: t.token, symbol: t.symbol, name: TICKER_ONLY.has(t.symbol) ? t.symbol : t.name, decimals: 18, feed: feedOf(t.symbol) })),
];
fs.writeFileSync(
  new URL("../src/config/tokens.generated.ts", import.meta.url),
  `// Generated by scripts/stocks.mjs on ${new Date().toISOString().slice(0, 10)} from the stock factory's deploy events up to block ${head}.
// Each token passed the factory, code hash, beacon slot and supply checks on chain.${EXCLUDED.size ? ` Left out by choice: ${[...EXCLUDED.values()].join("; ")}.` : ""}
// The order is the constructor order of
// StockSiftDrops, so do not edit or sort by hand.
export type ListedToken = { token: \`0x\${string}\`; symbol: string; name: string; decimals: number; feed: string };
export const TOKENS_READ_TO = ${head};
export const LISTED_TOKENS: ListedToken[] = [
${rows.map((r) => "  " + JSON.stringify(r) + ",").join("\n")}
];
`,
);
console.log(`events ${found.length}, kept ${kept.length} + USDG, with feed ${rows.filter((r) => r.feed).length}`);
console.log("left out:\n" + dropped.join("\n"));
console.log("feed samples", rows.filter((r) => ["SPCX", "NVDA", "SGOV"].includes(r.symbol)));
