/* The side panel (Dec 12). His words: "What if also instead of using the bottom bar, we do a side panel. Swipe to load
   into a side panel." His picks: it slides in from the left (a swipe from the left edge, or the menu button at the top
   left of each screen); it holds the places (Today, Head, Body, Money when it's on) and his rhythms (Morning, Prayer
   list, Plan your week, Bills), with Settings at the bottom; Talk floats at the bottom right on every screen.
   Where he is shows as a filled row with bold words (never color alone). A swipe left, a tap outside, Escape or a pick
   closes it. It never opens over a sheet or a flow, and the Body frame gets a thin edge strip so the swipe works there. */
import { useEffect, useRef } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../lib/db";
import { appNav, createStore, goTab, multi, nav, openOverlay, type AppTab } from "../head/useHead";
import { useFocus } from "../lib/focus";
import { useDays } from "../lib/days";
import { morningDone, openPrayers, usePrayers } from "../lib/morning";
import { useUnread } from "../lib/talk";
import { useFacts } from "../lib/remember";
import { useLists } from "../lib/lists";
import { useDates } from "../lib/dates";
import { owed, useJobs } from "../lib/jobs";
import { activePlans } from "../lib/study";
import { today as todayKey } from "../lib/time";
import * as C from "../head/core/clearhead.js";
import { openTalk } from "../screens/Talk";
import { Icon, type IconName } from "./Icon";
import { carrying } from "./pickup";

export const panel = createStore<{ open: boolean }>({ open: false });
export const openPanel = () => panel.set({ open: true });
export const closePanel = () => panel.set({ open: false });

/** The button at the top left of each screen. */
export function MenuButton() {
  return (
    <button className="menu-btn" aria-label="Open menu" onClick={openPanel}><Icon n="menu" size={22} tone={false} /></button>
  );
}

/** Something already covers the screen (a sheet, a flow, Talk, the step player): the panel waits. */
const covered = () => !!document.querySelector(".flow:not(.leaving), .scrim:not(.side-scrim):not(.leaving), .player:not(.leaving)");
const EDGE = 24;

