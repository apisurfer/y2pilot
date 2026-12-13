import { sendMessage } from "../lib/messages.ts";
import {
  defaultPlaylist,
  onPlaylistsChange,
  playlistLabel,
  playlistWith,
  readPlaylists,
  type SavedPlaylist,
} from "../lib/store.ts";
import { videoIdFromUrl } from "../lib/video-id.ts";
import { h } from "./dom.ts";
import { showAdded, togglePicker } from "./picker.ts";

import styles from "./thumbnail-buttons.css?inline";

// A small "+" button in the corner of every video thumbnail on YouTube's lists: home,
// search, channels, the sidebar next to a video, Shorts shelves. A click adds the video
// to the default playlist, or starts one when there is none, and opens the picker to move
// it elsewhere. It turns into ✓ once the video is in a playlist. Clicking that only opens
// the picker.

// The player YouTube puts over a thumbnail when you hover it for a moment. It plays the
// video and lets you scrub through it.
const PREVIEW = "ytd-video-preview";
const VIDEO_LINKS = 'a[href*="/watch?v="], a[href*="/shorts/"]';
// Links to a video that hold its thumbnail image. Title links hold no image, so they get
// no button. Links inside players, like end screens, get none either.
const THUMBNAIL_LINKS = `:is(${VIDEO_LINKS}):has(img):not(${PREVIEW} *, .html5-video-player *)`;
const TAG = "y2pilot-thumbnail-button";

// Shows the button while the pointer is over its thumbnail. A shadow root can't see
// hover on the page around it, so this rule goes in the page.
const HOVER_STYLES = `a:hover > ${TAG}, ${PREVIEW}:hover > ${TAG} { opacity: 1; }`;

type State = "idle" | "busy" | "error";

interface ThumbnailButton {
  host: HTMLElement;
  button: HTMLButtonElement;
  videoId: string;
  state: State;
  error: string;
}

const buttons = new WeakMap<HTMLElement, ThumbnailButton>();
let playlists: SavedPlaylist[] = [];

readPlaylists().then(
  (saved) => {
    playlists = saved;
    renderAll();
  },
  (error: unknown) => console.error("y2pilot: could not read the playlists", error),
);
onPlaylistsChange((saved) => {
  playlists = saved;
  renderAll();
});

// Gives every thumbnail on the page its button. YouTube reuses thumbnail elements for
// other videos as you scroll and browse, so this also updates the video of buttons it
// placed before.
export function placeThumbnailButtons(): void {
  if (!document.getElementById(`${TAG}-styles`)) {
    document.head.append(h("style", { id: `${TAG}-styles` }, HOVER_STYLES));
  }
  for (const link of document.querySelectorAll<HTMLAnchorElement>(THUMBNAIL_LINKS)) {
    placeButton(link, link);
  }
  // The preview covers the thumbnail's button, so it needs its own. That one goes on the
  // preview itself: styling or filling the link inside it breaks the player's size.
  for (const preview of document.querySelectorAll<HTMLElement>(PREVIEW)) {
    const link = preview.querySelector<HTMLAnchorElement>(VIDEO_LINKS);
    if (link) {
      placeButton(preview, link);
    }
  }
}

function placeButton(parent: HTMLElement, link: HTMLAnchorElement) {
  const videoId = videoIdFromUrl(link.href);
  if (!videoId) {
    return;
  }
  const existing = parent.querySelector<HTMLElement>(`:scope > ${TAG}`);
  const thumb = (existing && buttons.get(existing)) ?? createButton(parent);
  if (thumb.videoId !== videoId) {
    thumb.videoId = videoId;
    thumb.state = "idle";
    render(thumb);
  }
}

function createButton(parent: HTMLElement): ThumbnailButton {
  const host = document.createElement(TAG);
  const root = host.attachShadow({ mode: "open" });
  const button = h("button", { type: "button" });
  root.append(h("style", {}, styles), button);

  const thumb: ThumbnailButton = { host, button, videoId: "", state: "idle", error: "" };
  buttons.set(host, thumb);

  // The button sits inside YouTube's link or preview, so the click must not reach them
  // and open the video.
  button.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    if (playlistWith(playlists, thumb.videoId)) {
      togglePicker(button, thumb.videoId);
    } else {
      void add(thumb);
    }
  });

  // The button is positioned against its parent.
  if (getComputedStyle(parent).position === "static") {
    parent.style.position = "relative";
  }
  parent.append(host);
  return thumb;
}

async function add(thumb: ThumbnailButton) {
  if (thumb.state === "busy") {
    return;
  }
  const { button, videoId } = thumb;
  const rect = button.getBoundingClientRect();
  thumb.state = "busy";
  render(thumb);
  try {
    const result = await sendMessage({ type: "addToDefault", videoId });
    thumb.state = "idle";
    showAdded(button, rect, videoId, result);
  } catch (error) {
    thumb.state = "error";
    thumb.error = error instanceof Error ? error.message : String(error);
  }
  render(thumb);
}

function renderAll() {
  for (const host of document.querySelectorAll<HTMLElement>(TAG)) {
    const thumb = buttons.get(host);
    if (thumb) {
      render(thumb);
    }
  }
}

function render(thumb: ThumbnailButton) {
  const holder = playlistWith(playlists, thumb.videoId);
  const target = defaultPlaylist(playlists);
  const { button, host } = thumb;

  host.classList.toggle("added", holder !== null);
  host.classList.toggle("error", thumb.state === "error");
  button.disabled = thumb.state === "busy";

  if (thumb.state === "busy") {
    button.textContent = "…";
    button.title = "Saving…";
  } else if (thumb.state === "error") {
    button.textContent = "!";
    button.title = `${thumb.error} Click to try again.`;
  } else if (holder) {
    button.textContent = "✓";
    button.title = `In ${playlistLabel(holder)}. Click to pick another playlist.`;
  } else {
    button.textContent = "+";
    button.title = target
      ? `Add to ${playlistLabel(target)}`
      : "Start a y2pilot playlist with this video";
  }
  button.setAttribute("aria-label", button.title);
}
