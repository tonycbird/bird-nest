/* The iPhone keyboard (Dec 12). His words: "Please fix the way the keyboard interacts at some areas. For example in
   talk it covers the bottom messages." On iOS the keyboard only shrinks the visual viewport; a fixed sheet keeps its
   full height, so its bottom (the newest messages, the box he's typing in, a flow's buttons) ends up under the keys.
   Perch follows the visual viewport instead: --vvh is the height he can see, --vvtop how far iOS scrolled to show the
   field, and <html class="kb"> while the keyboard is up (the CSS fits Talk, sheets and flows inside it). When the
   keyboard goes away, any scroll iOS left behind is put back, so nothing is left floating. */
let installed = false;

export function keyboardHeight(innerHeight: number, vvHeight: number, vvTop: number): number {
  return Math.max(0, Math.round(innerHeight - vvHeight - vvTop));
}

export function installKeyboard(): void {
  if (installed || typeof window === "undefined") return;
  installed = true;
  const vv = window.visualViewport;
  const root = document.documentElement;
  if (!vv) return;
  let was = false;
  const set = () => {
    const kb = keyboardHeight(window.innerHeight, vv.height, vv.offsetTop);
    const open = kb > 120; // the bar above the keys alone is smaller than this
    root.style.setProperty("--vvh", `${Math.round(vv.height)}px`);
    root.style.setProperty("--vvtop", `${Math.round(vv.offsetTop)}px`);
    root.style.setProperty("--kb", `${open ? kb : 0}px`);
    root.classList.toggle("kb", open);
    if (open !== was) {
      was = open;
      window.dispatchEvent(new CustomEvent("nest:kb", { detail: { open } }));
      if (!open && (window.scrollY || document.documentElement.scrollTop)) window.scrollTo(0, 0);
    }
  };
  vv.addEventListener("resize", set);
  vv.addEventListener("scroll", set);
  window.addEventListener("focusout", () => window.setTimeout(set, 60));
  set();
}

/** Run something each time the keyboard comes up or goes away (Talk keeps its newest message in sight). */
export function onKeyboard(f: (open: boolean) => void): () => void {
  const h = (e: Event) => f(!!(e as CustomEvent<{ open: boolean }>).detail?.open);
  window.addEventListener("nest:kb", h);
  return () => window.removeEventListener("nest:kb", h);
}
