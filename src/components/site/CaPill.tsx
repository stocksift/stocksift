"use client";

import { useState } from "react";
import { BRAND, TOKEN, explorerToken } from "@/config/brand";
import { CheckIcon, CopyIcon, ExternalIcon } from "@/components/site/Icons";

/* The token address, copyable. Before launch it says so and copies nothing. */
export function CaPill({ testid = "ca-pill" }: { testid?: string }) {
  const [done, setDone] = useState(false);
  const copy = () => navigator.clipboard.writeText(BRAND.ca).then(() => (setDone(true), setTimeout(() => setDone(false), 1800)), () => undefined);
  return (
    <div className="inline-flex max-w-full min-w-0 items-center gap-2 rounded-[10px] border border-line2 px-3 py-1.5 text-[14px]" data-testid={testid}>
      <span className="shrink-0 font-semibold">{BRAND.symbol} CA</span>
      {TOKEN.isLive ? (
        <>
          <span className="mono min-w-0">{BRAND.ca}</span>
          <button type="button" aria-label="Copy the token address" className="grid size-7 shrink-0 place-items-center" onClick={copy}>{done ? <CheckIcon size={14} /> : <CopyIcon size={14} />}</button>
          <a href={explorerToken(BRAND.ca)} target="_blank" rel="noreferrer" aria-label="Token on the explorer" className="grid size-7 shrink-0 place-items-center"><ExternalIcon size={14} /></a>
        </>
      ) : (
        <span className="text-muted">TBA, not launched yet</span>
      )}
    </div>
  );
}
