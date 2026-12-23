/*
 * Checks a StockSiftDrops deployment against this repository, using only the chain:
 *   npm run verify-deployment                       the address in src/config/contracts.ts
 *   npm run verify-deployment -- --address 0x…      another one
 * The creation code of the repository (its sha256 is printed) runs with the token list of the repository as an eth_call, and the
 * result has to equal the code at the address, byte for byte. Nothing is sent. Exit code 0 only when every check passes.
 * RPC: VERIFY_RPC_URL if set, otherwise the public Robinhood Chain RPC, its host resolved over DNS-over-HTTPS.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { decodeFunctionResult, encodeAbiParameters, encodeFunctionData, keccak256 } from "viem";
import { CONSTRUCTOR_TOKENS, DEPLOYED } from "../src/config/contracts";
import { DROPS_ABI } from "../src/lib/abi";
import { rpc as publicRpc } from "./rhrpc.mjs";

const read = (f: string) => JSON.parse(readFileSync(new URL(`../src/lib/contracts/${f}`, import.meta.url), "utf8")) as Record<string, `0x${string}`>;
const url = process.env.VERIFY_RPC_URL;
const rpc = url
  ? async (method: string, params: unknown[] = []) => {
      const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }).then((x) => x.json());
      if (r.error) throw new Error("the RPC refused the request");
      return r.result as string;
    }
  : (publicRpc as (method: string, params?: unknown[]) => Promise<string>);

const at = process.argv.indexOf("--address");
const address = at > 0 ? process.argv[at + 1] : DEPLOYED.drops;
if (!/^0x[0-9a-fA-F]{40}$/.test(address ?? "")) {
  console.error("Not deployed yet: src/config/contracts.ts has no address. Pass --address 0x… to check another deployment.");
  process.exit(2);
}
let fails = 0;
const check = (name: string, ok: boolean, detail = "") => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? `  (${detail})` : ""}`);
};
const get = async (fn: "tokenCount" | "tokenListHash" | "dropCount") => decodeFunctionResult({ abi: DROPS_ABI, functionName: fn, data: (await rpc("eth_call", [{ to: address, data: encodeFunctionData({ abi: DROPS_ABI, functionName: fn }) }, "latest"])) as `0x${string}` });

const creation = read("creation.json").StockSiftDrops;
const sha = createHash("sha256").update(Buffer.from(creation.slice(2), "hex")).digest("hex");
const args = encodeAbiParameters([{ type: "address[]" }], [CONSTRUCTOR_TOKENS]);
check("creation code has the recorded sha256", sha === (read("sums.json").StockSiftDrops as string), sha);
check("chain id is 4663", Number(await rpc("eth_chainId")) === 4663);
const have = await rpc("eth_getCode", [address, "latest"]);
const want = await rpc("eth_call", [{ data: creation + args.slice(2), gas: "0x1c9c380" }, "latest"]);
check(`the code at ${address} is what this repository builds`, have !== "0x" && have.toLowerCase() === want.toLowerCase(), `${have.length / 2 - 1} bytes`);
if (have !== "0x") {
  check("it accepts exactly the tokens listed here", (await get("tokenListHash")) === keccak256(args) && Number(await get("tokenCount")) === CONSTRUCTOR_TOKENS.length, `${CONSTRUCTOR_TOKENS.length} tokens`);
  console.log(`     distributions so far: ${await get("dropCount")}`);
}
console.log(fails ? `${fails} check(s) FAILED` : "Every check passed");
process.exit(fails ? 1 : 0);
