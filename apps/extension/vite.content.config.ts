import { defineConfig } from "vite";

// The content script on YouTube pages. Chrome runs content scripts as classic scripts,
// which can't import modules, so it builds into one self-contained file: dist/content.js.
export default defineConfig({
  publicDir: false,
  build: {
    outDir: "dist",
    emptyOutDir: false,
    minify: false,
    lib: {
      entry: "src/content/index.ts",
      formats: ["iife"],
      name: "y2pilotContent",
      fileName: () => "content.js",
    },
  },
});
