/*
 * Runs the fork tests against real stock tokens: npm run test:fork
 * The RPC is FORK_URL, or the local relay of scripts/rpc-relay.mjs on port 7469 (start it first). Nothing is sent to the network.
 */
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { CONSTRUCTOR_TOKENS } from "../src/config/contracts";

const r = spawnSync("forge", ["test", "--match-contract", "Fork", "--evm-version", "cancun", "-vv", ...process.argv.slice(2)], {
  cwd: fileURLToPath(new URL("../contracts", import.meta.url)), stdio: "inherit",
  env: { ...process.env, FORK_URL: process.env.FORK_URL ?? "http://127.0.0.1:7469", LISTED: CONSTRUCTOR_TOKENS.join(",") },
});
if (r.error) console.error("forge could not be started. Install Foundry and put it on the PATH.");
process.exit(r.status ?? 1);
