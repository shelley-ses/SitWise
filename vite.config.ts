import { defineConfig } from "vite";
import { resolve } from "node:path";

const src = resolve(import.meta.dirname, "src");

// Chrome extension build: several HTML pages plus a service worker with a fixed file name.
export default defineConfig(({ mode }) => ({
  root: src,
  publicDir: resolve(import.meta.dirname, "public"),
  base: "./",
  build: {
    outDir: resolve(import.meta.dirname, "dist"),
    emptyOutDir: true,
    sourcemap: mode === "development",
    target: "chrome120",
    rollupOptions: {
      input: {
        sidepanel: resolve(src, "sidepanel.html"),
        setup: resolve(src, "setup.html"),
        offscreen: resolve(src, "offscreen.html"), // tracking engine; keeps running when the side panel closes
        background: resolve(src, "background.ts"),
        content: resolve(src, "content.ts"), // injected on demand; must stay import-free (classic script)
      },
      output: {
        entryFileNames: (chunk) =>
          chunk.name === "background" || chunk.name === "content" ? `${chunk.name}.js` : "assets/[name]-[hash].js",
      },
    },
  },
}));
