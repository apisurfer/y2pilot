# y2pilot.com

Smart YouTube playlist manager app.

[Live app](https://y2pilot.com)

I decided to share this as open source even though it's far from a solid and clean codebase. It was developed over a long stretch of time, in my spare time and as a first experimental project.

Other than that, it works! It's functional. You can create and save Youtube playlists and have fun with it.

In case you decide to tamper with it, fork it, extend it or submit a PR don't hesitate to reach out and ask questions.

## Local setup

This is a pnpm workspace with two apps:

- `apps/web` — React + Vite frontend
- `apps/worker` — Cloudflare Worker backend (KV-backed)

### Prerequisites

- Node.js 20+
- pnpm 9+

### 1. Install dependencies

```
pnpm install
```

### 2. Configure the web app

```
cp apps/web/.env.local-example apps/web/.env.local
```

The default `VITE_WORKER_URL=http://localhost:8787` matches the local worker.

### 3. Configure the worker

```
cp apps/worker/wrangler.toml-example apps/worker/wrangler.toml
```

For local dev the placeholder KV IDs are fine — Miniflare emulates KV in memory. Replace them with real IDs only before deploying:

```
pnpm --filter @y2pilot/worker exec wrangler kv namespace create VIDEOS
pnpm --filter @y2pilot/worker exec wrangler kv namespace create PLAYLISTS
```

### 4. Run dev servers

Both apps in parallel:

```
pnpm dev:all
```

Or individually:

```
pnpm dev          # web on http://localhost:5173
pnpm worker:dev   # worker on http://localhost:8787
```

## Playlist page metadata

The web app is hosted on Cloudflare Pages. `apps/web/public/_worker.js` runs on `/` and `/p/*` (see `_routes.json`):

- `/p/:id` looks the playlist up through the worker API and writes its title, description, canonical URL and `index, follow` into the served HTML, plus a visually hidden summary (name and video titles linking to YouTube) for crawlers. Missing playlists and malformed ids return a 404 and stay `noindex`. If the API is unreachable it returns a 503 with `Retry-After` so crawlers retry instead of seeing `noindex`.
- `/?p=:id` (legacy share links) 301s to `/p/:id`.

Video titles come from the API's oembed cache, so deploy the worker API before the web app.

It reads the API URL from the `VITE_WORKER_URL` environment variable at runtime, so that variable has to be set on the Pages project itself (not only at build time). Without it playlist pages still load, but keep the generic `noindex` head.

## Chrome extension

`apps/extension` adds a y2pilot button to YouTube videos, so you can add a video to a playlist without leaving YouTube and then open the playlist on y2pilot.com. It has its own toolchain and lockfile. See [apps/extension/README.md](apps/extension/README.md).

## Other scripts

```
pnpm build           # build web
pnpm worker:build    # dry-run build worker
pnpm worker:deploy   # deploy worker to Cloudflare
```
