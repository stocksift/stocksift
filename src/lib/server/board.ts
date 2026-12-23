import "server-only";
import { decodeFunctionResult, encodeFunctionData, type Abi } from "viem";
import { LISTED_TOKENS } from "@/config/tokens.generated";
import { ERC20_ABI, FEED_ABI, MULTICALL_ABI } from "@/lib/abi";
import { rpc } from "@/lib/feeds/rpc";
import { MAX_GAS } from "@/lib/relay";
import { cacheGet, cacheSet } from "@/lib/server/cache";
import { MULTICALL3 } from "@/lib/sift/run";

/* Supply, price and share multiplier of every listed token, read in one go. A value that can not be read is null, never a guess. */
export type BoardRow = { symbol: string; supply: string | null; price: string | null; priceAt: number | null; multiplier: string | null };
export type Board = { readAt: number; rows: BoardRow[] };

async function readBoard(): Promise<Board> {
  const calls: { target: `0x${string}`; allowFailure: boolean; callData: `0x${string}` }[] = [];
  const put = (target: string, abi: unknown, functionName: string) => calls.push({ target: target as `0x${string}`, allowFailure: true, callData: encodeFunctionData({ abi: abi as Abi, functionName }) });
  for (const t of LISTED_TOKENS) {
    put(t.token, ERC20_ABI, "totalSupply");
    put(t.token, ERC20_ABI, "uiMultiplier");
    if (t.feed) put(t.feed, FEED_ABI, "latestRoundData");
  }
  const raw = await rpc<`0x${string}`>("eth_call", [{ to: MULTICALL3, gas: `0x${MAX_GAS.toString(16)}`, data: encodeFunctionData({ abi: MULTICALL_ABI, functionName: "aggregate3", args: [calls] }) }, "latest"]);
  const back = decodeFunctionResult({ abi: MULTICALL_ABI, functionName: "aggregate3", data: raw });
  let i = 0;
  const next = <T,>(abi: unknown, functionName: string): T | null => {
    const r = back[i++];
    if (!r?.success || r.returnData.length < 66) return null;
    try {
      return decodeFunctionResult({ abi: abi as Abi, functionName, data: r.returnData }) as T;
    } catch {
      return null;
    }
  };
  const rows = LISTED_TOKENS.map((t) => {
    const supply = next<bigint>(ERC20_ABI, "totalSupply");
    const multiplier = next<bigint>(ERC20_ABI, "uiMultiplier");
    const round = t.feed ? next<[bigint, bigint, bigint, bigint, bigint]>(FEED_ABI, "latestRoundData") : null;
    const priced = round && round[1] > 0n;
    return { symbol: t.symbol, supply: supply?.toString() ?? null, price: priced ? round[1].toString() : null, priceAt: priced ? Number(round[3]) : null, multiplier: multiplier?.toString() ?? null };
  });
  if (!rows.some((r) => r.supply)) throw new Error("RPC gave no supplies");
  return { readAt: Math.floor(Date.now() / 1000), rows };
}

let running: Promise<Board> | null = null;
export async function getBoard(): Promise<Board> {
  const hit = await cacheGet("board:v1");
  if (hit) return JSON.parse(hit) as Board;
  running ??= readBoard()
    .then(async (b) => {
      await cacheSet("board:v1", JSON.stringify(b), 60);
      return b;
    })
    .finally(() => {
      running = null;
    });
  return running;
}
