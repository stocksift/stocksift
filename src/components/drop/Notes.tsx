import Link from "next/link";

/** Shown wherever somebody is about to fund or claim. */
export function IssuerNote({ symbol }: { symbol: string }) {
  if (symbol === "USDG") return <p className="note">USDG is a dollar token of Paxos. Its issuer can freeze addresses. STOCKSIFT is not affiliated with it.</p>;
  return (
    <p className="note" data-testid="issuer-note">
      {symbol} is a stock token of Robinhood Assets (Jersey) Limited: a tokenised debt note without shareholder rights, not offered to US persons. Its issuer can pause it, block an address or burn tokens, also inside this contract. <Link href="/rules#issuer" className="u">Details</Link>. STOCKSIFT is not affiliated with the issuer or the company, and this is not a government program.
    </p>
  );
}
export const TxLink = ({ href, children }: { href: string; children: React.ReactNode }) => <a className="u" href={href} target="_blank" rel="noreferrer">{children}</a>;
