import "server-only";
import { decodeFunctionResult, encodeFunctionData } from "viem";
import { CONTRACT } from "@/config/contracts";
import { DROPS_ABI } from "@/lib/abi";
import { ethCall } from "@/lib/feeds/rpc";

export async function dropCount(): Promise<number> {
  const data = (await ethCall(CONTRACT.drops, encodeFunctionData({ abi: DROPS_ABI, functionName: "dropCount" }))) as `0x${string}`;
  return Number(decodeFunctionResult({ abi: DROPS_ABI, functionName: "dropCount", data }));
}
