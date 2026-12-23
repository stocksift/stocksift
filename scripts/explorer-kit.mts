/*
 * Writes what a block explorer needs to verify StockSiftDrops: the standard JSON input, the encoded constructor argument, VERIFY.txt.
 *   npx tsx scripts/explorer-kit.mts --out <dir> [--address 0x…] [--solc <path>]
 * With --solc the JSON is compiled and has to give exactly the creation code in src/lib/contracts/creation.json.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { encodeAbiParameters } from "viem";
import { CONSTRUCTOR_TOKENS, DEPLOYED } from "../src/config/contracts";

const opt = (k: string) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : undefined; };
const out = opt("out");
if (!out) throw new Error("--out <dir> is needed");
const root = fileURLToPath(new URL("../contracts/", import.meta.url));
const NAME = "StockSiftDrops";
const FILE = `src/${NAME}.sol`;
const sources: Record<string, { content: string }> = {};
(function collect(file: string) {
  if (sources[file]) return;
  sources[file] = { content: readFileSync(join(root, file), "utf8") };
  for (const m of sources[file].content.matchAll(/^import .*?"(\.[^"]+)";/gm)) collect(normalize(join(dirname(file), m[1])));
})(FILE);
const input = { language: "Solidity", sources, settings: { remappings: ["forge-std/=lib/forge-std/src/"], optimizer: { enabled: true, runs: 800 }, viaIR: true, evmVersion: "cancun", metadata: { bytecodeHash: "none", appendCBOR: false, useLiteralContent: false }, outputSelection: { "*": { "*": ["abi", "evm.bytecode.object", "evm.deployedBytecode.object"] } } } };
mkdirSync(out, { recursive: true });
writeFileSync(join(out, `${NAME}.json`), JSON.stringify(input, null, 1));
const args = encodeAbiParameters([{ type: "address[]" }], [CONSTRUCTOR_TOKENS]).slice(2);
writeFileSync(join(out, `${NAME}.args.txt`), args);
writeFileSync(join(out, "VERIFY.txt"), [
  "STOCKSIFT verification kit (Robinhood Chain 4663) for Blockscout", "Compiler: v0.8.28+commit.7893614a",
  "Optimizer: enabled, 800 runs, via IR; EVM version cancun; metadata bytecodeHash none, no CBOR", "", NAME,
  `  Address:              ${opt("address") || DEPLOYED.drops || "(fill in after the deploy)"}`, `  Contract (file:name): ${FILE}:${NAME}`, `  Standard JSON input:  ${NAME}.json`,
  "  License:              MIT", `  Constructor args:     ${NAME}.args.txt (${args.length / 2} bytes, ABI-encoded, no 0x)`, "",
].join("\n"));
const solc = opt("solc");
if (solc) {
  const res = JSON.parse(execFileSync(solc, ["--standard-json"], { input: JSON.stringify(input), maxBuffer: 64 << 20 }).toString());
  const want = JSON.parse(readFileSync(new URL("../src/lib/contracts/creation.json", import.meta.url), "utf8"))[NAME];
  const same = `0x${res.contracts?.[FILE]?.[NAME]?.evm.bytecode.object}` === want;
  console.log(`${same ? "PASS" : "FAIL"} ${NAME}.json compiles to this repository's creation code`);
  if (!same) process.exitCode = 1;
}
console.log(`kit written to ${out}`);
