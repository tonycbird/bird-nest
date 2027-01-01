/* A change that didn't save must never look like one that did (Jan 1, 2027: the money audit). Every screen writes to the phone's own
   database; when that refuses (the phone is full, or the iPhone dropped the connection), the tap used to do nothing and say nothing.
   Now it says so, wherever it happened. What's on the screen is still what's saved. */
import { toast } from "./toast";

const FULL = /quota|disk ?full|storage/i, GONE = /databaseclosed|connection|unknownerror|invalidstate|openfailed|server lost/i;
/** The words for a failed save, or null when the error is about something else. */
export function saveWords(e: unknown): string | null {
  type Err = { name?: string; message?: string };
  const x = (e ?? {}) as Err & { inner?: Err; failures?: Err[] | Record<string, Err> }; // Dexie wraps the real reason, sometimes one per row
  const said = [x, x.inner, ...(Object.values(x.failures ?? {}) as Err[]).slice(0, 3)].map((y) => `${y?.name ?? ""} ${y?.message ?? ""}`).join(" ");
  if (FULL.test(said)) return "That didn't save. Your phone is full: free up some space and try again.";
  if (GONE.test(said) && /(indexed ?db|database|dexie|unknownerror|invalidstate|openfailed|idb)/i.test(said)) return "That didn't save. Close Perch, open it, and try again.";
  return null;
}
let last = 0;
export function installSaves(): void {
  window.addEventListener("unhandledrejection", (ev) => {
    const w = saveWords((ev as PromiseRejectionEvent).reason);
    if (!w || Date.now() - last < 4000) return; // once for a burst of them
    last = Date.now(); toast(w);
  });
}
