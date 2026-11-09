// Cloudflare Pages worker, limited to / and /p/* by _routes.json.
//
// /p/:id serves the SPA shell with per-playlist head tags and a server-rendered
// summary of the playlist (name and video titles), so crawlers and link
// previews get real content without running the app. Missing playlists and
// malformed ids return a real 404.
//
// /?p=:id is the legacy share link format and 301s to /p/:id.
//
// Keep the head tags in sync with playlistSeoHead() in app/lib/seo.ts, which
// re-renders them on the client.

const SITE_URL = 'https://y2pilot.com'
const API_TIMEOUT_MS = 3000
// Seconds a crawler should wait before retrying when the API is unavailable.
const RETRY_AFTER_S = 300
// nanoid alphabet.
const ID_PATTERN = /^[\w-]+$/

const escapeHtml = (value) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')

// Resolves to the playlist, null when it doesn't exist, or undefined when we
// couldn't find out (API unreachable or erroring).
async function fetchPlaylist(env, id) {
  try {
    const res = await fetch(`${env.VITE_WORKER_URL}/playlists/${id}`, {
      signal: AbortSignal.timeout(API_TIMEOUT_MS),
    })
    if (res.status === 404) return null
    if (!res.ok) return undefined
    return await res.json()
  } catch {
    return undefined
  }
}

// Cached title of the playlist's i-th video, '' when unknown.
const videoTitle = (playlist, i) => (playlist.videoTitles?.[i] || '').trim()

const knownTitles = (playlist) =>
  playlist.videoIds.map((_, i) => videoTitle(playlist, i)).filter(Boolean)

function listTitles(titles) {
  const quoted = titles.map((t) => `"${t}"`)
  if (quoted.length < 2) return quoted.join('')
  return `${quoted.slice(0, -1).join(', ')} and ${quoted[quoted.length - 1]}`
}

// "<emoji> <name>". Unnamed playlists would otherwise all share one label, so
// they're named after their first video instead.
function playlistLabel(playlist) {
  const name = (playlist.name || '').trim()
  const prefix = [(playlist.emoji || '').trim(), name].filter(Boolean).join(' ')
  if (prefix) return prefix
  const [first] = knownTitles(playlist)
  if (!first) return 'YouTube playlist'
  const more = playlist.videoIds.length - 1
  return more > 0 ? `${first} + ${more} more` : first
}

function playlistSeo(playlist) {
  const name = (playlist.name || '').trim()
  const titles = knownTitles(playlist)
  const count = playlist.videoIds.length
  const videos = `${count} ${count === 1 ? 'video' : 'videos'}`
  const subject = name
    ? `"${name}", a YouTube playlist of ${videos}`
    : `this YouTube playlist of ${videos}`
  const featuring = titles.length
    ? ` featuring ${listTitles(titles.slice(0, 3))}`
    : ''
  return {
    id: playlist.id,
    title: `${playlistLabel(playlist)} - y2pilot`,
    description: `Play ${subject}${featuring} non-stop on y2pilot. Loop, shuffle and share it instantly, no account required.`,
  }
}

// Crawlable summary of the playlist. The app keeps its own song list hidden
// until the user opens it, so without this every playlist page renders as the
// same header and player. React 19 skips unexpected <body> children during
// hydration, so this survives alongside the app. Visually hidden: the app UI
// shows the same information.
function playlistSummary(playlist, seo) {
  const items = playlist.videoIds
    .map((videoId, i) => {
      const title = videoTitle(playlist, i)
      if (!title) return ''
      const href = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`
      return `<li><a href="${href}">${escapeHtml(title)}</a></li>`
    })
    .join('')
  return [
    '<section id="playlist-summary" style="position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0">',
    `<h1>${escapeHtml(playlistLabel(playlist))}</h1>`,
    `<p>${escapeHtml(seo.description)}</p>`,
    items ? `<ol>${items}</ol>` : '',
    `<p><a href="${SITE_URL}/">Make your own YouTube playlist</a> · <a href="${SITE_URL}/help">How y2pilot works</a></p>`,
    '</section>',
  ].join('')
}

const setContent = (content) => ({
  element: (el) => el.setAttribute('content', content),
})

function withPlaylistPage(shell, playlist) {
  const seo = playlistSeo(playlist)
  const url = `${SITE_URL}/p/${seo.id}`
  const title = escapeHtml(seo.title)
  const description = escapeHtml(seo.description)
  const extraHead = [
    `<meta property="og:url" content="${url}"/>`,
    `<meta name="twitter:title" content="${title}"/>`,
    `<meta name="twitter:description" content="${description}"/>`,
    `<link rel="canonical" href="${url}"/>`,
    `<script>window.__PLAYLIST_SEO__=${JSON.stringify(seo).replace(/</g, '\\u003c')}</script>`,
  ].join('')

  return new HTMLRewriter()
    .on('title', { element: (el) => el.setInnerContent(seo.title) })
    .on('meta[name="description"]', setContent(seo.description))
    .on('meta[name="robots"]', setContent('index, follow'))
    .on('meta[property="og:title"]', setContent(seo.title))
    .on('meta[property="og:description"]', setContent(seo.description))
    .on('head', { element: (el) => el.append(extraHead, { html: true }) })
    .on('body', {
      element: (el) => el.prepend(playlistSummary(playlist, seo), { html: true }),
    })
    .transform(shell)
}

// The shell with the given status. Its body varies per response, so the asset's
// validator no longer applies.
function shellWithStatus(shell, status, extraHeaders = {}) {
  const headers = new Headers(shell.headers)
  headers.delete('etag')
  for (const [k, v] of Object.entries(extraHeaders)) headers.set(k, v)
  return new Response(shell.body, { status, headers })
}

async function servePlaylist(env, url) {
  const match = url.pathname.match(/^\/p\/([^/]*)\/?$/)
  const id = match && match[1]
  const shellPromise = env.ASSETS.fetch(new URL('/_shell', url))

  // Malformed ids (including route templates like /p/$playlistId that crawlers
  // dig out of the JS bundle) can't exist.
  if (!id || !ID_PATTERN.test(id)) {
    return shellWithStatus(await shellPromise, 404)
  }

  // No API configured (e.g. local preview): serve the plain noindex shell.
  if (!env.VITE_WORKER_URL) return shellPromise

  const [shell, playlist] = await Promise.all([
    shellPromise,
    fetchPlaylist(env, id),
  ])

  if (playlist === null) return shellWithStatus(shell, 404)

  // API down: ask crawlers to come back later rather than letting them see the
  // noindex shell and drop the page. Browsers still render the app.
  if (playlist === undefined) {
    return shellWithStatus(shell, 503, {
      'Retry-After': String(RETRY_AFTER_S),
      'Cache-Control': 'no-store',
    })
  }

  return withPlaylistPage(shellWithStatus(shell, shell.status), playlist)
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    const { pathname } = url
    const isRead = request.method === 'GET' || request.method === 'HEAD'
    if (!isRead) return env.ASSETS.fetch(request)

    if (pathname === '/') {
      const legacyId = url.searchParams.get('p')
      if (legacyId && ID_PATTERN.test(legacyId)) {
        return Response.redirect(`${url.origin}/p/${legacyId}`, 301)
      }
      return env.ASSETS.fetch(request)
    }

    if (pathname === '/p' || pathname.startsWith('/p/')) {
      return servePlaylist(env, url)
    }

    return env.ASSETS.fetch(request)
  },
}
