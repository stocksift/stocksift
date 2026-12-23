#!/usr/bin/env node
// Icons and brand files from the original artwork.
//   node scripts/make-assets.mjs --from <dir>    <dir>/STOCKSIFT.png (logo, transparent) and <dir>/STOCKSIFT.jpg (square logo on white)
import sharp from "sharp";
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const p = (x) => fileURLToPath(new URL(`../${x}`, import.meta.url));
const at = process.argv.indexOf("--from");
const from = at > 0 ? process.argv[at + 1] : null;
if (!from) throw new Error("--from <dir> is needed");
mkdirSync(p("public/brand"), { recursive: true });
const mark = await sharp(`${from}/STOCKSIFT.png`).ensureAlpha().resize(1024, 1024, { fit: "contain", background: "#0000" }).png().toBuffer();
await sharp(mark).webp({ quality: 92, alphaQuality: 100 }).toFile(p("public/brand/stocksift-mark.webp"));
await sharp(`${from}/STOCKSIFT.jpg`).resize(1024, 1024).webp({ quality: 92 }).toFile(p("public/brand/stocksift-logo.webp"));

// Icons: the logo on a white tile, larger than in the square artwork, so it stays readable at 16 px and on dark tabs.
const tile = (r) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512"><rect width="512" height="512" rx="${r}" fill="#fff"/></svg>`);
const on = async (r, s) => sharp(tile(r)).composite([{ input: await sharp(mark).resize(s, s).png().toBuffer() }]).png().toBuffer();
const icon = await on(96, 420);
await sharp(icon).resize(192, 192).png().toFile(p("src/app/icon.png"));
await sharp(await on(0, 360)).resize(180, 180).png().toFile(p("src/app/apple-icon.png"));
const sizes = [16, 32, 48];
const pngs = await Promise.all(sizes.map((s) => sharp(icon).resize(s, s, { kernel: "lanczos3" }).ensureAlpha().png().toBuffer()));
const head = Buffer.alloc(6 + 16 * sizes.length);
head.writeUInt16LE(1, 2);
head.writeUInt16LE(sizes.length, 4);
let offset = head.length;
sizes.forEach((s, i) => {
  const o = 6 + 16 * i;
  head.writeUInt8(s, o);
  head.writeUInt8(s, o + 1);
  head.writeUInt16LE(1, o + 4);
  head.writeUInt16LE(32, o + 6);
  head.writeUInt32LE(pngs[i].length, o + 8);
  head.writeUInt32LE(offset, o + 12);
  offset += pngs[i].length;
});
writeFileSync(p("src/app/favicon.ico"), Buffer.concat([head, ...pngs]));
console.log(`brand files and icons written from ${from}`);
