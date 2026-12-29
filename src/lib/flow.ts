/* Soft movement (Dec 28, his words: "Let's make this flowey! I really enjoy the soft flow apps").
   Things used to arrive softly and vanish in one frame. Now whatever leaves eases out too, from one place:
   when React takes a sheet, a flow, a flow's page or a toast off the page, the same piece is put back on top for a
   fifth of a second to finish its way out. It can't be tapped, read aloud or found by the app (.leaving), so the next
   tap already lands on what's underneath. Nothing moves when he asks for less movement. */
import { useCallback, useLayoutEffect, useRef } from "react";

const KINDS = ["scrim", "flow", "player", "lightbox", "toast", "pg"] as const;
type Kind = (typeof KINDS)[number];
const OUT = 240;                                         // ms; the longest way out (soft.css has each one)
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const kindOf = (n: Node): Kind | null => (n instanceof HTMLElement && !n.classList.contains("leaving") ? KINDS.find((k) => n.classList.contains(k)) ?? null : null);

/** Where things were scrolled to: a piece taken off the page forgets, and would jump to its top on the way out. */
const at = new WeakMap<Element, number>();

function out(el: HTMLElement, kind: Kind, home: Node): void {
  el.classList.add("leaving");
  el.setAttribute("aria-hidden", "true"); el.inert = true;
  el.removeAttribute("role"); el.querySelectorAll("[role=dialog]").forEach((d) => d.removeAttribute("role"));
  el.querySelectorAll("video, audio").forEach((m) => m.remove());
  // A page of a flow leaves inside its flow; everything else leaves on top of the app.
  const to = kind === "pg" && home instanceof HTMLElement && home.isConnected ? home : document.body;
  if (kind === "pg") { if (to === document.body) return; el.style.top = `${-(at.get(to) ?? 0)}px`; el.dataset.dir = to.dataset.dir ?? "on"; }
  to.appendChild(el);
  for (const s of [el, ...el.querySelectorAll<HTMLElement>(".sheet, .flow-body, .talk-th, textarea")]) { const y = at.get(s); if (y) s.scrollTop = y; }
  window.setTimeout(() => el.remove(), OUT);
}

export function installFlow(): void {
  document.addEventListener("scroll", (e) => { const t = e.target; if (t instanceof Element) at.set(t, t.scrollTop); }, { capture: true, passive: true });
  new MutationObserver((list) => {
    if (still()) return;
    // The last step of a flow can be a screen of its own: the frame stays put and only the page moves.
    const flows = list.flatMap((m) => [...m.addedNodes]).filter((n): n is HTMLElement => kindOf(n) === "flow" && n.isConnected);
    for (const m of list) for (const n of m.removedNodes) if (kindOf(n) === "flow" && !n.isConnected) {
      const old = n as HTMLElement, next = flows.find((f) => f.getAttribute("aria-label") === old.getAttribute("aria-label"));
      const body = next?.querySelector<HTMLElement>(".flow-body"), page = old.querySelector<HTMLElement>(".pg:not(.leaving)");
      if (!next || !body || !page) continue;
      const dir = Number(next.dataset.step ?? 0) < Number(old.dataset.step ?? 0) ? "back" : "on";
      next.classList.add("swap"); body.dataset.dir = dir; old.classList.add("leaving"); // leaving: already dealt with
      page.remove(); at.set(body, at.get(old.querySelector(".flow-body")!) ?? 0); out(page, "pg", body); at.set(body, 0);
    }
    for (const m of list) for (const n of m.removedNodes) {
      const k = kindOf(n);
      if (k && !n.isConnected) out(n as HTMLElement, k, m.target);
    }
  }).observe(document.body, { childList: true, subtree: true });
}

/** Lists that settle: a row that moved glides to its new place, a new one fades in. Put the ref on the list's box. */
export function useGlide<T extends HTMLElement>() {
  const box = useRef<T | null>(null);
  const was = useRef(new Map<Element, number>());
  useLayoutEffect(() => {
    const el = box.current; if (!el) { was.current.clear(); return; }
    const now = new Map<Element, number>(), before = was.current, quiet = still() || !before.size;
    for (const c of el.children) {
      const y = (c as HTMLElement).offsetTop, y0 = before.get(c);
      now.set(c, y);
      if (quiet || c.classList.contains("leaving")) continue;
      if (y0 == null) c.animate([{ opacity: 0, transform: "translateY(8px)" }, { opacity: 1, transform: "none" }], { duration: 320, easing: "cubic-bezier(.22,.8,.24,1)" });
      else if (Math.abs(y - y0) > 1 && Math.abs(y - y0) < 600) c.animate([{ transform: `translateY(${y0 - y}px)` }, { transform: "none" }], { duration: 340, easing: "cubic-bezier(.22,.8,.24,1)" });
    }
    was.current = now;
  });
  return useCallback((e: T | null) => { box.current = e; }, []);
}
