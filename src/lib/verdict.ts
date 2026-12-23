import type { Recheck } from "@/lib/sift/run";
import type { Rules } from "@/lib/sift/rules";

/* What a page may say about a published list. Kept apart from the page so every sentence has a test. */

/** The rules of a distribution, or "unread" when somebody published a text this site can not read as rules. */
export type PublishedRules = Rules | { kind: "unread" };
const n = (v: number) => v.toLocaleString("en-US");

/** A contradiction between the contract's record and the published rules, visible without rebuilding anything. */
export function rulesProblem(rules: PublishedRules, snapshotBlock: number): string | null {
  if (rules.kind === "unread") return "The rules published with this distribution are not readable for this site, so nobody can rebuild the list here or learn why an address is in or out. The list itself matches the contract, and claims work.";
  if (rules.kind === "sift" && rules.block !== snapshotBlock) return `The contract names block ${n(snapshotBlock)} as the snapshot, but the published rules name block ${n(rules.block)}. A rebuild follows the rules. Ask the creator why they differ.`;
  if (rules.kind === "list" && snapshotBlock !== 0) return `The contract names a snapshot at block ${n(snapshotBlock)}, but the published rules say the list was written by hand. Ask the creator why they differ.`;
  return null;
}

/** The outcome of a rebuild. `good` is true only when nothing at all speaks against the list. */
export function rebuiltVerdict(same: boolean, c: Recheck, problem: string | null): { good: boolean; title: string; text: string } {
  // Every field is taken out by name: a new one in Recheck stops the build here until it has a sentence.
  const { code, noCodeNow, delegatedNow, codeNow, ...rest } = c;
  rest satisfies Record<string, never>;
  if (!same)
    return { good: false, title: "Another root.", text: "This read gives another list than the one in the contract. Either the published list does not follow from its rules, or the chain's answers were incomplete this time. Repeat it, or run the command-line tool with another RPC, before you draw a conclusion." };
  const fits = "These rules give exactly the list in the contract";
  if (code === null) return { good: false, title: "Same root, one check missing.", text: `${fits}. The code of the addresses the creator calls contracts could not be read just now, so that part of the rules is not confirmed.` };
  const bad = noCodeNow.length + delegatedNow.length;
  if (bad) return { good: false, title: "Same root, but look at the contracts.", text: `${fits}, but the creator listed ${bad === 1 ? "an address" : `${bad} addresses`} as ${bad === 1 ? "a contract" : "contracts"} where there is no contract now. The root can not show that.` };
  if (codeNow === null) return { good: false, title: "Same root, one check missing.", text: `${fits}. Whether an address on the wallet side of the rules is a contract could not be read just now, so that part is not confirmed.` };
  if (codeNow.length) {
    const one = codeNow.length === 1;
    return { good: false, title: "Same root, but look at the wallets.", text: `${fits}, but ${one ? "an address" : `${codeNow.length} addresses`} that the rules treat as ${one ? "a wallet has" : "wallets have"} contract code now. The code may have been added after the snapshot, so this is a reason to look, not proof of cheating.` };
  }
  if (problem) return { good: false, title: "Same root, but the record differs.", text: `${fits}. ${problem}` };
  return { good: true, title: "Same root.", text: `${fits}.` };
}
