import { NextResponse } from "next/server";
import { RpcError, rpc, rpcBatch } from "@/lib/feeds/rpc";
import { readCapped } from "@/lib/guard";
import { LOG_LIMIT } from "@/lib/sift/limits";
import { clientIp } from "@/lib/netkey";
import { chargeRpc } from "@/lib/server/charge";
import { MAX_BODY, runRelay, type Call } from "@/lib/relay";
import { getStore } from "@/lib/server/store";
import { publicError } from "@/lib/server/public-error";

export const dynamic = "force-dynamic";

/*
 * JSON-RPC relay for the browser. Some networks intercept the chain's public RPC host, so the site reads through its own server
 * first. A cost budget per network (IPv6 per /64) and a site-wide ceiling keep the RPC quota within its limits. Rules live in
 * src/lib/relay.ts; error text follows src/lib/feeds/rpc-errors.ts (fixed strings only, revert data as validated hex).
 */
export async function POST(request: Request) {
  const store = getStore();
  const ip = clientIp(request);
  const out = await runRelay(
    async () => {
      if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY) return { status: 413, error: "Request too large." };
      const text = await readCapped(request, MAX_BODY).catch(() => "");
      if (text === null) return { status: 413, error: "Request too large." };
      try {
        const body = JSON.parse(text) as Call | Call[] | null;
        if (body && typeof body === "object" && (Array.isArray(body) || !("status" in body))) return body;
      } catch {
        // answered below
      }
      return { status: 400, error: "Invalid JSON." };
    },
    {
      charge: (units) => chargeRpc(store, ip, units),
      one: async (method, params) => {
        try {
          // Ten thousand Transfer events are about 6.5 MB of JSON.
          return { result: await rpc<unknown>(method, params, method === "eth_getLogs" ? 9_000_000 : undefined) };
        } catch (error) {
          // RpcError messages are fixed strings (rpc-errors.ts); a revert carries only validated hex data.
          if (error instanceof RpcError && error.revert) return { error: { code: 3, message: "execution reverted", ...(error.data ? { data: error.data } : {}) } };
          if (error instanceof RpcError && error.message === LOG_LIMIT) return { error: { code: -32000, message: LOG_LIMIT } };
          publicError("relay", error);
          if (error instanceof RpcError) return { error: { code: -32000, message: "RPC refused the request" } };
          return { down: true };
        }
      },
      many: (calls) => rpcBatch<unknown>(calls),
    },
  );
  return NextResponse.json(out.body, { status: out.status, headers: { "cache-control": "no-store" } });
}
