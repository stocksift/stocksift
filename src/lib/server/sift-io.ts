import { costOf, withGas } from "@/lib/relay";
import { makeIo } from "@/lib/sift/io";
import { IncompleteRead, type Io } from "@/lib/sift/read";

/*
 * Chain access of one server-side sift. Every request is paid from the caller's budget first. When the time or the budget is used
 * up, or the caller has gone, the next read throws: the run ends as an error and never as a shorter list.
 */
type Call = { method: string; params: unknown[] };
export type SiftIoDeps = {
  charge: (units: number) => Promise<string | null>;
  /** Answers a JSON-RPC body: status and text, like an HTTP endpoint. */
  send: (calls: Call[], single: boolean) => Promise<{ status: number; text: string }>;
  maxMs: number;
  now?: () => number;
  signal?: AbortSignal;
};
export const OUT_OF_TIME = "The read took longer than this route allows, so there is no result. The page and the command-line tool read more.";

export function siftIo(d: SiftIoDeps): Io {
  const now = d.now ?? Date.now;
  const until = now() + d.maxMs;
  let stop: string | null = null;
  const check = () => {
    if (!stop && d.signal?.aborted) stop = "The request was closed.";
    if (!stop && now() > until) stop = OUT_OF_TIME;
    if (stop) throw new IncompleteRead(stop);
  };
  const io = makeIo([
    async (body) => {
      const j = JSON.parse(body) as Call | Call[];
      const calls = Array.isArray(j) ? j : [j];
      const refused = await d.charge(calls.reduce((s, c) => s + costOf(c), 0));
      if (refused) {
        stop = `${refused} There is no result.`;
        return { status: 400, text: "{}" };
      }
      // The caller chose the token, so its code runs under the same gas cap as a relayed call.
      return d.send(calls.map(withGas), !Array.isArray(j));
    },
  ]);
  return {
    check,
    ask: async (method, params) => {
      check();
      const a = await io.ask(method, params);
      check();
      return a;
    },
  };
}
