/* Swipe a task (Dec 26): right to finish it, a little left for tomorrow, all the way left to delete. Follows the finger,
   says what it will do before he lets go, and every one has an Undo. Up-and-down scrolling always wins if that's how the
   finger starts; the left edge still belongs to the side panel. The row moves by itself, without redrawing the list. */
import { useEffect, useRef, type ReactNode } from "react";
import { Icon } from "./Icon";

const EDGE = 24, GO = 72, FAR = 210;
export type SwipeEnd = "done" | "later" | "delete" | null;
/** What letting go here would do (pure, for tests). */
export const swipeEnd = (dx: number, has: { done?: boolean; later?: boolean; del?: boolean }): SwipeEnd =>
  dx >= GO && has.done ? "done" : dx <= -FAR && has.del ? "delete" : dx <= -GO && has.later ? "later" : dx <= -GO && has.del ? "delete" : null;

export function SwipeRow({ onDone, onLater, onDelete, laterWord = "Tomorrow", enabled = true, className = "", children }: {
  onDone?: () => void; onLater?: () => void; onDelete?: () => void; laterWord?: string; enabled?: boolean; className?: string; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const cb = useRef({ onDone, onLater, onDelete }); cb.current = { onDone, onLater, onDelete };
  useEffect(() => {
    const el = box.current; if (!el || !enabled) return;
    const row = el.lastElementChild as HTMLElement;
    let st: { x: number; y: number; lock: boolean } | null = null, dx = 0, busy = false;
    const has = () => ({ done: !!cb.current.onDone, later: !!cb.current.onLater, del: !!cb.current.onDelete });
    const paint = (x: number, ease = "") => {
      dx = x;
      row.style.transition = ease ? `transform ${ease}` : "none"; row.style.transform = x ? `translateX(${x}px)` : "";
      const end = swipeEnd(x, has());
      el.dataset.side = x > 0 ? "right" : x < 0 ? "left" : ""; el.dataset.end = end ?? "";
    };
    const start = (e: TouchEvent) => { if (busy || e.touches.length !== 1 || e.touches[0].clientX <= EDGE) return; st = { x: e.touches[0].clientX, y: e.touches[0].clientY, lock: false }; };
    const move = (e: TouchEvent) => {
      if (!st) return;
      const mx = e.touches[0].clientX - st.x, my = e.touches[0].clientY - st.y, h = has();
      if (!st.lock) {
        if (Math.abs(mx) < 9 && Math.abs(my) < 9) return;
        if (Math.abs(mx) < Math.abs(my) * 1.3 || (mx > 0 && !h.done) || (mx < 0 && !h.later && !h.del)) { st = null; return; }
        st.lock = true;
      }
      if (e.cancelable) e.preventDefault();
      const was = el.dataset.end, soft = (x: number, to: number) => (x <= to ? x : to + (x - to) * 0.35); // past the point, it gets heavier
      paint(mx > 0 ? soft(mx, 116) : -Math.min(340, h.del ? -mx : soft(-mx, 136)));
      if (el.dataset.end && el.dataset.end !== was) { try { navigator.vibrate?.(8); } catch { /* no buzz here */ } }
    };
    const end = () => {
      if (!st) return;
      const locked = st.lock; st = null;
      if (!locked) return;
      const click = (ev: Event) => { ev.stopPropagation(); ev.preventDefault(); }; // the lift isn't a tap
      el.addEventListener("click", click, { capture: true, once: true }); window.setTimeout(() => el.removeEventListener("click", click, { capture: true }), 60);
      const what = swipeEnd(dx, has());
      if (!what) { paint(0, ".28s cubic-bezier(.2,1.2,.4,1)"); return; }
      busy = true;
      const r = el.getBoundingClientRect(); lastTouch.x = what === "done" ? r.left + 40 : r.right - 40; lastTouch.y = r.top + r.height / 2; lastTouch.at = Date.now();
      row.style.transition = "transform .2s ease-in"; row.style.transform = `translateX(${what === "done" ? 110 : -110}%)`;
      window.setTimeout(() => {
        const c = cb.current; (what === "done" ? c.onDone : what === "later" ? c.onLater : c.onDelete)?.();
        // Usually the row is gone now. If it stays (Undo, or a list that keeps it), it slides back in.
        window.setTimeout(() => { busy = false; if (el.isConnected) paint(0, ".25s ease-out"); }, 420);
      }, 190);
    };
    el.addEventListener("touchstart", start, { passive: true }); el.addEventListener("touchmove", move, { passive: false });
    el.addEventListener("touchend", end); el.addEventListener("touchcancel", end);
    return () => { el.removeEventListener("touchstart", start); el.removeEventListener("touchmove", move); el.removeEventListener("touchend", end); el.removeEventListener("touchcancel", end); };
  }, [enabled]);
  return (
    <div className={"swipe " + className} ref={box}>
      <div className="sw-bg sw-r" aria-hidden="true"><span className="sw-ic"><Icon n="tick" size={20} tone={false} /></span><b>Done</b></div>
      <div className="sw-bg sw-l" aria-hidden="true"><b className="sw-later">{laterWord}</b><b className="sw-del">Delete</b><span className="sw-ic sw-later"><Icon n="arrow" size={20} tone={false} /></span><span className="sw-ic sw-del"><Icon n="trash" size={20} tone={false} /></span></div>
      {children}
    </div>
  );
}
/** Where he last touched, so the sparkle comes from there. */
export const lastTouch = { x: 0, y: 0, at: 0 };
