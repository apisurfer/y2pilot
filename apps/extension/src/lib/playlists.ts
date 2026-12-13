import * as api from "./api.ts";
import {
  defaultPlaylist,
  playlistLabel,
  readPlaylists,
  writePlaylists,
  type SavedPlaylist,
} from "./store.ts";

// Changes to the saved playlists, on y2pilot and in storage. Only the service worker
// calls these. They run one at a time, so two quick adds can't overwrite each other.
//
// New videos go to the default playlist. Only setDefault changes which one that is, plus
// removing the default, which hands the role to the playlist used last (see store.ts).

export interface AddResult {
  playlist: SavedPlaylist;
  // False when the video was in the playlist already.
  added: boolean;
}

let queue: Promise<unknown> = Promise.resolve();

function oneAtATime<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(task, task);
  queue = run.catch(() => undefined);
  return run;
}

// Saves a new, empty playlist with a fresh key. It reaches y2pilot with its first video.
export function createPlaylist(name: string | null): Promise<SavedPlaylist> {
  return oneAtATime(async () => {
    const playlists = await readPlaylists();
    const playlist = newPlaylist(name, playlists.length === 0);
    await writePlaylists([playlist, ...playlists]);
    return playlist;
  });
}

export function addVideo(localId: string, videoId: string): Promise<AddResult> {
  return oneAtATime(async () => {
    const playlists = await readPlaylists();
    return addAndSave(playlists, find(playlists, localId), videoId);
  });
}

// Adds the video to one playlist, then takes it out of the other. In that order, a
// failure halfway leaves the video in both playlists, not in neither.
export function moveVideo(fromId: string, toId: string, videoId: string): Promise<AddResult> {
  return oneAtATime(async () => {
    const before = await readPlaylists();
    const result = await addAndSave(before, find(before, toId), videoId);
    if (fromId === toId) {
      return result;
    }
    const playlists = await readPlaylists();
    const from = playlists.find((p) => p.localId === fromId);
    if (!from) {
      return result;
    }
    try {
      const updated = await removeFromY2pilot(from, videoId);
      await writePlaylists(playlists.map((p) => (p.localId === fromId ? updated : p)));
    } catch (error) {
      throw new Error(
        `Added to ${playlistLabel(result.playlist)}, but it's still in ${playlistLabel(from)} too. Try again.`,
        { cause: error },
      );
    }
    return result;
  });
}

// Adds the video to the default playlist, or to a new one when there is none.
export function addToDefault(videoId: string): Promise<AddResult> {
  return oneAtATime(async () => {
    const playlists = await readPlaylists();
    const playlist = defaultPlaylist(playlists);
    if (playlist) {
      return addAndSave(playlists, playlist, videoId);
    }
    const first = newPlaylist(null, true);
    return addAndSave([first], first, videoId);
  });
}

// Makes new videos go to this playlist.
export function setDefault(localId: string): Promise<SavedPlaylist> {
  return oneAtATime(async () => {
    const playlists = await readPlaylists();
    const playlist = { ...find(playlists, localId), isDefault: true };
    await writePlaylists(
      playlists.map((p) => (p.localId === localId ? playlist : { ...p, isDefault: false })),
    );
    return playlist;
  });
}

// Removes the playlist and its key from the extension. It stays on y2pilot, read-only.
export function forgetPlaylist(localId: string): Promise<void> {
  return oneAtATime(async () => {
    const playlists = await readPlaylists();
    await writePlaylists(playlists.filter((p) => p.localId !== localId));
  });
}

// Removes every playlist from the extension, like forgetPlaylist does for one.
export function forgetAllPlaylists(): Promise<void> {
  return oneAtATime(() => writePlaylists([]));
}

function find(playlists: SavedPlaylist[], localId: string): SavedPlaylist {
  const playlist = playlists.find((p) => p.localId === localId);
  if (!playlist) {
    throw new Error("That playlist isn't in the extension any more.");
  }
  return playlist;
}

function newPlaylist(name: string | null, isDefault: boolean): SavedPlaylist {
  return {
    localId: crypto.randomUUID(),
    id: null,
    key: crypto.randomUUID(),
    name: name?.trim() || null,
    videoIds: [],
    usedAt: Date.now(),
    isDefault,
  };
}

// Adds the video on y2pilot, then saves the updated playlist into `playlists`, which
// may not hold it yet.
async function addAndSave(
  playlists: SavedPlaylist[],
  playlist: SavedPlaylist,
  videoId: string,
): Promise<AddResult> {
  const result = await addToY2pilot(playlist, videoId);
  const others = playlists.filter((p) => p.localId !== playlist.localId);
  await writePlaylists([result.playlist, ...others]);
  return result;
}

async function addToY2pilot(playlist: SavedPlaylist, videoId: string): Promise<AddResult> {
  const usedAt = Date.now();

  if (playlist.id === null) {
    const id = await api.createPlaylist(playlist.key, [videoId], playlist.name);
    return { playlist: { ...playlist, id, videoIds: [videoId], usedAt }, added: true };
  }

  // The API only replaces the whole list, so start from what y2pilot has now.
  const remote = await api.getPlaylist(playlist.id, playlist.key);
  if (remote.videoIds.includes(videoId)) {
    return { playlist: { ...playlist, videoIds: remote.videoIds, usedAt }, added: false };
  }
  if (!remote.isOwner) {
    throw new Error(
      `y2pilot doesn't accept this extension's key for "${playlistLabel(playlist)}".`,
    );
  }
  if (remote.videoIds.length >= api.MAX_VIDEOS) {
    throw new Error(
      `"${playlistLabel(playlist)}" is full: a playlist holds up to ${api.MAX_VIDEOS} videos.`,
    );
  }

  const videoIds = [...remote.videoIds, videoId];
  await api.setPlaylistVideos(playlist.id, playlist.key, videoIds);
  return { playlist: { ...playlist, videoIds, usedAt }, added: true };
}

async function removeFromY2pilot(playlist: SavedPlaylist, videoId: string): Promise<SavedPlaylist> {
  if (playlist.id === null) {
    return playlist;
  }
  const remote = await api.getPlaylist(playlist.id, playlist.key);
  const videoIds = remote.videoIds.filter((id) => id !== videoId);
  if (videoIds.length === 0) {
    // The API can't store an empty playlist. The extension lets go of the one on y2pilot,
    // and the next video creates a new one there.
    return { ...playlist, id: null, videoIds };
  }
  if (videoIds.length < remote.videoIds.length) {
    await api.setPlaylistVideos(playlist.id, playlist.key, videoIds);
  }
  return { ...playlist, videoIds };
}
