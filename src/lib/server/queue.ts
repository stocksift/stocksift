import { DIRECT, aggregateKey } from "@/lib/netkey";

/*
 * Turns for heavy work: one run at a time, a short line behind it, one place per caller and two per /24 or /48. A caller that is
 * refused never blocks the others, and nobody waits longer than `waitMs`.
 */
export class Turns {
  private line: { caller: string; go: (ok: boolean) => void }[] = [];
  private inside: string[] = [];
  private running = false;
  constructor(readonly waiting = 3, readonly waitMs = 45_000) {}

  /** Resolves a release function once it is the caller's turn, or the reason there is none. */
  async take(caller: string): Promise<{ release: () => void } | { refused: "yours is running" | "full" }> {
    // Without a proxy that names callers they all look the same, so only the length of the line can limit them.
    if (caller !== DIRECT) {
      if (this.inside.includes(caller)) return { refused: "yours is running" };
      const net = aggregateKey(caller);
      if (net && this.inside.filter((c) => aggregateKey(c) === net).length >= 2) return { refused: "full" };
    }
    if (this.running && this.line.length >= this.waiting) return { refused: "full" };
    this.inside.push(caller);
    if (this.running) {
      const ok = await new Promise<boolean>((go) => {
        const me = { caller, go };
        this.line.push(me);
        setTimeout(() => {
          const i = this.line.indexOf(me);
          if (i >= 0) {
            this.line.splice(i, 1);
            go(false);
          }
        }, this.waitMs).unref?.();
      });
      if (!ok) {
        this.leave(caller);
        return { refused: "full" };
      }
    }
    this.running = true;
    let done = false;
    return {
      release: () => {
        if (done) return;
        done = true;
        this.leave(caller);
        const next = this.line.shift();
        // `running` stays true while the turn is handed over, so nobody slips in between.
        if (next) next.go(true);
        else this.running = false;
      },
    };
  }
  private leave(caller: string) {
    const i = this.inside.indexOf(caller);
    if (i >= 0) this.inside.splice(i, 1);
  }
}
