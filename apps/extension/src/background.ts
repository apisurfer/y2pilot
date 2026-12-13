import { handleMessages, type Message, type Result } from "./lib/messages.ts";
import {
  addToDefault,
  addVideo,
  createPlaylist,
  forgetAllPlaylists,
  forgetPlaylist,
  moveVideo,
  setDefault,
} from "./lib/playlists.ts";
import {
  onPlaylistsChange,
  playlistLabel,
  readPlaylists,
  videoCountLabel,
  type SavedPlaylist,
} from "./lib/store.ts";
import { videoIdFromUrl } from "./lib/video-id.ts";

// The service worker. It makes every change to the playlists, for the popup and the
// YouTube button, and runs the "Add to y2pilot playlist" menu on YouTube links.

handleMessages(handle);

async function handle(message: Message): Promise<Result> {
  switch (message.type) {
    case "create":
      return { playlist: await createPlaylist(message.name), added: false };
    case "createWith": {
      const playlist = await createPlaylist(message.name);
      return handle({ ...message, type: "add", localId: playlist.localId });
    }
    case "add":
      return message.fromId
        ? moveVideo(message.fromId, message.localId, message.videoId)
        : addVideo(message.localId, message.videoId);
    case "addToDefault":
      return addToDefault(message.videoId);
    case "setDefault":
      return { playlist: await setDefault(message.localId), added: false };
    case "forget":
      await forgetPlaylist(message.localId);
      return { playlist: null, added: false };
    case "forgetAll":
      await forgetAllPlaylists();
      return { playlist: null, added: false };
  }
}

// --- Right-click menu on links to YouTube videos, on any site ---

const MENU_ROOT = "y2pilot";
const MENU_NEW = "y2pilot:new";
const MENU_ADD = "y2pilot:add:";
const MENU_MAX_PLAYLISTS = 15;
const VIDEO_LINKS = [
  "https://www.youtube.com/watch*",
  "https://m.youtube.com/watch*",
  "https://music.youtube.com/watch*",
  "https://www.youtube.com/shorts/*",
  "https://youtu.be/*",
];

let menuUpdate: Promise<void> = Promise.resolve();

// Rebuilds the menu from scratch. Runs one rebuild at a time, so ids never clash.
function updateMenu(playlists: SavedPlaylist[]): void {
  menuUpdate = menuUpdate
    .then(() => buildMenu(playlists))
    .catch((error: unknown) => {
      console.error("y2pilot: could not build the link menu", error);
    });
}

async function buildMenu(playlists: SavedPlaylist[]): Promise<void> {
  await chrome.contextMenus.removeAll();
  const item = (props: chrome.contextMenus.CreateProperties) =>
    chrome.contextMenus.create({ contexts: ["link"], targetUrlPatterns: VIDEO_LINKS, ...props });

  item({ id: MENU_ROOT, title: "Add to y2pilot playlist" });
  for (const playlist of playlists.slice(0, MENU_MAX_PLAYLISTS)) {
    const isDefault = playlist.isDefault ? ", default" : "";
    item({
      id: `${MENU_ADD}${playlist.localId}`,
      parentId: MENU_ROOT,
      title: `${playlistLabel(playlist)} (${videoCountLabel(playlist)}${isDefault})`,
    });
  }
  if (playlists.length > 0) {
    item({ id: "y2pilot:separator", parentId: MENU_ROOT, type: "separator" });
  }
  item({ id: MENU_NEW, parentId: MENU_ROOT, title: "New playlist" });
}

const refreshMenu = () => {
  readPlaylists().then(updateMenu, (error: unknown) => {
    console.error("y2pilot: could not read the playlists", error);
  });
};
chrome.runtime.onInstalled.addListener(refreshMenu);
chrome.runtime.onStartup.addListener(refreshMenu);
onPlaylistsChange(updateMenu);

chrome.contextMenus.onClicked.addListener((info) => {
  const videoId = info.linkUrl ? videoIdFromUrl(info.linkUrl) : null;
  const menuId = String(info.menuItemId);
  if (!videoId) {
    return;
  }
  if (menuId === MENU_NEW) {
    void showOutcome(handle({ type: "createWith", name: null, videoId, fromId: null }));
  } else if (menuId.startsWith(MENU_ADD)) {
    const localId = menuId.slice(MENU_ADD.length);
    void showOutcome(handle({ type: "add", localId, videoId, fromId: null }));
  }
});

// The menu has no UI of its own, so the toolbar icon's badge shows how the add went.
async function showOutcome(task: Promise<Result>): Promise<void> {
  try {
    const { playlist, added } = await task;
    const label = playlist ? playlistLabel(playlist) : "the playlist";
    await setBadge("✓", "#1a7f37", added ? `Added to ${label}` : `Already in ${label}`);
  } catch (error) {
    await setBadge("!", "#cf222e", error instanceof Error ? error.message : String(error));
  }
  setTimeout(() => void setBadge("", null, "y2pilot"), 4000);
}

async function setBadge(text: string, color: string | null, title: string): Promise<void> {
  await chrome.action.setBadgeText({ text });
  if (color) {
    await chrome.action.setBadgeBackgroundColor({ color });
  }
  await chrome.action.setTitle({ title });
}
