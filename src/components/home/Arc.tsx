"use client";

import { useEffect, useState } from "react";
import { ASSETS } from "@/config/assets";
import { TEAM_DROPS, isLive, listedToken } from "@/config/contracts";
import { loadDrop } from "@/lib/drops";
import { amount } from "@/lib/units";
import { FACES } from "./faces";
import { Wheel, type Face } from "./Wheel";

/** The hero wheel. The team's own distributions take the middle card first; nobody else's are ever shown. */
export function Arc() {
  const [faces, setFaces] = useState<Face[]>(FACES);
  useEffect(() => {
    if (!isLive() || TEAM_DROPS.length === 0) return;
    let dead = false;
    Promise.all(TEAM_DROPS.slice(-3).reverse().map((id) => loadDrop(id).catch(() => null))).then((all) => {
      if (dead) return;
      const next = [...FACES];
      [2, 0, 4].forEach((place, i) => {
        const d = all[i];
        const t = d && listedToken(d.token);
        if (d && t) next[place] = { kind: "drop", symbol: t.symbol, line: `${amount(d.total, t.decimals, 2)} ${t.symbol}`, under: `for ${d.recipients} recipients`, share: d.claimedCount / d.recipients, count: `${d.claimedCount} of ${d.recipients} claimed`, example: false };
      });
      setFaces(next);
    });
    return () => {
      dead = true;
    };
  }, []);
  return (
    <div className="arc" data-testid="arc">
      <svg viewBox="0 0 1440 423" role="img" aria-label="Five cards on a wheel: time left to claim, a sifted list, a distribution of stock tokens, a claim code, and unclaimed tokens going back.">
        <g className="wheel"><g transform="translate(720 2)"><Wheel faces={faces} prefix="arc" slots={ASSETS.arc} /></g></g>
      </svg>
    </div>
  );
}
