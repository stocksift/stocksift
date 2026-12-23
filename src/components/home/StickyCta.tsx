"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

/** Phones: once the button of the hero has left the screen, the same button stays at the bottom. */
export function StickyCta() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const el = document.querySelector("[data-hero-cta]");
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setOn(!e.isIntersecting && e.boundingClientRect.top < 0));
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return on ? <div className="stick" data-testid="sticky-cta"><Link href="/sift" className="btn w-full">Start a sift</Link></div> : null;
}
