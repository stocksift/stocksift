/*
 * Every picture slot of the site. A slot with `src: null` shows the built-in product view (drawn in HTML/SVG, real data or marked
 * "Example"). To use an own picture, put a .webp file in public/media and write its path here; size and crop stay as given.
 */
export type Slot = { src: string | null; alt: string; w: number; h: number };
const slot = (alt: string, w: number, h: number, src: string | null = null): Slot => ({ src, alt, w, h });

export const ASSETS = {
  /** The logo beside the name. */
  mark: slot("", 96, 96, "/brand/stocksift-mark.webp?v=2"),
  /** Five cards of the hero arc, left to right. */
  arc: [1, 2, 3, 4, 5].map((n) => slot(`Distribution card ${n}`, 590, 440)),
  /** Three screens beside the steps. */
  steps: [slot("Writing the rules of a sift", 994, 1000), slot("Checking who is in and who is out", 994, 1000), slot("The claim page of a distribution", 994, 1000)],
  /** One wide card and three small ones. */
  topics: [slot("Rebuilding a published list", 1104, 622), slot("Claim codes", 704, 448), slot("A list written by hand", 704, 448), slot("What the contract can not do", 704, 448)],
  /** Tall picture in the dark band. */
  trust: slot("A claim card", 914, 1026),
};
