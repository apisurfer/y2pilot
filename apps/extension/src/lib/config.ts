// Where the extension finds the y2pilot API (apps/worker) and website (apps/web).
export const API_URL =
  import.meta.env.VITE_API_URL || "https://y2pilot-production.illume.workers.dev";
export const SITE_URL = import.meta.env.VITE_SITE_URL || "https://y2pilot.com";

export function playlistUrl(playlistId: string): string {
  return `${SITE_URL}/p/${encodeURIComponent(playlistId)}`;
}
