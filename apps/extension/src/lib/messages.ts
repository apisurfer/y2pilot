import type { SavedPlaylist } from "./store.ts";

// How the popup and the YouTube page ask the service worker to change playlists.

export type Message =
  // A new playlist.
  | { type: "create"; name: string | null }
  // A new playlist with the video in it. `fromId` works as in "add".
  | { type: "createWith"; name: string | null; videoId: string; fromId: string | null }
  // Adds the video to the playlist. With a `fromId`, also takes it out of that playlist.
  | { type: "add"; localId: string; videoId: string; fromId: string | null }
  // Adds to the default playlist, or to a new one when there is none.
  | { type: "addToDefault"; videoId: string }
  | { type: "setDefault"; localId: string }
  | { type: "forget"; localId: string }
  | { type: "forgetAll" };

export interface Result {
  playlist: SavedPlaylist | null;
  // True when a video went into the playlist; false when it was there already.
  added: boolean;
}

type Reply = ({ ok: true } & Result) | { ok: false; error: string };

export async function sendMessage(message: Message): Promise<Result> {
  let reply: Reply | undefined;
  try {
    reply = await chrome.runtime.sendMessage<Message, Reply | undefined>(message);
  } catch (error) {
    // Chrome cuts open pages off from an extension that was updated or reloaded.
    throw new Error("The y2pilot extension was updated. Reload this page and try again.", {
      cause: error,
    });
  }
  if (!reply) {
    throw new Error("The y2pilot extension didn't answer. Try again.");
  }
  if (!reply.ok) {
    throw new Error(reply.error);
  }
  return { playlist: reply.playlist, added: reply.added };
}

// For the service worker: answers each message with `handle`'s result or its error.
export function handleMessages(handle: (message: Message) => Promise<Result>): void {
  chrome.runtime.onMessage.addListener((message: Message, _sender, sendResponse) => {
    handle(message).then(
      (result) => sendResponse({ ok: true, ...result } satisfies Reply),
      (error: unknown) => sendResponse({ ok: false, error: errorText(error) } satisfies Reply),
    );
    // Keeps the channel open until sendResponse runs.
    return true;
  });
}

function errorText(error: unknown): string {
  // fetch() rejects with a TypeError when the request doesn't get through at all.
  if (error instanceof TypeError) {
    return "Couldn't reach y2pilot. Check your connection and try again.";
  }
  return error instanceof Error ? error.message : String(error);
}
