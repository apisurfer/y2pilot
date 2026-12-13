import { afterEach, describe, expect, it, vi } from "vitest";

import { ApiError, createPlaylist, getPlaylist, setPlaylistVideos } from "./api.ts";
import { API_URL } from "./config.ts";

function stubFetch(status: number, body: unknown) {
  const fetch = vi.fn<typeof globalThis.fetch>(async () => Response.json(body, { status }));
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

function sentRequest(fetch: ReturnType<typeof stubFetch>) {
  const [url, init] = fetch.mock.calls[0] ?? [];
  return {
    url,
    method: init?.method,
    headers: new Headers(init?.headers),
    body: typeof init?.body === "string" ? (JSON.parse(init.body) as unknown) : undefined,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("createPlaylist", () => {
  it("posts the videos and name with the owner key and returns the new id", async () => {
    const fetch = stubFetch(200, { id: "abc123" });

    await expect(createPlaylist("key-1", ["dQw4w9WgXcQ"], "Road trip")).resolves.toBe("abc123");

    const request = sentRequest(fetch);
    expect(request.url).toBe(`${API_URL}/playlists`);
    expect(request.method).toBe("POST");
    expect(request.headers.get("X-Owner-Token")).toBe("key-1");
    expect(request.body).toEqual({ videoIds: ["dQw4w9WgXcQ"], name: "Road trip", emoji: null });
  });

  it("turns an error response into an ApiError with the API's message", async () => {
    stubFetch(400, { error: "Bad request - too many videos in a playlist. Maximum is 300" });

    const error = await createPlaylist("key-1", ["dQw4w9WgXcQ"], null).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 400,
      message: expect.stringContaining("Maximum is 300"),
    });
  });
});

describe("getPlaylist", () => {
  it("returns the videos and whether the key owns the playlist", async () => {
    const fetch = stubFetch(200, {
      id: "abc123",
      name: null,
      emoji: null,
      videoIds: ["dQw4w9WgXcQ"],
      videoTitles: [null],
      isOwner: true,
    });

    await expect(getPlaylist("abc123", "key-1")).resolves.toEqual({
      id: "abc123",
      videoIds: ["dQw4w9WgXcQ"],
      isOwner: true,
    });
    expect(sentRequest(fetch).headers.get("X-Owner-Token")).toBe("key-1");
  });
});

describe("setPlaylistVideos", () => {
  it("puts only the videos, so the API keeps the playlist's name and emoji", async () => {
    const fetch = stubFetch(200, { id: "abc123" });

    await setPlaylistVideos("abc123", "key-1", ["dQw4w9WgXcQ", "aBc-123_xYz"]);

    const request = sentRequest(fetch);
    expect(request.url).toBe(`${API_URL}/playlists/abc123`);
    expect(request.method).toBe("PUT");
    expect(request.body).toEqual({ videoIds: ["dQw4w9WgXcQ", "aBc-123_xYz"] });
  });
});
