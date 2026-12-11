import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { reloadFresh } from "../lib/update";
import { appNav, goTab } from "../head/useHead";
import { toast } from "../lib/toast";
import { fitApi, fitDoc, fitState, setFrame, type FitPlan } from "./host";
import { missingFromRiver, putPlanOnRiver } from "./river-body";
import { I, Icon, type IconName } from "../ui/Icon";

const SECTIONS: [string, IconName, string][] = [["workout", "lift", "Workout"], ["stretch", "stretch", "Stretch"], ["meals", "meal", "Meals"], ["settings", "settings", "Setup"]];

/* Where the frame should stop: above Perch's tab bar (it sits under the Body chips by itself). */
const slot = { top: 0, bottom: 0 };
const slotSubs = new Set<() => void>();
function setSlot(top: number, bottom: number) { if (slot.top !== top || slot.bottom !== bottom) { slot.top = top; slot.bottom = bottom; slotSubs.forEach((f) => f()); } }

/** The Body tab: four chips that drive the Fitness screens below them. */
export default function BodyScreen() {
  const st = fitState.use();
  const head = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const measure = () => {
      // Stop above the tab bar AND the raised ＋, so Body's own bottom buttons (Start, Log) never sit under them.
      const tabs = document.querySelector(".tabs") as HTMLElement | null;
      const add = document.querySelector(".tab-add button") as HTMLElement | null;
      const edge = Math.min(tabs?.getBoundingClientRect().top ?? innerHeight, add?.getBoundingClientRect().top ?? innerHeight);
      setSlot(Math.round(head.current?.getBoundingClientRect().bottom ?? 0), Math.max(0, Math.round(innerHeight - edge) + 4));
    };
    measure();
    const raf = requestAnimationFrame(measure); // again once the tab switch has settled
    window.addEventListener("resize", measure);
    const ro = new ResizeObserver(measure);
    if (head.current) ro.observe(head.current);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("resize", measure); ro.disconnect(); };
  }, []);
  // If the Fitness screens don't come up, say so instead of showing a blank page.
  const [slow, setSlow] = useState(false);
  useEffect(() => { const t = window.setTimeout(() => setSlow(true), 8000); return () => window.clearTimeout(t); }, []);
  // Loaded, but nothing drawn (a blank page is worse than a message with a way out).
  const blank = st.ready && fitDoc()?.querySelector("#view")?.childElementCount === 0;
  return (
    <>
    <div className="body-head" ref={head}>
      <div className="hnav" role="tablist" aria-label="Body sections">
        {SECTIONS.map(([k, ic, label]) => (
          <button key={k} role="tab" aria-selected={st.tab === k} className={"hn" + (st.tab === k ? " on" : "")} onClick={() => fitApi()?.goTab(k)}>
            <span className="hn-ic"><Icon n={ic} size={22} tone={st.tab === k} /></span><span className="hn-l">{label}</span>
          </button>
        ))}
      </div>
      <button className="iconbtn" aria-label="Gym check-in barcode" onClick={() => fitApi()?.checkIn()}><I n="barcode" /></button>
    </div>
    {(st.error || (slow && !st.ready) || (slow && blank)) && (
      <div className="card body-err">
        <p><strong>{blank && !st.error ? "Body came up empty." : "Body didn't load."}</strong></p>
        {st.error && <p className="quiet" style={{ marginTop: 4 }}>{st.error}</p>}
        <button className="btn primary" style={{ marginTop: 10 }} onClick={() => reloadFresh()}><I n="refresh" /> Reload</button>
      </div>
    )}
    </>
  );
}

/* Crash guard: if Body was starting when the app died, don't start it again by itself (start it when Body is tapped).
   Nov 24: closing the app while Body was still starting looked the same, so after one quick close Body never started
   on its own again: no workout landed on the River for days. Now a normal close (the app going to the background)
   clears the mark, and only two starts in a row that died within a few minutes count. */
