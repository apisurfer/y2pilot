import { API_URL } from "./config.ts";

// Client for the playlist endpoints of the y2pilot API (apps/worker). The API knows no
// accounts: whoever created a playlist with an X-Owner-Token key can edit it by sending
// the same key. The extension keeps one key per playlist (see store.ts).

// The API rejects playlists with more videos than this.
export const MAX_VIDEOS = 300;

export interface RemotePlaylist {
  id: string;
  videoIds: string[];
  // True when the key sent with the request is the one the playlist was created with.
  isOwner: boolean;
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export async function createPlaylist(
  key: string,
  videoIds: string[],
  name: string | null,
): Promise<string> {
  const body = await request("/playlists", key, {
    method: "POST",
    body: JSON.stringify({ videoIds, name, emoji: null }),
  });
  const id = isRecord(body) ? body["id"] : undefined;
  if (typeof id !== "string") {
    throw new ApiError("The y2pilot API created the playlist but sent no id.", 200);
  }
  return id;
}

export async function getPlaylist(id: string, key: string): Promise<RemotePlaylist> {
  const body = await request(`/playlists/${encodeURIComponent(id)}`, key, { method: "GET" });
  if (!isRecord(body) || !Array.isArray(body["videoIds"])) {
    throw new ApiError("The y2pilot API sent a playlist in an unexpected shape.", 200);
  }
  return {
    id,
    videoIds: body["videoIds"].filter((v): v is string => typeof v === "string"),
    isOwner: body["isOwner"] === true,
  };
}

// Replaces the playlist's videos. Name and emoji are left out of the body, which tells
// the API to keep them as they are.
export async function setPlaylistVideos(
  id: string,
  key: string,
  videoIds: string[],
): Promise<void> {
  await request(`/playlists/${encodeURIComponent(id)}`, key, {
    method: "PUT",
    body: JSON.stringify({ videoIds }),
  });
}

async function request(path: string, key: string, init: RequestInit): Promise<unknown> {
  const response = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", "X-Owner-Token": key },
  });
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message = isRecord(body) && typeof body["error"] === "string" ? body["error"] : null;
    throw new ApiError(
      message ?? `The y2pilot API answered with status ${response.status}.`,
      response.status,
    );
  }
  return body;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
