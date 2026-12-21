// Dev-time only: bundle MediaPipe into the extension so nothing is fetched at runtime (MV3 forbids remote code).
import { cpSync, existsSync, mkdirSync, writeFileSync, statSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const wasmSrc = resolve(root, "node_modules/@mediapipe/tasks-vision/wasm");
const wasmDst = resolve(root, "public/mediapipe/wasm");
const modelDst = resolve(root, "public/models/pose_landmarker_lite.task");
const MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task";

mkdirSync(wasmDst, { recursive: true });
for (const f of ["vision_wasm_internal.js", "vision_wasm_internal.wasm"]) {
  cpSync(resolve(wasmSrc, f), resolve(wasmDst, f));
}
console.log("copied MediaPipe wasm →", wasmDst);

if (existsSync(modelDst) && statSync(modelDst).size > 1000 && !process.argv.includes("--force")) {
  console.log("model already present →", modelDst);
} else {
  mkdirSync(resolve(root, "public/models"), { recursive: true });
  console.log("downloading pose model…");
  const res = await fetch(MODEL_URL);
  if (!res.ok) throw new Error(`model download failed: ${res.status}`);
  writeFileSync(modelDst, Buffer.from(await res.arrayBuffer()));
  console.log("saved model →", modelDst, `(${statSync(modelDst).size} bytes)`);
}
