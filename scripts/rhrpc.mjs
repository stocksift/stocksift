// Minimal JSON-RPC client for the official Robinhood Chain RPC that resolves the host through DNS-over-HTTPS
// (this machine's ISP answers the RPC hostname with a hijacked address).
import https from "node:https";
import { gunzipSync } from "node:zlib";

const HOST = "rpc.mainnet.chain.robinhood.com";
let ips = null;
async function resolve() {
  if (ips) return ips;
  const r = await fetch(`https://cloudflare-dns.com/dns-query?name=${HOST}&type=A`, { headers: { accept: "application/dns-json" } });
  const j = await r.json();
  ips = (j.Answer ?? []).filter((a) => a.type === 1).map((a) => a.data);
  if (!ips.length) throw new Error("DoH returned no A record");
  return ips;
}
let id = 0;
export async function rpc(method, params = []) {
  const body = JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params });
  let j = JSON.parse(await rpcRaw(body));
  // The public RPC counts requests per network; "too many" only means later.
  for (let k = 0; j.error?.code === 429 && k < 12; k++) {
    await new Promise((r) => setTimeout(r, 700 * (k + 1)));
    j = JSON.parse(await rpcRaw(body));
  }
  if (j.error) throw new Error(`${method}: ${JSON.stringify(j.error)}`);
  return j.result;
}

/** POSTs a raw JSON-RPC body (single or batch) and returns the raw response text, with retries on network errors. */
export async function rpcRaw(body) {
  const [ip] = await resolve();
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const out = await new Promise((res, rej) => {
        const req = https.request(
          { host: ip, servername: HOST, path: "/", method: "POST", headers: { host: HOST, "content-type": "application/json", "accept-encoding": "gzip", "content-length": Buffer.byteLength(body) }, timeout: 30000 },
          (r) => {
            const parts = [];
            r.on("data", (c) => parts.push(c));
            r.on("error", rej);
            r.on("end", () => {
              try {
                const all = Buffer.concat(parts);
                res((r.headers["content-encoding"] === "gzip" ? gunzipSync(all) : all).toString("utf8"));
              } catch (e) {
                rej(e);
              }
            });
          },
        );
        req.on("error", rej);
        req.on("timeout", () => req.destroy(new Error("timeout")));
        req.end(body);
      });
      return out;
    } catch (e) {
      if (attempt === 3) throw e;
      await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
    }
  }
}
export const call = (to, data, block = "latest") => rpc("eth_call", [{ to, data }, block]);
