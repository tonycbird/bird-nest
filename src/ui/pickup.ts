/* Pick it up, put it down (Dec 30: "treat my day like an open hand… the pieces all spread around"). Hold a piece for a moment and it
   lifts; carry it to any stretch of the day, to Anytime, or to Tomorrow, and let go. A quick swipe still scrolls, a tap still opens it,
   and near the top or bottom the page scrolls by itself. A flick to the side, as on his lists: right is done, left is tomorrow.
   Everything it does can be done with taps too (its sheet). What can be lifted: [data-piece]. Where it can land: [data-spot]. */
import { useEffect, useRef, type RefObject } from "react";
import { lastTouch } from "./SwipeRow";

const HOLD = 260, SLOP = 8, EDGE = 24, GO = 72; // the left edge is the side panel's
const still = () => { try { return matchMedia("(prefers-reduced-motion: reduce)").matches; } catch { return true; } };
/** Is he carrying one right now? (The side panel waits.) */
export const carrying = () => typeof document !== "undefined" && document.documentElement.classList.contains("carrying");

function scroller(el: HTMLElement | null): HTMLElement | null {
  for (let e = el?.parentElement ?? null; e; e = e.parentElement) { const o = getComputedStyle(e).overflowY; if ((o === "auto" || o === "scroll") && e.scrollHeight > e.clientHeight) return e; }
  return null;
}
/** The landing place under his finger, or the nearest one within a thumb's width. Pure enough to test. */
export function landing(y: number, x: number, zones: { id: string; top: number; bottom: number; left: number; right: number }[], reach = 44): string | null {
  const inside = zones.filter((z) => y >= z.top && y <= z.bottom && x >= z.left - 30 && x <= z.right + 30).sort((a, b) => (a.bottom - a.top) - (b.bottom - b.top))[0];
  if (inside) return inside.id;
  const near = zones.map((z) => ({ id: z.id, d: Math.max(z.top - y, y - z.bottom, 0) + Math.max(z.left - x, x - z.right, 0) })).sort((a, b) => a.d - b.d)[0];
  return near && near.d <= reach ? near.id : null;
}

