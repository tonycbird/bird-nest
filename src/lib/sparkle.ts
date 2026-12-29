/* What a finished thing looks like (Dec 26): a few short lines from where he touched. When all three rings are closed,
   feathers. Drawn on top of everything, never in the way, gone in a moment. Nothing when he's asked for less movement. */
import { onJoy, still } from "./joy";
import { lastTouch } from "../ui/SwipeRow";
import { loadDays } from "./days";
import { today } from "./time";
import { chirp } from "./sound";
import { feather } from "../ui/feathers";

const layer = () => { const d = document.createElement("div"); d.className = "spark"; d.setAttribute("aria-hidden", "true"); document.body.appendChild(d); return d; };
export function burst(x: number, y: number): void {
  if (still()) return;
  const d = layer(); d.style.left = `${x}px`; d.style.top = `${y}px`;
  for (let i = 0; i < 8; i++) { const s = document.createElement("i"); s.style.setProperty("--a", `${i * 45 + 12}deg`); s.style.setProperty("--d", `${i % 2 ? 30 : 22}px`); d.appendChild(s); }
  window.setTimeout(() => d.remove(), 700);
}
// His own feathers: a light edge, a darker vane, a pale quill.
const PLUME: [string, string][] = [["#7EC3F7", "#2B86DB"], ["#4C9DE6", "#1F6CBE"], ["#CDE8FC", "#8CCBF9"], ["#FFD67A", "#F4B536"]];
const plume = ([light, deep]: [string, string]) => `<svg viewBox="-9 -32 18 40" width="18" height="40"><path d="${feather(0, 2, 0, -30, 13, -1.5)}" fill="${light}"/><path d="${feather(-1.3, 1, -1, -28, 9.5, -1.5)}" fill="${deep}"/><path d="M0 7C-.8-6-1.400-17-.4-27" fill="none" stroke="#F1F7FC" stroke-width="1.200" stroke-linecap="round"/><path d="M-5-11l4.300 2.200M-4.800-17l4 2.100M4.600-13l-5 2.300" stroke="#F1F7FC" stroke-width=".8" opacity=".6"/></svg>`;
export function feathers(n = 16): void {
  if (still()) return;
  const d = layer(); d.classList.add("feathers");
  for (let i = 0; i < n; i++) {
    const s = document.createElement("span"); s.innerHTML = plume(PLUME[i % 4]);
    s.style.cssText = `left:${(i + 0.5) * (100 / n) + (Math.random() - 0.5) * 6}%; animation-delay:${Math.random() * 0.7}s; animation-duration:${2.6 + Math.random() * 1.4}s; --s:${0.6 + Math.random() * 0.5}; --w:${(Math.random() - 0.5) * 90}px;`;
    d.appendChild(s);
  }
  window.setTimeout(() => d.remove(), 5000);
}
let on = false, party = "";
export function startSparkle(): void {
  if (on) return; on = true;
  document.addEventListener("pointerdown", (e) => { lastTouch.x = e.clientX; lastTouch.y = e.clientY; lastTouch.at = Date.now(); }, { passive: true, capture: true });
  onJoy((j) => {
    chirp(j);
    if (j === "done" && Date.now() - lastTouch.at < 1500 && lastTouch.x + lastTouch.y > 0) burst(lastTouch.x, lastTouch.y);
    if (j === "ring" || j === "closed") void loadDays().then((d) => { const t = today(), m = d[t]; if (m?.one && m.close && party !== t) { party = t; window.setTimeout(() => feathers(), j === "closed" ? 1500 : 200); } });
  });
}
