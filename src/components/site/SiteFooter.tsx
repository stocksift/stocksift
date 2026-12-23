"use client";

import Link from "next/link";
import { useState } from "react";
import { BRAND, CHAIN, explorerAddress, hasGithub } from "@/config/brand";
import { CONTRACT, isLive } from "@/config/contracts";
import { CaPill } from "@/components/site/CaPill";
import { GithubIcon, XIcon } from "@/components/site/Icons";

const COLS: { title?: string; links: [string, string][] }[] = [
  { title: "Claim", links: [["Open a claim", "/claim"], ["Check an address", "/claim#check"], ["Claim without this site", "/rules#without-us"], ["Spot a fake claim page", "/rules#fake"]] },
  { title: "Create", links: [["Sift a token", "/sift"], ["New distribution", "/new"], ["Hand-written list", "/new?list=hand"], ["Claim codes", "/new?list=codes"], ["The rules", "/rules"], ["Limits", "/rules#limits"]] },
  { title: "About", links: [["How a sift works", "/rules"], ["Evidence", "/evidence"], ["The token", "/token"], ["Roadmap", "/roadmap"], ["What the issuer can do", "/rules#issuer"], ["Honest limits", "/rules#honest"]] },
  { links: [["Facts as JSON", "/api/proof"], ["Status as JSON", "/api/health"], ["Text for programs", "/llms.txt"]] },
];

export function SiteFooter() {
  const [open, setOpen] = useState(false);
  const row = "flex min-h-10 items-center";
  return (
    <footer className="pb-24 lg:pb-0">
      <div className="wrap py-10 text-[14px] text-muted" data-testid="footnote">
        <p>
          * Stock tokens are issued by Robinhood Assets (Jersey) Limited. They are tokenised debt notes without shareholder rights, they are not offered to US persons, and their issuer can pause, block or burn them. {BRAND.name} is not affiliated with Robinhood or with any company whose name appears on a token, and it is not a government program.
        </p>
      </div>
      <div className="border-t border-line">
        <div className="wrap grid grid-cols-1 gap-x-4 gap-y-6 py-12 sm:grid-cols-2 lg:grid-cols-4">
          {COLS.map((c, i) => (
            <div key={i}>
              {c.title ? <h3 className="mb-1.5 text-[16px]">{c.title}</h3> : <span className="hidden h-[30px] lg:block" />}
              {c.links.map(([label, href]) =>
                /^\/(api|llms)/.test(href) ? <a key={label} href={href} className={`${row} hover:underline`}>{label}</a> : <Link key={label} href={href} className={`${row} hover:underline`}>{label}</Link>,
              )}
            </div>
          ))}
          <div className="sm:col-span-2 lg:col-span-4">
            <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="inline-flex min-h-10 items-center gap-2" data-testid="more-resources">
              More resources <span className="caret" aria-hidden="true" />
            </button>
            <div className="grid transition-[grid-template-rows] duration-500 ease-e" style={{ gridTemplateRows: open ? "1fr" : "0fr" }} inert={!open || undefined}>
              <div className="flex min-h-0 flex-wrap gap-x-8 overflow-hidden">
                <a className={`${row} hover:underline`} href={CHAIN.explorer} target="_blank" rel="noreferrer">{CHAIN.name} explorer</a>
                {isLive() ? <a className={`${row} hover:underline`} href={explorerAddress(CONTRACT.drops)} target="_blank" rel="noreferrer">Contract on the explorer</a> : <span className={`${row} text-muted`}>Contract: not deployed yet</span>}
                <span className={`${row} text-muted`}>Chain id {CHAIN.id}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
      <div className="border-t border-line">
        <div className="wrap flex flex-col gap-6 py-12 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <CaPill />
            <p className="mt-6 flex flex-wrap gap-x-6 gap-y-2">
              <span className="text-muted">© 2026 {BRAND.name}</span>
              <Link href="/rules#honest" className="hover:underline">Honest limits</Link>
              <Link href="/rules#privacy" className="hover:underline">What this site sees</Link>
              <Link href="/evidence" className="hover:underline">Evidence</Link>
            </p>
          </div>
          <div className="flex gap-2">
            {BRAND.hasX ? <a href={BRAND.x} target="_blank" rel="noreferrer" aria-label={`${BRAND.name} on X`} className="qs-iconbtn"><XIcon size={20} /></a> : null}
            {hasGithub ? <a href={BRAND.github} target="_blank" rel="noreferrer" aria-label="Source code on GitHub" className="qs-iconbtn"><GithubIcon size={22} /></a> : null}
          </div>
        </div>
      </div>
    </footer>
  );
}
