import Link from "next/link";
import { PageHead } from "@/components/site/PageHead";
import { BRAND, CHAIN } from "@/config/brand";
import { LIMITS } from "@/config/contracts";
import { TOO_BUSY } from "@/config/busy.generated";
import { LISTED_TOKENS } from "@/config/tokens.generated";
import { pageMeta } from "@/lib/seo";
import { HEAD_MARGIN, MAX_CANDIDATES, MAX_TRANSFERS } from "@/lib/sift/limits";
import { NO_GUARANTEE } from "@/lib/words";

export const metadata = pageMeta({ path: "/rules", title: "How a sift works, and its limits | STOCKSIFT", description: "Every rule in order, how to rebuild a list, how to claim without this site, what the issuer can do, and what can go wrong." });
const n = (v: number) => v.toLocaleString("en-US");
const TOC = [["order", "Rules in order"], ["complete", "Complete or nothing"], ["rebuild", "Rebuild a list"], ["contract", "The contract"], ["without-us", "Claim without this site"], ["fake", "Fake claim pages"], ["issuer", "Issuer powers"], ["limits", "Limits"], ["honest", "Honest limits"], ["privacy", "What this site sees"]];

export default function Page() {
  return (
    <>
      <PageHead tag="Rules version 1" title="How a sift works">The same rules and the same block always give the same list.</PageHead>
      <div className="wrap grid grid-cols-1 gap-10 pb-24 lg:grid-cols-[230px_1fr]">
        <nav aria-label="On this page" className="lg:sticky lg:top-28 lg:self-start">{TOC.map(([id, l]) => <a key={id} href={`#${id}`} className="flex min-h-9 items-center hover:underline">{l}</a>)}</nav>
        <div className="prose">
          <h2 id="order">Rules in order</h2>
          <p>A sift replays every Transfer event of a token, from the first block to the snapshot, and so knows each address&apos;s balance at every moment. Each holder then gets one answer: in, or the first rule that stopped it.</p>
          <ol>
            <li><b>Burn addresses</b> are always out: the zero address and three addresses nobody can use.</li>
            <li><b>Minimum.</b> The balance at the snapshot must be at least the minimum.</li>
            <li><b>Holding period.</b> If set, the balance may not have been below the minimum at any moment since its first block. Selling and buying back counts as a drop.</li>
            <li><b>Contracts</b> are out unless the creator keeps them in. Trading pools and lockers are contracts, and so are multisig wallets. A wallet with an EIP-7702 delegation still counts as a wallet.</li>
            <li><b>Left out by name.</b> Each address carries one of five reasons, and the list is published.</li>
            <li><b>Limit.</b> Largest balances first; between equal balances the lower address comes first.</li>
            <li><b>Amount.</b> The same for everyone, or a part by balance, rounded down.</li>
          </ol>
          <h2 id="complete">Complete or nothing</h2>
          <p>If a part of the history can not be read, the sift ends with an error. It never shows a partial list. Before a new list is shown, the counted balances have to add up to the token&apos;s own supply, and up to {n(MAX_CANDIDATES)} of them are compared one by one with the balance the token reports at the same block.</p>
          <p>What this finds: any missing transfer that leaves a balance or the supply wrong today. What it can not find alone: a transfer out and the same amount back, both missing, because today&apos;s balance is then right. With a holding period that would hide a sale. So the blocks of the holding period, and all blocks after the snapshot, are read a second time in other pieces, and both reads have to agree event by event.</p>
          <p>What stays open: a node that leaves out the same pair in both reads is not noticed. We have not seen the public RPC do this. The command-line tool can repeat a sift through another RPC.</p>
          <p>Tokens that change balances without events (rebasing tokens) fail this check, so they can not be sifted.</p>
          <h2 id="rebuild">Rebuild a list</h2>
          <p>Every distribution made from a sift has a button that repeats it on its page: it reads the history, applies the published rules and compares the Merkle root with the one in the contract. This works for tokens with up to {n(MAX_TRANSFERS.browser)} transfers; the command-line tool in the source code reads more. Hand-written lists and claim codes have no rules, so there is nothing to rebuild.</p>
          <p>The same root shows that the published rules give the published list. It does not show that the rules are fair or that every address the creator calls a contract is one. Another root means that the list does not follow from its rules, or that this read was incomplete. Repeat it, or use another RPC, before you draw a conclusion.</p>
          <p>One thing can not be repeated from old blocks: whether an address was a contract. The chain&apos;s public RPC forgets old state after about ten minutes. So the contracts found are written into the rules. That list is the creator&apos;s word. A rebuild, and the check of an address, read the code there now. If there is none, the page says so: it may be a wallet that was kept out this way, or a contract that was destroyed later. A wallet that delegates (EIP-7702) is reported as a wallet.</p>
          <p>If the contract names another snapshot block than the rules, or if the rules can not be read, the page of the distribution shows a warning.</p>
          <h2 id="contract">The contract</h2>
          <ul>
            <li>It has no owner, no admin, no fee, no pause and no upgrade.</li>
            <li>It reads the whole list itself: it adds up the amounts, builds the root, and refuses the distribution if the root, the sum or the amount received differs. So an underfunded distribution can not start.</li>
            <li>Each distribution has its own vault, so a problem at one can not stop another.</li>
            <li>A claim for a wallet entry can only pay that wallet, whoever sends it. A claim code signs one recipient, so a copied transaction can not redirect it.</li>
            <li>Nobody can cancel early. After the deadline anyone may send the rest back, only to the creator.</li>
            <li>It accepts {LISTED_TOKENS.length} tokens fixed at deployment: {LISTED_TOKENS.length - 1} stock tokens and USDG. ETH is not accepted.</li>
          </ul>
          <p>What it can not check is whether a list follows from its rules. That is what rebuilding is for.</p>
          <h2 id="without-us">Claim without this site</h2>
          <p>The rules and the full list are in the <span className="mono">Published</span> event of the contract, in the block stored as <span className="mono">createdBlock</span>. Anyone can rebuild the proof from them and call <span className="mono">claim(id, index, account, amount, proof)</span>, for example on the explorer. The list format is 37 bytes per entry: kind (1), address (20), amount (16).</p>
          <h2 id="fake">Fake claim pages</h2>
          <p>A claim here is one call to one contract. It never asks for an approval, a signature that moves tokens, a deposit, or your recovery phrase. A page that does is not ours. The contract address is on <Link className="u" href="/evidence">the evidence page</Link>. We do not write to people first.</p>
          <h2 id="issuer">What the issuer can do</h2>
          <p>Stock tokens on {CHAIN.name} are issued by Robinhood Assets (Jersey) Limited. They are tokenised debt notes that follow a price. They give no shareholder rights, and they are not offered to US persons. The issuer keeps these powers over every one of them:</p>
          <ul>
            <li><b>Pause.</b> While a token is paused, claims and returns fail. The deadline keeps running.</li>
            <li><b>Block an address.</b> A blocked recipient can not claim. If a vault is blocked, that distribution stops.</li>
            <li><b>Burn.</b> The issuer can burn tokens at any address, also in a vault. Then the last claims fail, and the page of the distribution says so.</li>
            <li><b>Change the multiplier.</b> For splits and dividends one token can stand for more or less than one unit. Amounts here are always tokens, not units. Where one token is not one unit, the forms and the claim page show the current multiplier.</li>
          </ul>
          <p>{BRAND.name} has no agreement with the issuer or with any company whose name is on a token.</p>
          <h2 id="limits">Limits</h2>
          <ul>
            <li>History: {n(MAX_TRANSFERS.browser)} transfers in a browser, {n(MAX_TRANSFERS.api)} through the API, {n(MAX_TRANSFERS.cli)} on the command line. We measured 91,771 transfers at 17 seconds, without the checks that follow; a busy network takes longer. The busiest stock tokens have millions, so their holders can not be sifted here: {TOO_BUSY.size} of the {LISTED_TOKENS.length} accepted tokens are known to be over the browser limit and are refused at once. For any other token the read stops as soon as the chain shows that the limit is passed.</li>
            <li>Recipients: {LIMITS.recipients} for one distribution.</li>
            <li>Claim period: one hour to {LIMITS.maxDays} days.</li>
            <li>Snapshot: at least {HEAD_MARGIN} blocks old.</li>
          </ul>
          <h2 id="honest">Honest limits</h2>
          <p>{NO_GUARANTEE}</p>
          <ul>
            <li>One person can hold many addresses. Rules by balance do not see that.</li>
            <li>A creator can leave out whom they want, and can write a list by hand. Both are visible, not prevented.</li>
            <li>If you publish with a wrong address, its part is lost to you until the deadline, and for good if somebody controls that address.</li>
            <li>If the creator&apos;s wallet is lost or blocked by the issuer, unclaimed tokens can not come back.</li>
            <li>A vault can only send the token of its own distribution. Any other token sent to a vault by mistake stays there for good; nobody can take it out, and that includes us.</li>
            <li>A claim sent to an address you do not control is gone. A claim code works for anyone who has it.</li>
            <li>Software can have faults. The contract can not be changed after deployment, so a fault could not be repaired.</li>
          </ul>
          <h2 id="privacy">What this site sees</h2>
          <p>A sift asks the chain&apos;s public RPC from your browser first. If your browser can not use its answers (some networks block it, and it sometimes sends a header that browsers refuse), the same requests go through this site&apos;s server. Each result says which way it came. Everything else a page reads (names of tokens, distributions, claims) goes through this site&apos;s server first. The server counts requests per network and does not keep their content. Claim codes stay after the # of a link, which browsers do not send to servers. There are no accounts and no tracking.</p>
          <p>Everything you publish (rules, addresses, amounts) is public on chain for good.</p>
        </div>
      </div>
    </>
  );
}
