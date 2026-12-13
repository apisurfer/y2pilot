# y2pilot Chrome extension

Add YouTube videos to y2pilot playlists while you browse YouTube, then play them on y2pilot.com.

Videos go to your **default playlist**. Your first playlist is the default until you select another one in the toolbar popup. If you remove the default, the playlist you used last takes over.

- **The + on video thumbnails** on YouTube's lists (home, search, channels, the sidebar next to a video, Shorts shelves) shows when you point at a thumbnail. Click it to add the video to the default playlist. It turns into ✓ once the video is in a playlist, and into ! with the error in its tooltip if the add fails.
- **The y2pilot button**, next to Subscribe under a YouTube video, does the same for the video you're watching. On Shorts and the mobile site, the button floats in the bottom-right corner.
- **The picker** opens after each add. Click another playlist to move the video there, or type a name to move it to a new one. The default playlist stays the same. The picker closes after 4 seconds if you ignore it. To open it again, click the ✓, or the ▾ on the y2pilot button.
- If you have no playlists yet, either button starts one with the video.
- **Right-click a link to a YouTube video**, on any site, and pick **Add to y2pilot playlist**. The toolbar icon shows ✓ when the add works and ! when it fails. Hover the icon to read the error.
- **The toolbar popup** lists your playlists with links to y2pilot.com. Select a playlist to make it the default. You can also start a new playlist, remove one, or remove them all with **Clear all**.

## How playlists and keys work

The extension uses the playlist endpoints of the y2pilot API in `apps/worker`, the same ones the web app calls. The API has no accounts. When you create a playlist, you send a key in the `X-Owner-Token` header, and only requests with that key can change the playlist later.

The extension makes a new key for each playlist and keeps the playlist id and its key in `chrome.storage.local`:

- The API can't store an empty playlist. A playlist you start in the extension stays local until you add its first video, which creates it on y2pilot (`POST /playlists`).
- To add a video, the extension reads the playlist (`GET /playlists/:id`), appends the video and saves the full list (`PUT /playlists/:id`). It skips videos already in the playlist and stops at the API's limit of 300.
- To move a video, the extension adds it to the new playlist first, then takes it out of the old one. If that was the old playlist's only video, the extension lets go of the copy on y2pilot, because the API can't store an empty playlist. The old link keeps working and still shows that video. The next video you add creates a new copy with a new link.
- Removing a playlist in the popup, or clearing them all, deletes its key from the extension. The playlist stays on y2pilot, but nobody can change it any more.
- The web app keeps its own key in the site's local storage. If you open a playlist from the extension on y2pilot.com, you can play and share it, but you can't edit it there.

Only the service worker (`src/background.ts`) writes to storage and calls the API. The popup and the YouTube button send it messages (`src/lib/messages.ts`), so two changes never overwrite each other. The lint config enforces that split.

## Development

The extension is its own pnpm project, set up like our other repos (see `../../../stack`): oxlint, oxfmt, strict TypeScript checked with tsrs, Vitest, Vite and a Makefile. The root workspace leaves it out, so it has its own lockfile, and pnpm uses the Node and pnpm versions pinned in `package.json` `devEngines`.

```sh
cd apps/extension
make install   # dependencies
make dev       # rebuild dist/ on every change
make check     # lint, typecheck, test, check formatting and build
make           # every task
```

To load it in Chrome, open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and pick `apps/extension/dist`. After a rebuild, click the reload icon on the extension's card, then reload your YouTube tabs.

The extension talks to y2pilot.com and the production API by default. Add `LOCAL=1` to `make dev` or `make build` to use the local API (`pnpm worker:dev`, port 8787) and web app (`pnpm dev`, port 3000) instead.

`make package` builds the extension and zips `dist/` for the Chrome Web Store.

### Layout

| Path                   | What it does                                                                                          |
| ---------------------- | ----------------------------------------------------------------------------------------------------- |
| `manifest.ts`          | The manifest. The build writes it to `dist/manifest.json` with the version from `package.json`        |
| `src/background.ts`    | Service worker: handles messages and the right-click menu                                             |
| `src/content/`         | The buttons and playlist picker on YouTube pages, in shadow roots so YouTube's CSS doesn't reach them |
| `src/popup/`           | The toolbar popup (React)                                                                             |
| `src/lib/api.ts`       | API client                                                                                            |
| `src/lib/playlists.ts` | Creating, adding to and removing playlists                                                            |
| `src/lib/store.ts`     | The saved playlists in `chrome.storage.local`                                                         |

Chrome can't load modules in content scripts, so the content script has its own build (`vite.content.config.ts`) that outputs a single classic script. `vite.config.ts` builds the popup and the service worker.