export type Flick = "done" | "later";
export function usePickup(root: RefObject<HTMLElement | null>, drop: (piece: string, spot: string) => void, flick?: (piece: string, what: Flick) => void): void {
  const cb = useRef(drop), fl = useRef(flick); cb.current = drop; fl.current = flick;
  useEffect(() => {
    const el = root.current; if (!el) return;
    let timer = 0, raf = 0, press: { row: HTMLElement; x: number; y: number } | null = null;
    let held: { row: HTMLElement; ghost: HTMLElement; dx: number; dy: number; sc: HTMLElement | null; home: string | null; over: string | null; x: number; y: number } | null = null;
    let eat = 0, slide: { row: HTMLElement; x: number; dx: number } | null = null;
    /** Slid to the side: it follows his finger and says what letting go will do. */
    const paint = (dx: number, ease = "") => { if (!slide) return; slide.dx = dx; const soft = Math.abs(dx) <= 110 ? dx : Math.sign(dx) * (110 + (Math.abs(dx) - 110) * 0.3); slide.row.style.transition = ease; slide.row.style.transform = dx ? `translateX(${soft}px)` : ""; const end = dx >= GO ? "done" : dx <= -GO ? "later" : ""; if (end !== (slide.row.dataset.end ?? "")) { slide.row.dataset.end = end; if (end) try { navigator.vibrate?.(8); } catch { /* not on iPhone */ } } };
    const unslide = (cancel: boolean) => {
      if (!slide) return;
      const { row, dx } = slide, what: Flick | null = cancel ? null : dx >= GO ? "done" : dx <= -GO ? "later" : null, back = () => { row.style.transition = ""; row.style.transform = ""; delete row.dataset.end; };
      eat = Date.now();
      if (!what) { paint(0, "transform .28s cubic-bezier(.2,1.2,.4,1)"); slide = null; window.setTimeout(back, 300); return; }
      const r = row.getBoundingClientRect(); lastTouch.x = what === "done" ? r.left + 30 : r.right - 30; lastTouch.y = r.top + r.height / 2; lastTouch.at = Date.now();
      row.style.transition = "transform .18s ease-in, opacity .18s ease-in"; row.style.transform = `translateX(${what === "done" ? "" : "-"}60vw)`; row.style.opacity = "0"; slide = null;
      window.setTimeout(() => { fl.current?.(row.dataset.piece!, what); window.setTimeout(() => { row.style.opacity = ""; back(); }, 420); }, 170); // still there after that (Undo): it slides back in
    };
    const zones = () => [...el.querySelectorAll<HTMLElement>("[data-spot]")];
    const light = () => {
      if (!held) return;
      const zs = zones(), at = landing(held.y, held.x, zs.map((z) => { const r = z.getBoundingClientRect(); return { id: z.dataset.spot!, top: r.top, bottom: r.bottom, left: r.left, right: r.right }; }));
      if (at !== held.over) { held.over = at; for (const z of zs) z.classList.toggle("landing", z.dataset.spot === at); if (at) try { navigator.vibrate?.(6); } catch { /* not on iPhone */ } }
    };
    const carry = () => { if (held) { held.ghost.style.transform = `translate(${held.x - held.dx}px, ${held.y - held.dy}px) rotate(-1.5deg) scale(1.03)`; light(); } };
    const tick = () => { // near an edge, the page comes to him
      if (!held) return;
      const sc = held.sc;
      if (sc) { const r = sc.getBoundingClientRect(), d = held.y < r.top + 84 ? -1 : held.y > r.bottom - 96 ? 1 : 0; if (d) { const was = sc.scrollTop, k = d < 0 ? r.top + 84 - held.y : held.y - (r.bottom - 96); sc.scrollTop += d * Math.min(14, 3 + k / 6); if (sc.scrollTop !== was) light(); } }
      raf = requestAnimationFrame(tick);
    };
    const lift = () => {
      if (!press) return;
      const { row, x, y } = press, r = row.getBoundingClientRect(), ghost = row.cloneNode(true) as HTMLElement;
      ghost.className += " held"; ghost.removeAttribute("data-piece"); ghost.setAttribute("aria-hidden", "true"); ghost.inert = true;
      Object.assign(ghost.style, { position: "fixed", left: "0", top: "0", width: `${r.width}px`, height: `${r.height}px`, margin: "0", zIndex: "90", transform: `translate(${r.left}px, ${r.top}px)` });
      document.body.appendChild(ghost);
      held = { row, ghost, dx: x - r.left, dy: y - r.top, sc: scroller(el), home: row.closest<HTMLElement>("[data-spot]")?.dataset.spot ?? null, over: null, x, y };
      row.classList.add("taken"); document.documentElement.classList.add("carrying"); el.classList.add("spots-on");
      try { navigator.vibrate?.(12); } catch { /* not on iPhone */ }
      ghost.getBoundingClientRect(); ghost.classList.add("up");
      carry(); raf = requestAnimationFrame(tick);
    };
    const letGo = (cancel: boolean) => {
      window.clearTimeout(timer); press = null; unslide(cancel);
      if (!held) return;
      cancelAnimationFrame(raf);
      const h = held; held = null; eat = Date.now();
      for (const z of zones()) z.classList.remove("landing");
      document.documentElement.classList.remove("carrying"); el.classList.remove("spots-on");
      const go = !cancel && h.over && h.over !== h.home ? h.over : null, to = go ? el.querySelector<HTMLElement>(`[data-spot="${CSS.escape(go)}"]`)?.getBoundingClientRect() : h.row.getBoundingClientRect();
      const end = () => { h.ghost.remove(); h.row.classList.remove("taken"); };
      if (go) cb.current(h.row.dataset.piece!, go);
      if (still() || !to) { end(); return; }
      const from = h.ghost.style.transform;
      const a = h.ghost.animate([{ transform: from, opacity: 1 }, { transform: go ? `translate(${to.left + 12}px, ${to.top + 8}px) scale(.9)` : `translate(${to.left}px, ${to.top}px)`, opacity: go ? 0 : 1 }], { duration: 220, easing: "cubic-bezier(.22,.8,.24,1)" });
      a.onfinish = end; a.oncancel = end; window.setTimeout(end, 400);
    };
    const begin = (t: EventTarget | null, x: number, y: number) => {
      const row = (t as HTMLElement | null)?.closest?.<HTMLElement>("[data-piece]"); if (!row || !el.contains(row)) return;
      press = { row, x, y }; window.clearTimeout(timer); timer = window.setTimeout(lift, HOLD);
    };
    const moved = (x: number, y: number, e: Event) => {
      if (held) { if (e.cancelable) e.preventDefault(); held.x = x; held.y = y; carry(); return; }
      if (slide) { if (e.cancelable) e.preventDefault(); paint(x - slide.x); return; }
      const mx = press ? x - press.x : 0, my = press ? y - press.y : 0;
      if (press && (Math.abs(mx) > SLOP || Math.abs(my) > SLOP)) { // moving already: a flick to the side, or just a scroll
        window.clearTimeout(timer); const { row, x: from } = press; press = null;
        if (fl.current && e.type === "touchmove" && from > EDGE && Math.abs(mx) > Math.abs(my) * 1.3 && !row.closest("[data-noflick]")) { slide = { row, x: from, dx: 0 }; if (e.cancelable) e.preventDefault(); paint(mx); }
      }
    };
    const ts = (e: TouchEvent) => { if (e.touches.length === 1) begin(e.target, e.touches[0].clientX, e.touches[0].clientY); else letGo(true); };
    const tm = (e: TouchEvent) => moved(e.touches[0].clientX, e.touches[0].clientY, e);
    const te = () => letGo(false), tc = () => letGo(true);
    const md = (e: MouseEvent) => { if (e.button === 0) begin(e.target, e.clientX, e.clientY); };
    const mm = (e: MouseEvent) => moved(e.clientX, e.clientY, e);
    const menu = (e: Event) => { if (press || held) e.preventDefault(); }; // no "copy, look up" on a long press
    const click = (e: Event) => { if (Date.now() - eat < 350) { e.stopPropagation(); e.preventDefault(); } }; // letting go isn't a tap
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && held) { e.stopPropagation(); letGo(true); } };
    el.addEventListener("touchstart", ts, { passive: true }); el.addEventListener("touchmove", tm, { passive: false });
    el.addEventListener("touchend", te); el.addEventListener("touchcancel", tc);
    el.addEventListener("mousedown", md); window.addEventListener("mousemove", mm); window.addEventListener("mouseup", te);
    el.addEventListener("contextmenu", menu); el.addEventListener("click", click, true); window.addEventListener("keydown", key, true);
    return () => {
      letGo(true);
      el.removeEventListener("touchstart", ts); el.removeEventListener("touchmove", tm); el.removeEventListener("touchend", te); el.removeEventListener("touchcancel", tc);
      el.removeEventListener("mousedown", md); window.removeEventListener("mousemove", mm); window.removeEventListener("mouseup", te);
      el.removeEventListener("contextmenu", menu); el.removeEventListener("click", click, true); window.removeEventListener("keydown", key, true);
    };
  }, [root]);
}
