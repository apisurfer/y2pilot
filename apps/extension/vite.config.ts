import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

import { manifest } from "./manifest.ts";

// Builds the popup and the service worker into dist/, plus manifest.json and the icons
// from public/. The content script has its own build: vite.content.config.ts.
// `make build` runs both and clears dist/ first, so neither build empties it.

function writeManifest(): Plugin {
  return {
    name: "y2pilot-manifest",
    generateBundle() {
      this.emitFile({
        type: "asset",
        fileName: "manifest.json",
        source: `${JSON.stringify(manifest, null, 2)}\n`,
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), writeManifest()],
  build: {
    outDir: "dist",
    emptyOutDir: false,
    // Extensions load from disk: readable output costs nothing and helps when debugging
    // a reviewer's report from the Chrome Web Store.
    minify: false,
    rolldownOptions: {
      input: { popup: "popup.html", background: "src/background.ts" },
      output: {
        // The manifest points at background.js by name.
        entryFileNames: "[name].js",
        chunkFileNames: "chunks/[name]-[hash].js",
        assetFileNames: "assets/[name]-[hash][extname]",
      },
    },
  },
});
