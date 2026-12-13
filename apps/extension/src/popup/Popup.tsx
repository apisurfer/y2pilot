import { useEffect, useState, type FormEvent } from "react";

import { SITE_URL, playlistUrl } from "../lib/config.ts";
import { sendMessage } from "../lib/messages.ts";
import {
  onPlaylistsChange,
  playlistLabel,
  readPlaylists,
  videoCountLabel,
  type SavedPlaylist,
} from "../lib/store.ts";

// The toolbar popup: the saved playlists with links to y2pilot.com, a form to start a
// new one, a way to pick the default one that new videos go to, and ways to remove one or
// all of them from the extension.
export function Popup() {
  const [playlists, setPlaylists] = useState<SavedPlaylist[] | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The playlist whose Remove button was clicked once and now asks to confirm, or "all"
  // for the Clear all button.
  const [removing, setRemoving] = useState<string | null>(null);

  useEffect(() => {
    readPlaylists().then(setPlaylists, (e: unknown) => setError(messageOf(e)));
    return onPlaylistsChange(setPlaylists);
  }, []);

  async function act(task: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await task();
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  }

  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void act(async () => {
      await sendMessage({ type: "create", name });
      setName("");
    });
  }

  function remove(localId: string) {
    if (removing !== localId) {
      setRemoving(localId);
      return;
    }
    setRemoving(null);
    void act(() => sendMessage({ type: "forget", localId }));
  }

  function clearAll() {
    if (removing !== "all") {
      setRemoving("all");
      return;
    }
    setRemoving(null);
    void act(() => sendMessage({ type: "forgetAll" }));
  }

  return (
    <main className="popup">
      <header className="header">
        <h1>y2pilot</h1>
        <a href={SITE_URL} target="_blank" rel="noopener">
          y2pilot.com ↗
        </a>
      </header>

      <form className="new" onSubmit={create}>
        <input
          type="text"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="New playlist name"
          aria-label="New playlist name"
          maxLength={80}
          disabled={busy}
        />
        <button type="submit" disabled={busy}>
          New playlist
        </button>
      </form>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      {playlists?.length === 0 && (
        <p className="hint">
          No playlists yet. Start one above, or click the + on any YouTube video.
        </p>
      )}

      {playlists && playlists.length > 0 && (
        <ul className="list" aria-label="Playlists. The selected one is the default.">
          {playlists.map((playlist) => (
            <li key={playlist.localId}>
              <label className="pick" title="Add new videos to this playlist">
                <input
                  type="radio"
                  name="default"
                  checked={playlist.isDefault}
                  disabled={busy}
                  onChange={() =>
                    void act(() => sendMessage({ type: "setDefault", localId: playlist.localId }))
                  }
                />
                <span className="name">{playlistLabel(playlist)}</span>
                <span className="meta">
                  {videoCountLabel(playlist)}
                  {playlist.isDefault && <strong className="default"> · Default</strong>}
                </span>
              </label>
              {playlist.id ? (
                <a href={playlistUrl(playlist.id)} target="_blank" rel="noopener">
                  Open ↗
                </a>
              ) : (
                <span className="meta" title="Add a video on YouTube to put it on y2pilot">
                  not on y2pilot yet
                </span>
              )}
              <button
                type="button"
                className="small"
                disabled={busy}
                onClick={() => remove(playlist.localId)}
                onBlur={() => setRemoving(null)}
                title="Remove from the extension. The playlist stays on y2pilot, but you can't add to it any more."
              >
                {removing === playlist.localId ? "Sure?" : "Remove"}
              </button>
            </li>
          ))}
        </ul>
      )}

      {playlists && playlists.length > 0 && (
        <footer className="footer">
          <p className="hint">
            The + on a YouTube video adds it to the default playlist. Select another playlist to
            make it the default.
          </p>
          <button
            type="button"
            className="small"
            disabled={busy}
            onClick={clearAll}
            onBlur={() => setRemoving(null)}
            title="Remove every playlist from the extension. They stay on y2pilot, but you can't add to them any more."
          >
            {removing === "all" ? "Sure?" : "Clear all"}
          </button>
        </footer>
      )}
    </main>
  );
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
