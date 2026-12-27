import { cpSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig } from "vite";

const root = import.meta.dirname;
const webRoot = resolve(root, "src/web");
const outDir = resolve(root, "dist-web");

function copyWebStatic() {
  return {
    name: "sitwise-web-static",
    closeBundle() {
      mkdirSync(resolve(outDir, "icons"), { recursive: true });
      mkdirSync(resolve(outDir, "hugo"), { recursive: true });
      cpSync(resolve(root, "public/icons"), resolve(outDir, "icons"), { recursive: true });
      cpSync(resolve(root, "public/hugo/hugo.png"), resolve(outDir, "hugo/hugo.png"));
      // The panel page runs the real pose tracker, so it needs the model files (loaded only when the camera starts).
      for (const dir of ["mediapipe", "models"]) cpSync(resolve(root, "public", dir), resolve(outDir, dir), { recursive: true });
      const { version } = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8")) as { version: string };
      const zip = resolve(root, `sitwise-${version}.zip`);
      if (existsSync(zip)) cpSync(zip, resolve(outDir, `sitwise-${version}.zip`));
    },
  };
}

export default defineConfig({
  root: webRoot,
  publicDir: false,
  base: "./",
  plugins: [copyWebStatic()],
  build: {
    outDir,
    emptyOutDir: true,
    target: "es2022",
    rollupOptions: {
      input: {
        index: resolve(webRoot, "index.html"),
        demo: resolve(webRoot, "demo.html"),
        privacy: resolve(webRoot, "privacy.html"),
      },
    },
  },
});
