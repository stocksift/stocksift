#!/usr/bin/env node
// Copies creation code from the forge build (contracts/out) into src/lib/contracts/ for the local deploy tool and verify-deployment.
//   node scripts/contracts-artifacts.mjs            write
//   node scripts/contracts-artifacts.mjs --check    write nothing; exit 1 if the committed files differ from the build
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const j = JSON.parse(readFileSync(join(root, "contracts", "out", "StockSiftDrops.sol", "StockSiftDrops.json"), "utf8"));
const v = JSON.parse(readFileSync(join(root, "contracts", "out", "SiftVault.sol", "SiftVault.json"), "utf8"));
const sha = (hex) => createHash("sha256").update(Buffer.from(hex.slice(2), "hex")).digest("hex");
const creation = { StockSiftDrops: j.bytecode.object };
const sums = { StockSiftDrops: sha(j.bytecode.object), SiftVault: sha(v.bytecode.object) };
const dir = join(root, "src", "lib", "contracts");
const files = { "creation.json": JSON.stringify(creation) + "\n", "sums.json": JSON.stringify(sums, null, 2) + "\n" };
if (process.argv.includes("--check")) {
  let stale = 0;
  for (const [f, body] of Object.entries(files)) if (readFileSync(join(dir, f), "utf8") !== body) { stale++; console.log(`FAIL src/lib/contracts/${f} differs from contracts/out`); }
  if (stale) process.exit(1);
  console.log("PASS src/lib/contracts matches the forge build");
} else {
  mkdirSync(dir, { recursive: true });
  for (const [f, body] of Object.entries(files)) writeFileSync(join(dir, f), body);
}
console.log("StockSiftDrops creation", j.bytecode.object.length / 2 - 1, "runtime", j.deployedBytecode.object.length / 2 - 1, sums.StockSiftDrops);
