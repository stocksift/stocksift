"use client";

import { useEffect, useState } from "react";
import type { Abi } from "viem";
import { ERC20_ABI } from "@/lib/abi";
import { read } from "@/lib/client";
import { multiplierWords } from "@/lib/multiplier";

/** Says how many units one token stands for, wherever an amount is typed or shown. Nothing when it is one to one. */
export function Multiplier({ t, tokens }: { t: { token: string; symbol: string; decimals: number }; tokens: bigint | null }) {
  const [got, setGot] = useState<{ token: string; v: bigint | null } | null>(null);
  const plain = t.symbol === "USDG";
  useEffect(() => {
    if (plain) return;
    let dead = false;
    const set = (v: bigint | null) => !dead && setGot({ token: t.token, v });
    read<bigint>({ to: t.token, abi: ERC20_ABI as unknown as Abi, fn: "uiMultiplier" }).then(set, () => set(null));
    return () => {
      dead = true;
    };
  }, [plain, t.token]);
  if (plain || got?.token !== t.token) return null;
  const text = multiplierWords(t.symbol, t.decimals, got.v, tokens);
  return text ? <p className="hint mt-2" data-testid="multiplier">{text}</p> : null;
}
