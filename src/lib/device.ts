/* Which device this is: a made-up id kept here, and a plain name for Settings. */
const KEY = "nest:device";
export function deviceId(): string {
  try {
    let id = localStorage.getItem(KEY);
    if (!id) { id = (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}${Math.random()}`).replace(/[^a-z0-9]/gi, "").slice(0, 10); localStorage.setItem(KEY, id); }
    return id;
  } catch { return ""; }
}
export function deviceName(ua = typeof navigator === "undefined" ? "" : navigator.userAgent, touch = typeof navigator === "undefined" ? 0 : navigator.maxTouchPoints): string {
  return /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) || (/Macintosh/.test(ua) && touch > 1) ? "iPad" : /Macintosh/.test(ua) ? "Mac" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : "computer";
}
