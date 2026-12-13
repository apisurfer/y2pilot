import pkg from "./package.json" with { type: "json" };

// The extension's manifest. vite.config.ts writes it to dist/manifest.json, so the
// version follows package.json.
//
// No host permissions: the API answers any origin (CORS *), and the content script
// declares its own YouTube pages below.
const YOUTUBE_PAGES = ["https://www.youtube.com/*", "https://m.youtube.com/*"];

const icons = {
  "16": "icons/icon-16.png",
  "32": "icons/icon-32.png",
  "48": "icons/icon-48.png",
  "128": "icons/icon-128.png",
};

export const manifest: chrome.runtime.ManifestV3 = {
  manifest_version: 3,
  name: "y2pilot",
  version: pkg.version,
  description: "Add YouTube videos to your y2pilot playlists and play them on y2pilot.com.",
  icons,
  action: { default_popup: "popup.html", default_icon: icons, default_title: "y2pilot" },
  background: { service_worker: "background.js", type: "module" },
  content_scripts: [{ matches: YOUTUBE_PAGES, js: ["content.js"], run_at: "document_idle" }],
  permissions: ["storage", "contextMenus"],
};
