import { videoIdFromUrl } from "../lib/video-id.ts";
import { createAddButton } from "./add-button.ts";
import { closePicker } from "./picker.ts";
import { placeThumbnailButtons } from "./thumbnail-buttons.ts";

// Puts the y2pilot button on YouTube video pages and a "+" on every video thumbnail.
// YouTube is a single-page app that rebuilds parts of the page as you browse, so this
// re-checks after its navigations and DOM changes and puts the buttons back where they
// belong.

// On watch pages the button sits next to the channel's Subscribe button. Elsewhere
// (Shorts, the mobile site) it floats in the corner of the window.
const ANCHORS = ["ytd-watch-metadata #owner", "#above-the-fold #owner"];
// How long a watch page gets to render the anchor before the button floats instead.
const ANCHOR_WAIT_MS = 4000;

const button = createAddButton();
let navigatedAt = Date.now();

function place() {
  placeThumbnailButtons();
  placeWatchButton();
}

function placeWatchButton() {
  const videoId = videoIdFromUrl(location.href);
  if (!videoId) {
    button.host.remove();
    return;
  }
  button.setVideo(videoId);

  const isWatchPage = location.pathname === "/watch";
  const anchor = isWatchPage ? findAnchor() : null;
  if (anchor) {
    if (button.host.parentElement !== anchor) {
      button.setFloating(false);
      anchor.append(button.host);
    }
    return;
  }
  if (isWatchPage && Date.now() - navigatedAt < ANCHOR_WAIT_MS) {
    return;
  }
  if (button.host.parentElement !== document.body) {
    button.setFloating(true);
    document.body.append(button.host);
  }
}

function findAnchor(): Element | null {
  for (const selector of ANCHORS) {
    const anchor = document.querySelector(selector);
    if (anchor) {
      return anchor;
    }
  }
  return null;
}

let placeQueued = false;
const observer = new MutationObserver(() => {
  if (placeQueued) {
    return;
  }
  placeQueued = true;
  setTimeout(() => {
    placeQueued = false;
    place();
  }, 250);
});
// YouTube also reuses thumbnail links for other videos by changing their href.
observer.observe(document.body, {
  childList: true,
  subtree: true,
  attributes: true,
  attributeFilter: ["href"],
});

// YouTube fires this after each of its in-page navigations.
document.addEventListener("yt-navigate-finish", () => {
  navigatedAt = Date.now();
  closePicker();
  place();
  setTimeout(place, ANCHOR_WAIT_MS);
});

place();
setTimeout(place, ANCHOR_WAIT_MS);
