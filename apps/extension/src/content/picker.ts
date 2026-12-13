import { playlistUrl } from "../lib/config.ts";
import { sendMessage, type Message, type Result } from "../lib/messages.ts";
import {
  onPlaylistsChange,
  playlistLabel,
  readPlaylists,
  videoCountLabel,
  type SavedPlaylist,
} from "../lib/store.ts";
import { h } from "./dom.ts";

import styles from "./picker.css?inline";
import theme from "./theme.css?inline";

// The list of playlists that opens next to a y2pilot button. The page has one, shared by
// the thumbnail buttons and the button on video pages. It opens by itself after a
// one-click add, so you can move the video out of the default playlist with one more
// click, and closes again if you leave it alone.
//
// It sits in <body>, so no YouTube container can clip it.

// How long it stays open after a one-click add when you don't point at it.
const IGNORED_MS = 4000;
// How long it shows that a pick worked.
const DONE_MS = 1500;

const host = document.createElement("y2pilot-picker");
const root = host.attachShadow({ mode: "open" });
const status = h("p", { class: "status", role: "status" });
const heading = h("p", { class: "heading" });
const list = h("ul", { class: "list" });
const nameInput = h("input", {
  type: "text",
  name: "name",
  placeholder: "New playlist name",
  "aria-label": "New playlist name",
  maxlength: "80",
});
const createButton = h("button", { type: "submit", class: "create" });
const form = h("form", { class: "new" }, nameInput, createButton);
const panel = h(
  "div",
  { class: "panel", role: "dialog", "aria-label": "Pick a y2pilot playlist" },
  status,
  heading,
  list,
  form,
);
root.append(h("style", {}, theme, styles), panel);

let playlists: SavedPlaylist[] = [];
let anchor: HTMLElement | null = null;
let videoId = "";
// The playlist the video leaves when you pick another one: the default one, or where the
// last add put it. Null when a pick only adds. Other playlists always keep the video.
let fromId: string | null = null;
let busy = false;
let closeTimer: ReturnType<typeof setTimeout> | undefined;

readPlaylists().then(update, (error: unknown) => {
  console.error("y2pilot: could not read the playlists", error);
});
onPlaylistsChange(update);

function update(saved: SavedPlaylist[]) {
  playlists = saved;
  render();
}

// Opens the picker for a video, or closes it when it is open at this button already.
export function togglePicker(button: HTMLElement, video: string): void {
  if (anchor === button) {
    closePicker();
    return;
  }
  const holder = playlists.find((p) => p.isDefault && p.videoIds.includes(video));
  open(button, button.getBoundingClientRect(), video, holder?.localId ?? null);
}

// Opens the picker after a one-click add. `rect` is where the button was when clicked:
// YouTube may have hidden it since.
export function showAdded(button: HTMLElement, rect: DOMRect, video: string, result: Result): void {
  open(button, rect, video, result.playlist?.localId ?? null);
  showResult(result, "Added to");
  closeIn(IGNORED_MS);
}

export function showError(button: HTMLElement, video: string, message: string): void {
  open(button, button.getBoundingClientRect(), video, null);
  setStatus(message, true);
}

export function closePicker(): void {
  clearTimeout(closeTimer);
  anchor?.setAttribute("aria-expanded", "false");
  anchor = null;
  host.remove();
}

function open(button: HTMLElement, rect: DOMRect, video: string, from: string | null) {
  closePicker();
  anchor = button;
  videoId = video;
  fromId = from;
  busy = false;
  nameInput.value = "";
  setStatus("");
  render();
  document.body.append(host);
  button.setAttribute("aria-expanded", "true");
  place(rect);
}

// Below the button, or above it when there is more room there.
function place(rect: DOMRect) {
  const width = panel.offsetWidth;
  const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
  const above = rect.top > window.innerHeight - rect.bottom;
  panel.style.left = `${left}px`;
  panel.style.top = above ? "" : `${rect.bottom + 8}px`;
  panel.style.bottom = above ? `${window.innerHeight - rect.top + 8}px` : "";
  panel.style.maxHeight = `${Math.min(420, (above ? rect.top : window.innerHeight - rect.bottom) - 16)}px`;
}

