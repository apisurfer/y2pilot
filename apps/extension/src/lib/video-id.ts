const VIDEO_ID = /^[\w-]{11}$/;
const PATH_VIDEO = /^\/(?:shorts|live|embed)\/([^/]+)/;

// The YouTube video a URL points at, or null when it isn't a single video.
// Handles watch pages, Shorts, live streams, embeds and youtu.be short links.
export function videoIdFromUrl(url: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }

  const host = parsed.hostname.replace(/^(?:www|m|music)\./, "");
  let id: string | null | undefined = null;
  if (host === "youtu.be") {
    id = parsed.pathname.split("/")[1];
  } else if (host === "youtube.com") {
    id =
      parsed.pathname === "/watch"
        ? parsed.searchParams.get("v")
        : PATH_VIDEO.exec(parsed.pathname)?.[1];
  }

  return id && VIDEO_ID.test(id) ? id : null;
}
