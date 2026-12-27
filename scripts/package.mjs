// Zips dist/ for the judges: sitwise-<version>.zip, with a SitWise/ folder to load unpacked and a short how-to.
// No dependencies: a zip is just deflated files plus an index, and Node ships both deflate and crc32.

import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { crc32, deflateRawSync } from "node:zlib";

const root = resolve(import.meta.dirname, "..");
const dist = join(root, "dist");
const { version } = JSON.parse(readFileSync(join(dist, "manifest.json"), "utf8"));

const files = readdirSync(dist, { recursive: true, withFileTypes: true })
  .filter((f) => f.isFile())
  .map((f) => join(f.parentPath, f.name))
  .map((path) => ({ name: `SitWise/${path.slice(dist.length + 1).replaceAll("\\", "/")}`, data: readFileSync(path) }));

for (const need of ["manifest.json", "background.js", "mediapipe/wasm/vision_wasm_internal.wasm", "models/pose_landmarker_lite.task"]) {
  if (!files.some((f) => f.name === `SitWise/${need}`)) throw new Error(`dist/${need} is missing. Run npm run assets, then npm run build.`);
}

files.push({
  name: "READ ME FIRST.txt",
  data: Buffer.from(
    [
      "SitWise: a quiet desk companion that turns everyday posture into a living garden.",
      "",
      "1. Unzip this file.",
      "2. Open chrome://extensions and turn on Developer mode (top right).",
      "3. Click Load unpacked and choose the SitWise folder.",
      "4. Click the SitWise icon in the toolbar (look under the puzzle piece) to open the side panel.",
      "",
      "No webcam? Tap \"No webcam? Try Demo Mode\" on the first screen.",
      "",
      "Everything runs on your computer. No video is recorded or uploaded.",
      "SitWise supports everyday desk awareness. It is not a medical device.",
      "",
    ].join("\r\n"),
  ),
});

const TIME = 0, DATE = ((2026 - 1980) << 9) | (12 << 5) | 27; // fixed, so the same build gives the same zip
const body = [];
const index = [];
let offset = 0;
for (const { name, data } of files) {
  const path = Buffer.from(name);
  const packed = deflateRawSync(data, { level: 9 });
  const head = Buffer.alloc(26);
  head.writeUInt16LE(20, 0); // version needed
  head.writeUInt16LE(0x0800, 2); // UTF-8 names
  head.writeUInt16LE(8, 4); // deflate
  head.writeUInt16LE(TIME, 6);
  head.writeUInt16LE(DATE, 8);
  head.writeUInt32LE(crc32(data), 10);
  head.writeUInt32LE(packed.length, 14);
  head.writeUInt32LE(data.length, 18);
  head.writeUInt16LE(path.length, 22);
  body.push(Buffer.from("PK\x03\x04"), head, path, packed);

  const tail = Buffer.alloc(14); // comment length, disk, attributes: all zero
  tail.writeUInt32LE(offset, 10);
  index.push(Buffer.from("PK\x01\x02"), Buffer.from([20, 0]), head, tail, path);
  offset += 30 + path.length + packed.length;
}
const dir = Buffer.concat(index);
const end = Buffer.alloc(18);
end.writeUInt16LE(files.length, 4);
end.writeUInt16LE(files.length, 6);
end.writeUInt32LE(dir.length, 8);
end.writeUInt32LE(offset, 12);

const out = join(root, `sitwise-${version}.zip`);
writeFileSync(out, Buffer.concat([...body, dir, Buffer.from("PK\x05\x06"), end]));
console.log(`${out}\n${files.length} files, ${((offset + dir.length) / 1e6).toFixed(1)} MB`);
