import { explorerAddress, shortAddress } from "@/config/brand";
import { REASONS } from "@/lib/sift/rules";
import type { PublishedRules } from "@/lib/verdict";
import type { TokenInfo } from "@/lib/drops";
import { amount } from "@/lib/units";

/** The published rules in plain words. */
export function RulesWords({ rules, info, give }: { rules: PublishedRules; info: TokenInfo | null; give: { symbol: string; decimals: number } }) {
  if (rules.kind === "unread") return <p>The published text is not a rules document this site can read. It is shown below as it was written.</p>;
  if (rules.kind === "list") return <p>This list was written by its creator. There is no history behind it, so there is nothing to rebuild.</p>;
  const n = (v: bigint) => (info ? `${amount(v, info.decimals)} ${info.symbol}` : `${v} units`);
  return (
    <dl className="facts" data-testid="rules-words">
      <div><dt>Holders of</dt><dd>{info ? `${info.name} (${info.symbol}) ` : ""}<a className="mono u" href={explorerAddress(rules.token)} target="_blank" rel="noreferrer">{shortAddress(rules.token)}</a></dd></div>
      <div><dt>Snapshot</dt><dd>Block {rules.block.toLocaleString("en-US")}</dd></div>
      <div><dt>Minimum</dt><dd>{n(rules.min)}</dd></div>
      <div><dt>Holding period</dt><dd>{rules.holdFrom === null ? "None, only the snapshot counts" : `Never below the minimum since block ${rules.holdFrom.toLocaleString("en-US")}`}</dd></div>
      <div><dt>Contracts</dt><dd>{rules.contracts.drop ? `Left out: ${rules.contracts.list.length} named by the creator, as read at block ${rules.contracts.at.toLocaleString("en-US")}` : "Kept in"}</dd></div>
      <div><dt>Left out by name</dt><dd>{rules.exclude.length === 0 ? "Nobody" : rules.exclude.map((e) => <span key={e.a} className="block"><span className="mono">{e.a}</span> ({REASONS[e.why]})</span>)}</dd></div>
      <div><dt>At most</dt><dd>{rules.limit} recipients, largest balances first</dd></div>
      <div><dt>Each gets</dt><dd>{rules.split.mode === "equal" ? `${amount(rules.split.each, give.decimals, 8)} ${give.symbol}` : `A part of ${amount(rules.split.total, give.decimals, 8)} ${give.symbol} by balance, rounded down`}</dd></div>
    </dl>
  );
}
