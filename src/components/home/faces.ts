import qrcode from "qrcode-generator";
import { BRAND } from "@/config/brand";
import type { Face } from "./Wheel";

/* What the cards show until the team's own distributions exist: real tokens, made-up amounts, each marked "Example". */
function cells(text: string): boolean[][] {
  const q = qrcode(0, "M");
  q.addData(text);
  q.make();
  const n = q.getModuleCount();
  return Array.from({ length: n }, (_, y) => Array.from({ length: n }, (_, x) => q.isDark(y, x)));
}
export const FACES: Face[] = [
  { kind: "clock", big: "6 days", under: "left to claim", share: 0.62 },
  { kind: "list", rows: [["0x7a3f…c41d", "in", true], ["0x1b90…02ae", "in", true], ["0x55d2…9f07", "below min.", false], ["0xc8e1…6b3a", "contract", false]] },
  { kind: "drop", symbol: "SPCX", line: "0.25 SPCX", under: "each, for 80 holders", share: 0.65, count: "52 of 80 claimed", example: true },
  { kind: "code", cells: cells(`${BRAND.url}/claim`) },
  { kind: "back", big: "7 SPCX back", under: "unclaimed, to the creator" },
  { kind: "drop", symbol: "NVDA", line: "0.1 NVDA", under: "each, for 200 holders", share: 0.4, count: "80 of 200 claimed", example: true },
];
