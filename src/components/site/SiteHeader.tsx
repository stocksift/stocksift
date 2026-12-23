"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { NOT_YET, isLive } from "@/config/contracts";
import { ABOUT_MENU, CLAIM_MENU, CREATE_MENU, type NavGroup } from "@/config/nav";
import { CloseIcon, GiftIcon, InfoIcon, ListIcon, MenuIcon, SearchIcon } from "@/components/site/Icons";
import { Logo } from "@/components/site/Logo";
import { useFocusTrap } from "@/components/site/useFocusTrap";
import { NavWallet } from "@/components/wallet/WalletButton";

const ICONS = { Claim: GiftIcon, Create: ListIcon, About: InfoIcon } as const;

function Banner() {
  const [shut, setShut] = useState(false);
  return (
    <div className={`banner ${shut ? "shut" : ""}`} data-testid="banner" inert={shut || undefined}>
      <div>
        <div className="relative flex min-h-16 items-center justify-center gap-3 py-4 pr-14 pl-6 lg:px-16">
          <span className="shrink-0"><InfoIcon size={20} /></span>
          <p>
            {isLive() ? <>The issuer of a stock token can pause it or block an address. <Link href="/rules#issuer" className="u">See what that means.</Link></> : <>{NOT_YET} <Link href="/roadmap" className="u">See what opens when.</Link></>}
          </p>
          <button type="button" aria-label="Close this message" onClick={() => setShut(true)} className="absolute right-3 grid size-10 place-items-center rounded-full lg:right-9">
            <CloseIcon size={14} />
          </button>
        </div>
      </div>
    </div>
  );
}

function Menu({ group, open, setOpen, right = false }: { group: NavGroup; open: boolean; setOpen: (v: boolean) => void; right?: boolean }) {
  const Icon = ICONS[group.name as keyof typeof ICONS];
  const id = `menu-${group.name.toLowerCase()}`;
  return (
    <div className="relative" onKeyDown={(e) => e.key === "Escape" && setOpen(false)}>
      <button type="button" className="navlink" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)} data-testid={`${id}-button`}>
        {group.name} <span className="caret" aria-hidden="true" />
      </button>
      <div id={id} className={`drop ${right ? "right" : ""} ${open ? "on" : ""}`} inert={!open || undefined}>
        <p className="mb-3 flex items-center gap-3 px-2 text-[20px] leading-tight">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-pale text-bronze"><Icon size={20} /></span>
          {group.title}
        </p>
        <div className="grid grid-cols-2 gap-x-4">
          {group.items.map((i) => (
            <Link key={i.href + i.label} href={i.href} className="drop-item" onClick={() => setOpen(false)}>
              <span className="block leading-tight font-semibold">{i.label}</span>
              {i.note ? <span className="mt-1 block text-[14px] leading-tight text-muted">{i.note}</span> : null}
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}

function Sheet({ onClose }: { onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  useFocusTrap(box, true, onClose);
  useEffect(() => {
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = before;
    };
  }, []);
  return (
    <div ref={box} className="sheet" role="dialog" aria-modal="true" aria-label="Menu" tabIndex={-1} data-testid="sheet">
      <div className="flex h-14 items-center justify-between px-6">
        <Logo />
        <button type="button" aria-label="Close the menu" onClick={onClose} className="qs-iconbtn -mr-2"><CloseIcon size={18} /></button>
      </div>
      <nav className="px-6 pb-10">
        {[CLAIM_MENU, CREATE_MENU, ABOUT_MENU].map((g) => (
          <div key={g.name} className="border-b border-line py-5">
            <p className="mb-1 font-head text-[20px] font-bold">{g.name}</p>
            {g.items.map((i) => (
              <Link key={i.href + i.label} href={i.href} onClick={onClose} className="flex min-h-10 items-center">{i.label}</Link>
            ))}
          </div>
        ))}
        <Link href="/sift" onClick={onClose} className="btn mt-6 w-full">Start a sift</Link>
      </nav>
    </div>
  );
}

export function SiteHeader() {
  const [moved, setMoved] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [sheet, setSheet] = useState(false);
  const root = useRef<HTMLElement>(null);
  const path = usePathname();
  useEffect(() => {
    const on = () => setMoved(window.scrollY > 64);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  useEffect(() => {
    if (!open) return;
    const on = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setOpen(null);
    document.addEventListener("pointerdown", on);
    return () => document.removeEventListener("pointerdown", on);
  }, [open]);
  const menu = (g: NavGroup, right = false) => <Menu group={g} right={right} open={open === g.name} setOpen={(v) => setOpen(v ? g.name : null)} />;
  return (
    <>
      {path === "/" ? <Banner /> : null}
      <header ref={root} className={`head ${moved ? "moved" : ""}`} data-testid="header">
        <div className="wrap head-row">
          <div className="flex min-w-0 items-center gap-2">
            <Link href="/claim#check" className="navlink" aria-label="Check an address">
              <SearchIcon size={16} /> <span className="hidden lg:inline">Check</span>
            </Link>
            <div className="hidden gap-2 lg:flex">{menu(CLAIM_MENU)}{menu(CREATE_MENU)}</div>
          </div>
          <Link href="/" aria-label="STOCKSIFT home"><Logo /></Link>
          <div className="flex min-w-0 items-center justify-end gap-2">
            <div className="hidden lg:block">{menu(ABOUT_MENU, true)}</div>
            <span className="hidden min-w-0 lg:block"><NavWallet label="Connect" className="navlink" /></span>
            <span className="hidden lg:block"><Link href="/sift" className="btn sm cta" data-testid="header-cta">Start a sift</Link></span>
            <button type="button" aria-label="Open the menu" className="qs-iconbtn -mr-2 lg:hidden" onClick={() => setSheet(true)} data-testid="open-sheet"><MenuIcon size={20} /></button>
          </div>
        </div>
        {/* Phones: the wallet has its own line, only on pages that use it. */}
        {/^\/(new|claim|d)\b/.test(path) ? <div className="wrap flex justify-end pb-2 lg:hidden"><NavWallet label="Connect wallet" className="btn sm line" /></div> : null}
      </header>
      {sheet ? <Sheet onClose={() => setSheet(false)} /> : null}
    </>
  );
}
