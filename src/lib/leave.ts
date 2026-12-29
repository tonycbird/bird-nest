/* Leaving mid-read or mid-save (found Dec 26 in Safari's engine). Safari keeps a page you left asleep in memory. If it was
   halfway through its storage, even just reading, it keeps that storage locked, and the next Perch you open can't save a
   thing. So when the page goes to sleep, whatever is half-done is let go (the browser undoes it cleanly), and if the page
   is ever woken it starts fresh. The home-screen app has one page and never leaves it; this is for Perch in a browser tab. */
export function letGoOnLeave(): void {
  if (typeof IDBDatabase === "undefined") return;
  const open = new Set<IDBTransaction>(), real = IDBDatabase.prototype.transaction;
  let asleep = false;
  const drop = (t: IDBTransaction) => { try { t.abort(); } catch { /* it had just finished */ } };
  IDBDatabase.prototype.transaction = function (this: IDBDatabase, ...a: Parameters<IDBDatabase["transaction"]>) {
    const t = real.apply(this, a);
    open.add(t); const off = () => { open.delete(t); };
    t.addEventListener("complete", off); t.addEventListener("abort", off);
    if (asleep) drop(t);
    return t;
  } as IDBDatabase["transaction"];
  window.addEventListener("pagehide", (e) => { if (!e.persisted) return; asleep = true; for (const t of [...open]) drop(t); });
  window.addEventListener("pageshow", (e) => { if (e.persisted) location.reload(); });
}
