// The playlists this browser made through the extension, kept in chrome.storage.local.
// Every context may read them, but only the service worker writes (see playlists.ts),
// so two writes never race.

export interface SavedPlaylist {
  // The extension's own id for the playlist. It exists before the playlist is on
  // y2pilot: the API can't create an empty playlist, so that waits for the first video.
  localId: string;
  // The playlist's id on y2pilot, or null until it has its first video.
  id: string | null;
  // The owner token the playlist was created with. Only requests that send it can
  // change the playlist, so losing it makes the playlist read-only for good.
  key: string;
  name: string | null;
  // The videos as of the extension's last change, to mark the ones already added.
  videoIds: string[];
  // When the playlist was last created or added to. Lists show the latest first, after
  // the default one.
  usedAt: number;
  // True for the one playlist that new videos go to. It only changes when you pick
  // another one or remove it.
  isDefault: boolean;
}

const STORAGE_KEY = "playlists";

// The default playlist comes first. When none is marked (data from before there was a
// default, or the default was removed), the one used last becomes the default.
export async function readPlaylists(): Promise<SavedPlaylist[]> {
  const stored = await chrome.storage.local.get(STORAGE_KEY);
  const playlists = stored[STORAGE_KEY];
  if (!Array.isArray(playlists)) {
    return [];
  }
  return playlists
    .filter(isSavedPlaylist)
    .toSorted(byDefaultThenRecent)
    .map((playlist, index) => ({ ...playlist, isDefault: index === 0 }));
}

export async function writePlaylists(playlists: SavedPlaylist[]): Promise<void> {
  await chrome.storage.local.set({ [STORAGE_KEY]: playlists });
}

// Calls `listener` with the new list whenever it changes. Returns the unsubscribe function.
export function onPlaylistsChange(listener: (playlists: SavedPlaylist[]) => void): () => void {
  const handle = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    if (area !== "local" || !(STORAGE_KEY in changes)) {
      return;
    }
    readPlaylists().then(listener, (error: unknown) => {
      console.error("y2pilot: could not read the playlists", error);
    });
  };
  chrome.storage.onChanged.addListener(handle);
  return () => chrome.storage.onChanged.removeListener(handle);
}

// The playlist new videos go to.
export function defaultPlaylist(playlists: SavedPlaylist[]): SavedPlaylist | null {
  return playlists.find((p) => p.isDefault) ?? null;
}

// The playlist that holds the video: the default one if it does, else the one used last.
export function playlistWith(playlists: SavedPlaylist[], videoId: string): SavedPlaylist | null {
  return playlists.find((p) => p.videoIds.includes(videoId)) ?? null;
}

export function playlistLabel(playlist: SavedPlaylist): string {
  return playlist.name?.trim() || "Untitled playlist";
}

export function videoCountLabel(playlist: SavedPlaylist): string {
  const count = playlist.videoIds.length;
  if (count === 0) {
    return "empty";
  }
  return `${count} ${count === 1 ? "video" : "videos"}`;
}

// Data saved before there was a default has no isDefault. readPlaylists fills it in.
type StoredPlaylist = Omit<SavedPlaylist, "isDefault"> & { isDefault?: boolean };

function byDefaultThenRecent(a: StoredPlaylist, b: StoredPlaylist): number {
  return Number(b.isDefault ?? false) - Number(a.isDefault ?? false) || b.usedAt - a.usedAt;
}

function isSavedPlaylist(value: unknown): value is StoredPlaylist {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const p = value as Record<string, unknown>;
  return (
    typeof p["localId"] === "string" &&
    (typeof p["id"] === "string" || p["id"] === null) &&
    typeof p["key"] === "string" &&
    (typeof p["name"] === "string" || p["name"] === null) &&
    Array.isArray(p["videoIds"]) &&
    typeof p["usedAt"] === "number"
  );
}
