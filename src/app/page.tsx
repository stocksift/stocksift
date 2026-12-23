import Link from "next/link";
import { Arc } from "@/components/home/Arc";
import { Collection } from "@/components/home/Collection";
import { Film } from "@/components/home/Film";
import { Steps } from "@/components/home/Steps";
import { StickyCta } from "@/components/home/StickyCta";
import { Topics } from "@/components/home/Topics";
import { ASSETS } from "@/config/assets";
import { BRAND } from "@/config/brand";
import { NOT_YET, isLive } from "@/config/contracts";
import { LISTED_TOKENS } from "@/config/tokens.generated";
import { HOME_DESCRIPTION, HOME_TITLE, pageMeta } from "@/lib/seo";

export const metadata = pageMeta({ path: "/", title: HOME_TITLE, description: HOME_DESCRIPTION });

function TrustPicture() {
  const head = { fontFamily: "var(--font-gabarito), sans-serif", fontWeight: 800 } as const;
  return (
    <svg viewBox="0 0 457 513" className="block size-full" role="img" aria-label="Example of the answer an address gets: in, with the amount, the rule and the claim state">
      <rect width="457" height="513" fill="#F2B824" />
      <circle cx="228" cy="560" r="420" fill="#FFD75E" />
      <circle cx="228" cy="560" r="300" fill="#FFE9A6" />
      <rect x="58" y="70" width="341" height="372" rx="24" fill="#fff" />
      <text x="86" y="118" fontSize="22" style={head} fill="#232323">Why am I in?</text>
      <text x="371" y="116" fontSize="14" textAnchor="end" fill="#6F6F6F">Example</text>
      {[["Address", "0x7a3f…c41d"], ["Balance at the snapshot", "12,400"], ["Lowest in 30 days", "9,870"], ["Rule", "at least 1,000"]].map(([a, b], i) => (
        <g key={a} transform={`translate(86 ${152 + i * 46})`}>
          <text y="14" fontSize="15" fill="#6F6F6F">{a}</text>
          <text x="285" y="14" fontSize="16" textAnchor="end" style={head} fill="#232323">{b}</text>
          <path d="M0 30H285" stroke="#D8D8D8" />
        </g>
      ))}
      <rect x="86" y="346" width="285" height="68" rx="14" fill="#4A3406" />
      <path d="M108 380l9 9 16-19" fill="none" stroke="#FFE9A6" strokeWidth="4" strokeLinecap="round" />
      <text x="152" y="376" fontSize="19" style={head} fill="#FFE9A6">In: 0.25 SPCX</text>
      <text x="152" y="397" fontSize="14" fill="#fff">Not claimed yet</text>
    </svg>
  );
}

export default function Home() {
  return (
    <>
      <section className="px-6 pt-10 text-center lg:pt-[72px]">
        <span className="tag">On Robinhood Chain</span>
        <h1 className="h-hero mx-auto mt-10 lg:mt-4">Hand out stock tokens by rule</h1>
        <p className="h-sub mx-auto mt-5" data-testid="hero-sub">Write the rules, see which holders pass.<br /> Unclaimed tokens go back to the creator.</p>
        <Link href="/sift" className="btn big mt-8 lg:mt-10" data-hero-cta>Start a sift</Link>
      </section>
      <div className="pt-14 pb-14 lg:pt-[72px] lg:pb-8"><Arc /></div>

      <section className="px-6 pt-6 pb-24 text-center lg:pt-2 lg:pb-[174px]">
        <span className="tag">No fee, no admin</span>
        <h2 className="h-big mx-auto mt-6 max-w-[880px]">A sifted list tells every address why it is in or out.</h2>
        <p className="lead mx-auto mt-4 max-w-[750px]">
          {BRAND.name} reads who held a token, applies the rules you set, and publishes both. Recipients claim one of {LISTED_TOKENS.length - 1} listed stock tokens* or USDG.
        </p>
        {isLive() ? null : <p className="mt-4" data-testid="home-not-deployed">{NOT_YET} <Link href="/sift" className="u">Try a sift</Link>.</p>}
      </section>

      <Steps />
      <Collection />

      <section className="edge-bottom mt-24 mb-[72px] bg-gold px-6 py-32 text-center text-[#3a2903] lg:pt-[168px]">
        <span className="tag dark">After the deadline</span>
        <h2 className="h-big mx-auto mt-8 max-w-[960px]">Anything unclaimed goes back to the creator</h2>
        <p className="lead mx-auto mt-10 max-w-[680px]">
          Nobody can <Link href="/rules#contract" className="u">cancel early</Link>. After the deadline <Link href="/rules#contract" className="u">anyone may send</Link> the rest back, and only <Link href="/rules#contract" className="u">to the creator</Link>.
        </p>
        <p className="mt-4">What can still go wrong? <Link href="/rules#honest" className="u">Read the honest limits</Link>.</p>
      </section>

      <Topics />
      <Film />

      <section className="dark-band bg-night text-white" data-testid="dark-band">
        <div className="wrap grid items-start gap-10 pt-[104px] pb-[104px] max-lg:text-center lg:grid-cols-[1fr_457px] lg:pb-[144px]">
          <div className="lg:pt-[72px]">
            <span className="tag">In the contract</span>
            <h2 className="h-big mt-8 max-w-[539px] max-lg:mx-auto">No owner can touch your list.</h2>
            <p className="mt-10 max-w-[362px] max-lg:mx-auto">
              The contract has <Link href="/evidence" className="u">no admin, fee or pause</Link>. The <Link href="/rules#issuer" className="u">token issuer still has powers</Link> over every stock token, and you see them before you fund or claim.
            </p>
          </div>
          <div className="aspect-[457/513] overflow-hidden rounded-2xl">
            { }
            {ASSETS.trust.src ? <img src={ASSETS.trust.src} alt={ASSETS.trust.alt} className="block size-full object-cover" /> : <TrustPicture />}
          </div>
        </div>
      </section>
      <StickyCta />
    </>
  );
}
