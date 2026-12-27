// LEGACY: draws the old placeholder icon (a green tile with owl eyes). The real icons now come from Hugo's art:
// run `python scripts/make-hugo.py`. This script only runs with --legacy, so it can't overwrite them by accident.
if (!process.argv.includes("--legacy")) {
  console.log("Icons now come from art/hugo-source.png: run `python scripts/make-hugo.py`. (Pass --legacy to draw the old ones.)");
  process.exit(0);
}
import { writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { deflateSync } from "node:zlib";

const out = resolve(import.meta.dirname, "../public/icons");
mkdirSync(out, { recursive: true });

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
};

function draw(size) {
  const S = 64; // supersample: design on a 64-unit grid, 4x4 samples per pixel
  const ss = 4;
  const px = Buffer.alloc(size * size * 4);
  const shade = (x, y) => {
    // x, y in 0..64
    const r = 14, m = 2;
    const cx = Math.min(Math.max(x, m + r), S - m - r), cy = Math.min(Math.max(y, m + r), S - m - r);
    const inTile = (x - cx) ** 2 + (y - cy) ** 2 <= r * r && x >= m && x <= S - m && y >= m && y <= S - m;
    if (!inTile) return null;
    const edge = (x - cx) ** 2 + (y - cy) ** 2 >= (r - 3) ** 2 || x < m + 3 || x > S - m - 3 || y < m + 3 || y > S - m - 3;
    if (edge && !(x > m + 3 && x < S - m - 3 && y > m + 3 && y < S - m - 3)) return [59, 47, 40];
    for (const ex of [23, 41]) {
      const d = (x - ex) ** 2 + (y - 28) ** 2;
      if (d <= 4.5 ** 2) return [59, 47, 40]; // pupil
      if (d <= 10 ** 2) return [255, 250, 240]; // eye white
      if (d <= 12 ** 2) return [59, 47, 40]; // eye ring
    }
    // beak
    if (y >= 38 && y <= 46 && Math.abs(x - 32) <= (46 - y) * 0.6) return [245, 194, 66];
    return [126, 196, 140];
  };
  for (let py = 0; py < size; py++)
    for (let pxl = 0; pxl < size; pxl++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < ss; sy++)
        for (let sx = 0; sx < ss; sx++) {
          const c = shade(((pxl + (sx + 0.5) / ss) / size) * S, ((py + (sy + 0.5) / ss) / size) * S);
          if (c) { r += c[0]; g += c[1]; b += c[2]; a++; }
        }
      const i = (py * size + pxl) * 4;
      if (a) { px[i] = r / a; px[i + 1] = g / a; px[i + 2] = b / a; }
      px[i + 3] = (a / (ss * ss)) * 255;
    }
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) px.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0)),
  ]);
}

for (const s of [16, 32, 48, 128]) writeFileSync(resolve(out, `icon${s}.png`), draw(s));
console.log("icons written →", out);
