/* Body page (loaded in a frame inside Perch). Runs the old Bird Fitness script as-is, as a classic
   script, so its behavior matches the old app exactly. Storage and file saving come from Perch. */
import "@fontsource-variable/inter";
import "@fontsource-variable/space-grotesk";
import "./fitness.legacy.css";
import "./skin.css";
import FITNESS from "./fitness.legacy.js?raw";
import ADAPTER from "./adapter.legacy.js?raw";

type Host = { db: unknown; downloads: unknown } | null;
let host: Host = null;
try { host = window.parent !== window ? ((window.parent as unknown as { __nestFit?: Host }).__nestFit ?? null) : null; } catch { host = null; }

// The old app asked its host for "db" and "downloads" (window.nest.use, renamed from the artifact API
// in fitness.legacy.js). Perch answers instead. The only other edits there are a few words (Phase 5: "Skipped", not "Missed").
(window as unknown as { nest: unknown }).nest = {
  use: async (name: string) => (host ? (name === "db" ? host.db : name === "downloads" ? host.downloads : null) : null),
};

// A startup error is shown in Perch's Body tab (with ↻ Reload) instead of a blank page.
const report = (msg: string) => { try { (window.parent as unknown as { __nestFit?: { error?: (m: string) => void } }).__nestFit?.error?.(msg); } catch { /* no parent */ } };
window.addEventListener("error", (e) => report(e.message || "Script error"));
window.addEventListener("unhandledrejection", (e) => report(String((e as PromiseRejectionEvent).reason)));

const s = document.createElement("script");
s.textContent = FITNESS + "\n;\n" + ADAPTER + "\n//# sourceURL=bird-fitness.js";
document.body.appendChild(s);
