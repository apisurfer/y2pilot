import { sendMessage } from "../lib/messages.ts";
import {
  defaultPlaylist,
  onPlaylistsChange,
  playlistLabel,
  playlistWith,
  readPlaylists,
  type SavedPlaylist,
} from "../lib/store.ts";
import { h } from "./dom.ts";
import { closePicker, showAdded, showError, togglePicker } from "./picker.ts";

import styles from "./add-button.css?inline";
import theme from "./theme.css?inline";

// The "y2pilot" button on YouTube video pages. A click adds the video to the default
// playlist, or starts one when there is none, and opens the picker to move it elsewhere.
// When the video is in a playlist already, a click only opens the picker. So does the
// arrow next to it.
//
// It lives in a shadow root, so YouTube's styles and ours stay apart.

export interface AddButton {
  host: HTMLElement;
  setVideo(videoId: string): void;
  // Floating: pinned to the corner of the window, for pages with no spot for it.
  setFloating(floating: boolean): void;
}

export function createAddButton(): AddButton {
  const host = document.createElement("y2pilot-add-button");
  const root = host.attachShadow({ mode: "open" });
  const add = h("button", { type: "button", class: "add" });
  const trigger = h(
    "button",
    {
      type: "button",
      class: "trigger",
      "aria-haspopup": "dialog",
      "aria-expanded": "false",
      "aria-label": "Pick a y2pilot playlist",
      title: "Pick a playlist or start a new one",
    },
    "▾",
  );
  root.append(h("style", {}, theme, styles), h("div", { class: "group" }, add, trigger));

  let videoId = "";
  let playlists: SavedPlaylist[] = [];
  let busy = false;

  readPlaylists().then(update, (error: unknown) => {
    console.error("y2pilot: could not read the playlists", error);
  });
  onPlaylistsChange(update);

  function update(saved: SavedPlaylist[]) {
    playlists = saved;
    render();
  }

  add.addEventListener("click", () => {
    if (playlistWith(playlists, videoId)) {
      togglePicker(trigger, videoId);
    } else {
      void addToDefault();
    }
  });
  trigger.addEventListener("click", () => togglePicker(trigger, videoId));

  async function addToDefault() {
    const video = videoId;
    busy = true;
    render();
    try {
      const result = await sendMessage({ type: "addToDefault", videoId: video });
      if (video === videoId) {
        showAdded(trigger, trigger.getBoundingClientRect(), video, result);
      }
    } catch (error) {
      if (video === videoId) {
        showError(trigger, video, error instanceof Error ? error.message : String(error));
      }
    }
    busy = false;
    render();
  }

  function render() {
    const holder = playlistWith(playlists, videoId);
    const shown = holder ?? defaultPlaylist(playlists);
    add.disabled = busy;
    add.replaceChildren(
      h("span", { class: "icon", "aria-hidden": "true" }, busy ? "…" : holder ? "✓" : "+"),
      "y2pilot",
    );
    if (shown) {
      add.append(h("span", { class: "target" }, playlistLabel(shown)));
    }
    add.title = holder
      ? `In ${playlistLabel(holder)}. Click to pick another playlist.`
      : shown
        ? `Add to ${playlistLabel(shown)}`
        : "Start a y2pilot playlist with this video";
  }

  return {
    host,
    setVideo(next) {
      if (next === videoId) {
        return;
      }
      videoId = next;
      closePicker();
      render();
    },
    setFloating(floating) {
      host.classList.toggle("floating", floating);
    },
  };
}