export function SidePanel() {
  const { open } = panel.use();
  const tab = appNav.use().tab;
  const focus = useFocus();
  const prayers = usePrayers();
  const inbox = useLiveQuery(() => db.tasks.filter((t) => t.status === "open" && !t.areaId && !t.projectId && !t.list && !t.someday && !(t.due && !t.when)).count(), [], 0);
  const box = useRef<HTMLElement>(null);
  const scrim = useRef<HTMLDivElement>(null);
  const day = todayKey();

  // Swipe: right from the left edge opens it; left anywhere while it's open closes it. Follows the finger.
  useEffect(() => {
    let st: { x: number; y: number; t: number; mode: "h" | "v" | null; from: "edge" | "open"; off: number } | null = null;
    const width = () => box.current?.offsetWidth ?? 300;
    const paint = (off: number | null) => {
      const el = box.current, sc = scrim.current;
      if (!el || !sc) return;
      if (off == null) { el.style.transform = ""; el.style.transition = ""; sc.style.opacity = ""; sc.style.transition = ""; sc.style.pointerEvents = ""; return; }
      el.style.transition = "none"; sc.style.transition = "none";
      el.style.transform = `translateX(${off}px)`;
      sc.style.opacity = String(Math.max(0, 1 + off / width()));
      sc.style.pointerEvents = "auto";
    };
    const start = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      const { clientX: x, clientY: y } = e.touches[0];
      if (panel.get().open) st = { x, y, t: Date.now(), mode: null, from: "open", off: 0 };
      else if (x <= EDGE && !covered() && !multi.get().on) st = { x, y, t: Date.now(), mode: null, from: "edge", off: -width() };
    };
    const move = (e: TouchEvent) => {
      if (!st) return;
      if (carrying()) { st = null; return; } // his hands are full
      const dx = e.touches[0].clientX - st.x, dy = e.touches[0].clientY - st.y;
      if (!st.mode) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        st.mode = Math.abs(dx) > Math.abs(dy) * 1.2 ? "h" : "v";
        if (st.mode === "v" || (st.from === "edge" && dx < 0)) { st = null; return; }
      }
      e.preventDefault();
      const w = width();
      st.off = st.from === "edge" ? Math.min(0, -w + dx) : Math.min(0, Math.max(-w, dx));
      paint(st.off);
    };
    const end = () => {
      if (!st) return;
      const s = st; st = null;
      if (!s.mode) return; // a tap: the buttons handle it
      const w = width(), speed = (s.off - (s.from === "edge" ? -w : 0)) / Math.max(1, Date.now() - s.t); // px per ms, + is opening
      const shown = 1 + s.off / w;
      const toOpen = speed > 0.45 ? true : speed < -0.45 ? false : shown > 0.4;
      paint(null);
      panel.set({ open: toOpen });
    };
    document.addEventListener("touchstart", start, { passive: true, capture: true });
    document.addEventListener("touchmove", move, { passive: false, capture: true });
    document.addEventListener("touchend", end, { capture: true });
    document.addEventListener("touchcancel", end, { capture: true });
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && panel.get().open) closePanel(); };
    window.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("touchstart", start, { capture: true });
      document.removeEventListener("touchmove", move, { capture: true });
      document.removeEventListener("touchend", end, { capture: true });
      document.removeEventListener("touchcancel", end, { capture: true });
      window.removeEventListener("keydown", key);
    };
  }, []);

  // Moving the focus in and back out, for VoiceOver and keyboards.
  useEffect(() => {
    if (open) (box.current?.querySelector(".side-i.on, .side-i") as HTMLElement | null)?.focus({ preventScroll: true });
  }, [open]);

  const place = (t: AppTab, icon: IconName, label: string, meta?: string | number) => {
    const on = tab === t;
    return (
      <button key={t} className={"side-i" + (on ? " on" : "")} aria-current={on ? "page" : undefined} onClick={() => { goTab(t); closePanel(); }}>
        <span className="side-ic"><Icon n={icon} size={19} tone={on} /></span>
        <span className="side-w">{label}</span>
        {meta ? <span className="side-m">{meta}</span> : null}
      </button>
    );
  };
  const rhythm = (key: string, icon: IconName, label: string, run: () => void, meta?: string | number) => (
    <button key={key} className="side-i" onClick={() => { closePanel(); run(); }}>
      <span className="side-ic"><Icon n={icon} size={19} tone={false} /></span>
      <span className="side-w">{label}</span>
      {meta ? <span className="side-m">{meta}</span> : null}
    </button>
  );
  const praying = openPrayers(prayers).length;
  const plans = useLiveQuery(async () => { await db.tasks.where("status").equals("open").count(); return (await db.settings.where("key").startsWith("study:").count()) ? (await activePlans()).length : 0; }, [], 0);
  const jobs = useJobs();
  const kept = useDates().length;
  const facts = useFacts().length, lists = useLists().length;
  const morningMeta = morningDone(day) ? "Done" : undefined;
  const days = useDays();
  const evening = new Date().getHours() >= 17; // after 5 PM, Close the day leads (N4)
  const closeDay = rhythm("close", "shutdown", "Close the day", () => { goTab("today"); openOverlay("shutdown"); }, days[day]?.close ? "Done" : undefined);

  return (
    <>
      <div ref={scrim} className={"side-scrim" + (open ? " on" : "")} onClick={closePanel} aria-hidden="true" />
      <aside ref={box} className={"side" + (open ? " on" : "")} aria-label="Menu" aria-hidden={!open} inert={!open ? true : undefined}>
        <div className="side-top">
          <img className="side-mark" src={`${import.meta.env.BASE_URL}icons/icon-192.png`} alt="" width={36} height={36} />{/* his icon (Dec 12) */}
          <b>Perch</b>
          <button className="side-x" aria-label="Close menu" onClick={closePanel}><Icon n="close" size={18} tone={false} /></button>
        </div>
        <nav className="side-nav" aria-label="Places">
          {place("today", "today", "Today")}
          {place("head", "head", "Head", inbox || undefined)}
          {(focus.extras || tab === "body") && place("body", "body", "Body")}
          {focus.money && place("money", "coin", "Money")}
        </nav>
        <div className="side-line" />
        <nav className="side-nav" aria-label="Rhythms">
          {evening && closeDay}
          {rhythm("morning", "today", "Morning", () => { goTab("today"); openOverlay("morning"); }, morningMeta)}
          {!evening && closeDay}
          {rhythm("prayers", "pray", "Prayer list", () => openOverlay("prayers"), praying || undefined)}
          {rhythm("jobs", "job", "Jobs", () => openOverlay("jobs"), owed(jobs).length || undefined)}
          {rhythm("lists", "tick", "Checklists", () => openOverlay("lists"), lists || undefined)}
          {plans > 0 && rhythm("study", "study", "Study plan", () => openOverlay("study"), plans)}
          {facts + kept > 0 && rhythm("remembered", "idea", "Remembered", () => openOverlay("remembered"), facts + kept)}
          {rhythm("week", "calendar", "Plan your week", () => { goTab("today"); openOverlay("week"); })}
          {rhythm("bills", "bill", "Bills", () => { goTab("today"); void import("../screens/Bills").then((m) => m.openBills()); })}
        </nav>
        <div className="grow" />
        <nav className="side-nav side-foot">
          {place("settings", "settings", "Settings")}
        </nav>
      </aside>
    </>
  );
}

/** Talk, floating at the bottom right on every screen (his pick, Dec 12). */
export function TalkButton() {
  const tab = appNav.use().tab;
  const selecting = multi.use().on;
  const overlay = nav.use().overlay;
  const unread = useUnread();
  if (selecting || overlay) return null;
  return (
    <button className="talk-fab" aria-label={unread ? "Talk to Perch, new message" : "Talk to Perch"}
      onClick={() => openTalk(tab === "today" ? { defaults: { when: C.today() } } : tab === "head" ? { route: true } : {})}>
      <Icon n="talk" size={24} tone={false} />
      {unread > 0 && <span className="add-dot" aria-hidden="true" />}
    </button>
  );
}

/** On Body the Fitness screens live in a frame that keeps its own touches: a thin strip at the left edge catches the swipe. */
export function EdgeGrab() {
  const tab = appNav.use().tab;
  const { open } = panel.use();
  if (tab !== "body" || open) return null;
  return <div className="edge-grab" aria-hidden="true" />;
}