const LOADING = "nest:body-loading";
const readMark = (): { at: number; n: number } | null => {
  try { const v = localStorage.getItem(LOADING); if (!v) return null; const [at, n] = v.split(":").map(Number); return { at: at || 0, n: n || 1 }; } catch { return null; }
};
const lastLoadFailed = () => { const m = readMark(); return !!m && m.n >= 2 && Date.now() - m.at < 6 * 3600_000; };
const markLoading = () => { try { const m = readMark(); const n = m && Date.now() - m.at < 6 * 3600_000 ? m.n + 1 : 1; localStorage.setItem(LOADING, `${Date.now()}:${n}`); } catch { /* storage blocked */ } };
const clearLoading = () => { try { localStorage.removeItem(LOADING); } catch { /* storage blocked */ } };
if (typeof document !== "undefined") {
  // Going to the background isn't a crash.
  const off = () => { if (document.visibilityState === "hidden") clearLoading(); };
  document.addEventListener("visibilitychange", off);
  window.addEventListener("pagehide", clearLoading);
}

/** Always mounted, so a running rest timer keeps going while you look at the River. Shown only on Body. */
export function BodyFrame() {
  const tab = appNav.use().tab;
  const active = tab === "body";
  const [mounted, setMounted] = useState(active);
  const [, force] = useState(0);
  const ref = useRef<HTMLIFrameElement>(null);
  useEffect(() => { const f = () => force((n) => n + 1); slotSubs.add(f); return () => { slotSubs.delete(f); }; }, []);
  // Load it a moment after start so the River paints first. If the last load never finished
  // (the app closed or crashed while Body was starting), wait until Body is tapped instead.
  useEffect(() => {
    if (active) { markLoading(); setMounted(true); return; }
    if (lastLoadFailed()) return;
    const t = window.setTimeout(() => { markLoading(); setMounted(true); }, 1500);
    return () => window.clearTimeout(t);
  }, [active]);
  useEffect(() => () => setFrame(null), []);
  // Coming back to Body: redraw, since the screens can't measure themselves while hidden.
  useEffect(() => { if (active) fitApi()?.refresh(); }, [active]);
  if (!mounted) return null;
  return (
    <iframe
      ref={ref}
      title="Body"
      src="/body.html"
      className={"bodyframe" + (active ? " on" : "")}
      style={active ? { marginBottom: slot.bottom } : undefined}
      onLoad={() => setFrame(ref.current?.contentWindow ?? null)}
    />
  );
}

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** A small rest-timer pill on the other tabs. The timer runs on end time, so a locked phone doesn't stop it. */
export function TimerPill() {
  const { timer } = fitState.use();
  const tab = appNav.use().tab;
  const [, tick] = useState(0);
  useEffect(() => { if (!timer) return; const iv = window.setInterval(() => tick((n) => n + 1), 500); return () => window.clearInterval(iv); }, [timer]);
  if (!timer || tab === "body") return null;
  const left = Math.max(0, (timer.end - Date.now()) / 1000);
  const done = !timer.on || left <= 0;
  return (
    <button className={"timer-pill" + (done ? " done" : "")} onClick={() => goTab("body")}>
      <I n="timer" /> {done ? `${timer.label} done — go` : <><b>{fmt(left)}</b> {timer.label}</>}
    </button>
  );
}

/** Under the River: today's Body plan, ready to drop in as blocks. */
export function BodyTray({ day }: { day: string }) {
  const { ready, ver } = fitState.use();
  const [plan, setPlan] = useState<FitPlan | null>(null);
  const [missing, setMissing] = useState(0);
  useEffect(() => {
    let live = true;
    const api = fitApi();
    if (!ready || !api) { setPlan(null); return; }
    let p: FitPlan | null = null;
    try { p = api.plan(day); } catch { p = null; }
    setPlan(p);
    if (p) void missingFromRiver(p).then((m) => { if (live) setMissing(m.length); });
    return () => { live = false; };
  }, [ready, ver, day]);
  if (!plan || !plan.blocks.length || !missing) return null;
  const main = plan.blocks.find((b) => b.key === "main");
  return (
    <section className="tray body-tray">
      <div className="sec-head">
        <span><I n="lift" /></span>
        <span className="grow">{plan.workout ? `${plan.workout} day` : "Rest day · stretch"}{main ? ` · ${main.steps.length} lifts` : ""}</span>
        <button className="btn sm" onClick={() => { goTab("body"); if (main?.wid) fitApi()?.openWorkout(day, main.wid); else fitApi()?.openToday(day); }}><I n="lift" /> Open</button>
        <button className="btn sm" onClick={async () => { const u = await putPlanOnRiver(plan); setMissing(0); toast("🌊 On the River", u); }}><I n="river" /> Add</button>
      </div>
      <div className="detail tray-note">{plan.blocks.map((b) => `${b.icon} ${b.title}`).join(" · ")}</div>
    </section>
  );
}
