"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { NOT_DEPLOYED, isLive } from "@/config/contracts";
import { openCode } from "@/lib/codes";

/** Two doors: a claim link or number, and the check of an address. */
export function OpenClaim() {
  const router = useRouter();
  const [text, setText] = useState("");
  const [id, setId] = useState("");
  const [who, setWho] = useState("");
  const [bad, setBad] = useState<string | null>(null);
  function open() {
    const t = text.trim();
    const m = t.match(/^(\d{1,9})$/) ?? t.match(/\/(?:claim|d)\/(\d{1,9})(?:[/?][^#]*)?(?:#(.+))?$/);
    if (!m || (m[2] && !openCode(m[2]))) return setBad(m ? "The code in this link is not complete." : "Paste a claim link, or type the number of a distribution.");
    router.push(`/claim/${m[1]}${m[2] ? `#${m[2]}` : ""}`);
  }
  return (
    <div className="wrap grid grid-cols-1 gap-8 pb-24 lg:grid-cols-2">
      <form className="panel" onSubmit={(e) => { e.preventDefault(); open(); }}>
        <h2 className="h-sec">Open a claim</h2>
        <label className="field mt-6">
          <span className="flabel">Claim link or distribution number</span>
          <input className="in" value={text} onChange={(e) => { setText(e.target.value); setBad(null); }} spellCheck={false} autoComplete="off" data-testid="open-text" />
          <span className="hint">The link comes from whoever made the distribution. There is no list of distributions here.</span>
        </label>
        {bad ? <p className="err mt-4" role="alert">{bad}</p> : null}
        <button className="btn mt-6" data-testid="open-go">Open</button>
      </form>
      <form className="panel" id="check" style={{ scrollMarginTop: 96 }} onSubmit={(e) => { e.preventDefault(); if (/^\d{1,9}$/.test(id.trim()) && /^0x[0-9a-fA-F]{40}$/.test(who.trim())) router.push(`/d/${Number(id)}?a=${who.trim()}#check`); }}>
        <h2 className="h-sec">Check an address</h2>
        <div className="mt-6 grid gap-5">
          <label className="field"><span className="flabel">Distribution number</span><input className="in" inputMode="numeric" value={id} onChange={(e) => setId(e.target.value)} data-testid="check-id" /></label>
          <label className="field"><span className="flabel">Address</span><input className="in mono" value={who} onChange={(e) => setWho(e.target.value)} placeholder="0x…" spellCheck={false} autoComplete="off" data-testid="check-who" /></label>
        </div>
        <button className="btn mt-6" disabled={!/^\d{1,9}$/.test(id.trim()) || !/^0x[0-9a-fA-F]{40}$/.test(who.trim())} data-testid="check-go">Check</button>
        <p className="hint mt-3">No wallet needed. You get in or out. If the list came from a sift, you also get the reason.</p>
      </form>
      {!isLive() ? <p className="note lg:col-span-2" data-testid="not-deployed">{NOT_DEPLOYED}</p> : null}
    </div>
  );
}
