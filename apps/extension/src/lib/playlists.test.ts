import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { API_URL } from "./config.ts";
import {
  addToDefault,
  addVideo,
  createPlaylist,
  forgetAllPlaylists,
  forgetPlaylist,
  moveVideo,
  setDefault,
} from "./playlists.ts";
import { defaultPlaylist, readPlaylists, writePlaylists, type SavedPlaylist } from "./store.ts";

// An in-memory chrome.storage.local, enough for store.ts.
function stubChromeStorage() {
  const data: Record<string, unknown> = {};
  vi.stubGlobal("chrome", {
    storage: {
      local: {
        get: async (key: string) => (key in data ? { [key]: structuredClone(data[key]) } : {}),
        set: async (items: Record<string, unknown>) => {
          Object.assign(data, structuredClone(items));
        },
      },
    },
  });
}

// A fake y2pilot API with one playlist on it, owned by `ownerKey`.
function stubApi(remote: { id: string; videoIds: string[]; ownerKey: string }) {
  const fetch = vi.fn<typeof globalThis.fetch>(async (input, init) => {
    const url = input instanceof Request ? input.url : input.toString();
    const key = new Headers(init?.headers).get("X-Owner-Token");
    const body =
      typeof init?.body === "string" ? (JSON.parse(init.body) as { videoIds: string[] }) : null;

    if (init?.method === "POST" && url === `${API_URL}/playlists`) {
      remote.id = "new-id";
      remote.videoIds = body?.videoIds ?? [];
      remote.ownerKey = key ?? "";
      return Response.json({ id: remote.id });
    }
    if (url !== `${API_URL}/playlists/${remote.id}`) {
      return Response.json({ error: "Playlist not found." }, { status: 404 });
    }
    if (init?.method === "PUT") {
      if (key !== remote.ownerKey) {
        return Response.json({ error: "You do not own this playlist." }, { status: 403 });
      }
      remote.videoIds = body?.videoIds ?? [];
      return Response.json({ id: remote.id });
    }
    return Response.json({
      id: remote.id,
      videoIds: remote.videoIds,
      isOwner: key === remote.ownerKey,
    });
  });
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

function saved(overrides: Partial<SavedPlaylist> = {}): SavedPlaylist {
  return {
    localId: "local-1",
    id: "abc123",
    key: "key-1",
    name: "Road trip",
    videoIds: ["aaaaaaaaaaa"],
    usedAt: 1,
    isDefault: false,
    ...overrides,
  };
}

beforeEach(() => {
  stubChromeStorage();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("createPlaylist", () => {
  it("saves an empty playlist with its own key, not yet on y2pilot", async () => {
    const fetch = stubApi({ id: "", videoIds: [], ownerKey: "" });

    const playlist = await createPlaylist("  Road trip  ");

    expect(playlist).toMatchObject({ id: null, name: "Road trip", videoIds: [] });
    expect(playlist.key).not.toBe("");
    expect(await readPlaylists()).toEqual([playlist]);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("saves a blank name as no name", async () => {
    expect((await createPlaylist("   ")).name).toBeNull();
  });
});

describe("addVideo", () => {
  it("creates the playlist on y2pilot with its first video and key", async () => {
    const remote = { id: "", videoIds: [] as string[], ownerKey: "" };
    stubApi(remote);
    const draft = await createPlaylist("Road trip");

    const result = await addVideo(draft.localId, "bbbbbbbbbbb");

    expect(result.added).toBe(true);
    expect(result.playlist).toMatchObject({ id: "new-id", videoIds: ["bbbbbbbbbbb"] });
    expect(remote).toEqual({ id: "new-id", videoIds: ["bbbbbbbbbbb"], ownerKey: draft.key });
    expect(await readPlaylists()).toEqual([result.playlist]);
  });

  it("appends the video to what y2pilot has now", async () => {
    // Someone with the key added a video since the extension last looked.
    const remote = { id: "abc123", videoIds: ["aaaaaaaaaaa", "ccccccccccc"], ownerKey: "key-1" };
    stubApi(remote);
    await writePlaylists([saved()]);

    const result = await addVideo("local-1", "bbbbbbbbbbb");

    expect(result.added).toBe(true);
    expect(remote.videoIds).toEqual(["aaaaaaaaaaa", "ccccccccccc", "bbbbbbbbbbb"]);
    expect((await readPlaylists())[0]?.videoIds).toEqual(remote.videoIds);
  });

  it("leaves the playlist alone when the video is in it already", async () => {
    const fetch = stubApi({ id: "abc123", videoIds: ["aaaaaaaaaaa"], ownerKey: "key-1" });
    await writePlaylists([saved()]);

    const result = await addVideo("local-1", "aaaaaaaaaaa");

    expect(result.added).toBe(false);
    expect(fetch.mock.calls.map(([, init]) => init?.method)).toEqual(["GET"]);
  });

  it("refuses when y2pilot doesn't accept the saved key", async () => {
    stubApi({ id: "abc123", videoIds: ["aaaaaaaaaaa"], ownerKey: "someone-else" });
    await writePlaylists([saved()]);

    await expect(addVideo("local-1", "bbbbbbbbbbb")).rejects.toThrow("doesn't accept");
  });

  it("refuses when the playlist is full", async () => {
    const full = Array.from({ length: 300 }, (_, i) => `video${String(i).padStart(6, "0")}`);
    stubApi({ id: "abc123", videoIds: full, ownerKey: "key-1" });
    await writePlaylists([saved()]);

    await expect(addVideo("local-1", "bbbbbbbbbbb")).rejects.toThrow("up to 300 videos");
  });

  it("keeps both videos when two adds run at once", async () => {
    const remote = { id: "abc123", videoIds: ["aaaaaaaaaaa"], ownerKey: "key-1" };
    stubApi(remote);
    await writePlaylists([saved()]);

    await Promise.all([addVideo("local-1", "bbbbbbbbbbb"), addVideo("local-1", "ccccccccccc")]);

    expect(remote.videoIds).toEqual(["aaaaaaaaaaa", "bbbbbbbbbbb", "ccccccccccc"]);
  });
});

describe("addToDefault", () => {
  it("adds to the default playlist, even when another was used later", async () => {
    const remote = { id: "abc123", videoIds: ["aaaaaaaaaaa"], ownerKey: "key-1" };
    stubApi(remote);
    await writePlaylists([
      saved({ localId: "default", usedAt: 1, isDefault: true }),
      saved({ localId: "latest", id: "other", key: "key-2", usedAt: 2 }),
    ]);

    const result = await addToDefault("bbbbbbbbbbb");

    expect(result.playlist.localId).toBe("default");
    expect(remote.videoIds).toEqual(["aaaaaaaaaaa", "bbbbbbbbbbb"]);
  });

  it("starts a playlist when there is none, and only one for two quick adds", async () => {
    const remote = { id: "", videoIds: [] as string[], ownerKey: "" };
    stubApi(remote);

    await Promise.all([addToDefault("bbbbbbbbbbb"), addToDefault("ccccccccccc")]);

    const playlists = await readPlaylists();
    expect(playlists).toHaveLength(1);
    expect(playlists[0]).toMatchObject({ id: "new-id", name: null });
    expect(remote.videoIds).toEqual(["bbbbbbbbbbb", "ccccccccccc"]);
  });
});

describe("the default playlist", () => {
  it("is the one used last in data saved before there was a default", async () => {
    const { isDefault: _, ...old } = saved();
    await chrome.storage.local.set({
      playlists: [old, { ...old, localId: "local-2", usedAt: 2 }],
    });

    expect((await readPlaylists()).map((p) => [p.localId, p.isDefault])).toEqual([
      ["local-2", true],
      ["local-1", false],
    ]);
  });

  it("stays the same when you start a playlist or add to another one", async () => {
    stubApi({ id: "", videoIds: [], ownerKey: "" });
    const first = await createPlaylist("First");
    const second = await createPlaylist("Second");
    await addVideo(second.localId, "bbbbbbbbbbb");

    expect(defaultPlaylist(await readPlaylists())?.localId).toBe(first.localId);
  });

  it("changes with setDefault", async () => {
    await writePlaylists([saved({ isDefault: true }), saved({ localId: "local-2" })]);

    await setDefault("local-2");

    const playlists = await readPlaylists();
    expect(playlists.filter((p) => p.isDefault).map((p) => p.localId)).toEqual(["local-2"]);
  });

  it("passes to the playlist used last when it is removed", async () => {
    await writePlaylists([
      saved({ isDefault: true, usedAt: 9 }),
      saved({ localId: "local-2", usedAt: 2 }),
      saved({ localId: "local-3", usedAt: 3 }),
    ]);

    await forgetPlaylist("local-1");

    expect(defaultPlaylist(await readPlaylists())?.localId).toBe("local-3");
  });
});

describe("moveVideo", () => {
  it("adds the video to one playlist and takes it out of the other", async () => {
    const remote = { id: "abc123", videoIds: ["aaaaaaaaaaa", "bbbbbbbbbbb"], ownerKey: "key-1" };
    stubApi(remote);
    await writePlaylists([
      saved({ videoIds: remote.videoIds, isDefault: true }),
      saved({ localId: "local-2", id: "abc123" }),
    ]);

    // Both saved playlists share the fake API's only playlist, so the target holds the
    // video already and only the removal changes it.
    const result = await moveVideo("local-1", "local-2", "bbbbbbbbbbb");

    expect(result.playlist.localId).toBe("local-2");
    expect(remote.videoIds).toEqual(["aaaaaaaaaaa"]);
    expect(defaultPlaylist(await readPlaylists())).toMatchObject({
      localId: "local-1",
      videoIds: ["aaaaaaaaaaa"],
    });
  });

  it("turns a playlist that lost its only video back into an empty one", async () => {
    stubApi({ id: "abc123", videoIds: ["aaaaaaaaaaa"], ownerKey: "key-1" });
    await writePlaylists([saved({ isDefault: true }), saved({ localId: "local-2" })]);

    await moveVideo("local-1", "local-2", "aaaaaaaaaaa");

    expect(defaultPlaylist(await readPlaylists())).toMatchObject({ id: null, videoIds: [] });
  });

  it("leaves the video where it was when the add fails", async () => {
    const fetch = stubApi({ id: "abc123", videoIds: ["aaaaaaaaaaa"], ownerKey: "key-1" });
    await writePlaylists([saved({ isDefault: true }), saved({ localId: "local-2", id: "gone" })]);

    await expect(moveVideo("local-1", "local-2", "aaaaaaaaaaa")).rejects.toThrow("not found");

    expect(fetch.mock.calls.map(([, init]) => init?.method)).toEqual(["GET"]);
    expect(defaultPlaylist(await readPlaylists())?.videoIds).toEqual(["aaaaaaaaaaa"]);
  });
});

describe("forgetAllPlaylists", () => {
  it("removes every playlist from the extension", async () => {
    await writePlaylists([saved(), saved({ localId: "local-2", usedAt: 2 })]);

    await forgetAllPlaylists();

    expect(await readPlaylists()).toEqual([]);
  });
});

describe("forgetPlaylist", () => {
  it("removes the playlist and its key from the extension", async () => {
    await writePlaylists([saved(), saved({ localId: "local-2", usedAt: 2 })]);

    await forgetPlaylist("local-1");

    expect((await readPlaylists()).map((p) => p.localId)).toEqual(["local-2"]);
  });
});
