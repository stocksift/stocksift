"use client";

import { useCallback, useEffect, useState } from "react";
import { NOT_DEPLOYED, isLive } from "@/config/contracts";
import { loadFull, type FullDrop } from "@/lib/drops";

export function useDrop(id: number) {
  const [d, setD] = useState<FullDrop | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(0);
  const load = useCallback(async () => {
    if (!isLive()) return setError(NOT_DEPLOYED);
    if (!Number.isInteger(id) || id < 1) return setError("A distribution number is a whole number, like 1.");
    try {
      setD(await loadFull(id));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [id]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);
  useEffect(() => {
    const tick = () => setNow(Math.floor(Date.now() / 1000));
    tick();
    const t = setInterval(tick, 15_000);
    return () => clearInterval(t);
  }, []);
  return { d, error, reload: load, now };
}