function closeIn(ms: number) {
  clearTimeout(closeTimer);
  closeTimer = setTimeout(closePicker, ms);
}

function setStatus(text: string, isError = false) {
  status.classList.toggle("error", isError);
  status.replaceChildren(text);
}

function showResult({ playlist, added }: Result, verb: string) {
  if (!playlist) {
    return;
  }
  setStatus(`${added ? verb : "Already in"} ${playlistLabel(playlist)}. `);
  if (playlist.id) {
    status.append(
      h("a", { href: playlistUrl(playlist.id), target: "_blank", rel: "noopener" }, "Open ↗"),
    );
  }
}

async function pick(message: Message) {
  const button = anchor;
  const verb = fromId ? "Moved to" : "Added to";
  clearTimeout(closeTimer);
  busy = true;
  setStatus("Saving…");
  render();
  let result: Result | null = null;
  let failure = "";
  try {
    result = await sendMessage(message);
  } catch (error) {
    failure = error instanceof Error ? error.message : String(error);
  }
  // The picker was closed, or opened for another video, while this was saving.
  if (anchor !== button) {
    return;
  }
  busy = false;
  if (result) {
    fromId = result.playlist?.localId ?? null;
    // A move that finds the video in the other playlist already still moves it.
    showResult({ ...result, added: result.added || verb === "Moved to" }, verb);
    closeIn(DONE_MS);
  } else {
    setStatus(failure, true);
  }
  render();
}

function render() {
  heading.textContent = fromId ? "Move it to" : "Add this video to";
  heading.hidden = playlists.length === 0;
  nameInput.disabled = busy;
  createButton.disabled = busy;
  createButton.textContent = fromId ? "Move to new" : "Add to new";
  list.replaceChildren(...playlists.map(renderPlaylist));
}

function renderPlaylist(playlist: SavedPlaylist): HTMLElement {
  const { localId } = playlist;
  const label = playlistLabel(playlist);
  const count = videoCountLabel(playlist);
  return h(
    "li",
    {},
    h(
      "button",
      {
        type: "button",
        class: "item",
        disabled: busy || localId === fromId,
        onClick: () => void pick({ type: "add", localId, videoId, fromId }),
      },
      h("span", { class: "check" }, playlist.videoIds.includes(videoId) ? "✓" : ""),
      h("span", { class: "name" }, label),
      h("span", { class: "meta" }, playlist.isDefault ? `${count} · default` : count),
    ),
    playlist.id
      ? h(
          "a",
          {
            class: "open",
            href: playlistUrl(playlist.id),
            target: "_blank",
            rel: "noopener",
            title: "Open on y2pilot",
            "aria-label": `Open ${label} on y2pilot`,
          },
          "↗",
        )
      : null,
  );
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  void pick({ type: "createWith", name: nameInput.value, videoId, fromId });
});

// Once you use the picker, it stays open until you are done.
panel.addEventListener("pointerenter", () => {
  if (!busy) {
    clearTimeout(closeTimer);
  }
});
panel.addEventListener("focusin", () => clearTimeout(closeTimer));

// Typing a name must not trigger YouTube's keyboard shortcuts.
panel.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") {
    event.stopPropagation();
  }
});
document.addEventListener("keydown", (event) => {
  if (anchor && event.key === "Escape") {
    const button = anchor;
    closePicker();
    button.focus();
  }
});
document.addEventListener("click", (event) => {
  const path = event.composedPath();
  if (anchor && !path.includes(host) && !path.includes(anchor)) {
    closePicker();
  }
});
// It is fixed to the window, so scrolling would leave it behind its button.
window.addEventListener("scroll", closePicker, { passive: true });
window.addEventListener("resize", closePicker);
