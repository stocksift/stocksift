/*
 * Limits of a sift, set from measurements of the official Robinhood Chain RPC on 23 Dec 2026: one eth_getLogs answer holds at most
 * 10,000 logs over at most 10,000,000 blocks, about six requests a second are served, and contract state is kept for roughly the
 * last 5,000 blocks. 91,771 transfers took 17 seconds without the checks (165,000: 48 to 86 seconds, 104 MB, before the early stop).
 */
export const MAX_SPAN = 10_000_000;
export const MAX_LOGS_PER_ANSWER = 10_000;
/** What this site's own relay says when the chain has more events in a range than one answer holds. The chain's words are below. */
export const LOG_LIMIT = "More than 10,000 events in this range";
export const saysTooManyLogs = (message: unknown) => typeof message === "string" && (message === LOG_LIMIT || /\bexceeds limit of 10000\b/.test(message));
/** Transfers one run may read: in a browser, in the site's own API, and in the command-line tool. */
export const MAX_TRANSFERS = { browser: 100_000, api: 20_000, cli: 2_000_000 } as const;
/** Addresses above the minimum whose code is looked up. More than this and the minimum has to go up. */
export const MAX_CANDIDATES = 2_000;
/** Recipients one distribution can have (StockSiftDrops.MAX_RECIPIENTS). */
export const MAX_RECIPIENTS = 500;
/** Size of a rules document the contract takes (StockSiftDrops.MAX_RULES_SIZE). */
export const MAX_RULES_BYTES = 32_768;
/** A snapshot stays this many blocks behind the newest one, so every node that answers has it. */
export const HEAD_MARGIN = 40;
/** Ends of a read whose node keeps refusing. 10,000,000 blocks halve to one in 24 steps, so two requests in flight reach a single
 *  block after 48 refusals. 20,000 reads cover the whole chain in pieces of 7,500 blocks. */
export const MAX_REFUSED_IN_A_ROW = 64;
export const MAX_QUEUE = 4_000;
export const MAX_LOG_READS = 20_000;
/** Requests in flight. Four at once were refused by the RPC, two were not. */
export const IN_FLIGHT = 2;
