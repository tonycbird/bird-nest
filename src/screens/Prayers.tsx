/* His prayer list (Dec 12). His words: "One concept I think is key, is an ever going prayer list. Something that I add
   in prayers, and add notes for specifics."
   - Every open prayer stays on the list, in the order he added it, until it's answered or he takes it off.
   - The circle says "prayed today"; tapping the words opens the prayer: its words, notes for the specifics (dates,
     updates, what to ask for), Answered, Take off the list.
   - Answered ones are kept, newest first.
   Hold a prayer to move it up or down the list (his order is his priority).
   The same rows show in the Morning's Pray step. The whole list opens from Today (the praying-hands button), from
   Talk ("prayer list", "pray for…"), and from Head's More menu. */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { addPrayer, answered, answeredList, editPrayer, movePrayer, openPrayers, removePrayer, togglePrayed, usePrayers, type Prayer } from "../lib/morning";
import { today as todayKey, keyLabel } from "../lib/time";
import { toast } from "../lib/toast";
import { openSheet, type SheetProps } from "../head/ui/sheets";
import { closeOverlay } from "../head/useHead";
import { Layer } from "../ui/Layer";
import { I, Icon } from "../ui/Icon";

const when = (day: string, today: string) => (day === today ? "today" : keyLabel(day).split(" · ")[1] ?? day);
const firstLine = (s?: string) => (s ?? "").split("\n").map((x) => x.trim()).find(Boolean) ?? "";

/* ---------- a row: the circle is "prayed today", the words open it, a hold moves it ---------- */
/* Hold and move (Dec 12, his words: "be able to hold prayers and move them up in priority"). Press and hold a prayer
   for a moment: it lifts; slide it up or down and let go. A quick swipe still scrolls, and the tap that ends a hold
   never opens or checks anything. The list scrolls by itself near its top or bottom edge. */
const HOLD_MS = 380;
type Drag = { id: string; from: number; to: number; dy: number; h: number };
function scrollParent(el: HTMLElement | null): HTMLElement | null {
  for (let e = el?.parentElement ?? null; e; e = e.parentElement) {
    const o = getComputedStyle(e).overflowY;
    if ((o === "auto" || o === "scroll") && e.scrollHeight > e.clientHeight) return e;
  }
  return null;
}

export function PrayerRows({ items: given, day }: { items: Prayer[]; day: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  // Right after a drop, show the new order at once (the saved list catches up a moment later).
  const [pending, setPending] = useState<string[] | null>(null);
  const givenIds = given.map((p) => p.id).join("|");
  useEffect(() => { setPending(null); }, [givenIds]);
  const items = pending ? pending.map((id) => given.find((p) => p.id === id)).filter((p): p is Prayer => !!p) : given;
  const live = useRef<{ drag: Drag | null; mids: number[]; startY: number; scrollAt0: number; sc: HTMLElement | null; raf: number; y: number }>({ drag: null, mids: [], startY: 0, scrollAt0: 0, sc: null, raf: 0, y: 0 });
  const eatClick = useRef(false);
  const ids = items.map((p) => p.id).join("|");

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let timer = 0, press: { id: string; x: number; y: number } | null = null;
    const L = live.current;
    const rows = () => [...el.querySelectorAll<HTMLElement>(".mo-pray")];
    const place = (y: number) => {
      const d = L.drag; if (!d) return;
      const scrolled = L.sc ? L.sc.scrollTop - L.scrollAt0 : 0;
      const dy = y - L.startY + scrolled;
      const center = L.mids[d.from] + dy;
      let to = 0;
      L.mids.forEach((m, i) => { if (i !== d.from && m < center) to++; });
      L.drag = { ...d, dy, to };
      setDrag(L.drag);
    };
    const tick = () => { // scroll by itself near the edges while a prayer is lifted
      if (!L.drag) return;
      const sc = L.sc;
      if (sc) {
        const r = sc.getBoundingClientRect();
        const step = L.y < r.top + 70 ? -8 : L.y > r.bottom - 90 ? 8 : 0;
        if (step) { const before = sc.scrollTop; sc.scrollTop += step; if (sc.scrollTop !== before) place(L.y); }
      }
      L.raf = requestAnimationFrame(tick);
    };
    const lift = (id: string, y: number) => {
      const rs = rows();
      const i = rs.findIndex((r) => r.dataset.id === id);
      if (i < 0) return;
      L.mids = rs.map((r) => { const q = r.getBoundingClientRect(); return q.top + q.height / 2; });
      L.startY = y; L.y = y;
      L.sc = scrollParent(el); L.scrollAt0 = L.sc?.scrollTop ?? 0;
      L.drag = { id, from: i, to: i, dy: 0, h: rs[i].getBoundingClientRect().height };
      setDrag(L.drag);
      eatClick.current = true;
      try { navigator.vibrate?.(12); } catch { /* not on iPhone */ }
      L.raf = requestAnimationFrame(tick);
    };
    const drop = () => {
      cancelAnimationFrame(L.raf);
      const d = L.drag; L.drag = null; setDrag(null);
      if (d && d.to !== d.from) {
        const order = rows().map((r) => r.dataset.id!);
        const [m] = order.splice(d.from, 1); order.splice(d.to, 0, m);
        setPending(order);
        void movePrayer(d.id, d.to);
      }
      window.setTimeout(() => { eatClick.current = false; }, 60);
    };
    const begin = (target: EventTarget | null, x: number, y: number) => {
      const row = (target as HTMLElement | null)?.closest?.(".mo-pray") as HTMLElement | null;
      if (!row?.dataset.id) return;
      press = { id: row.dataset.id, x, y };
      window.clearTimeout(timer);
      timer = window.setTimeout(() => { if (press) lift(press.id, press.y); }, HOLD_MS);
    };
    const moveTo = (x: number, y: number, e: Event) => {
      if (L.drag) { e.preventDefault(); L.y = y; place(y); return; }
      if (press && (Math.abs(x - press.x) > 8 || Math.abs(y - press.y) > 8)) { window.clearTimeout(timer); press = null; } // a scroll, not a hold
    };
    const end = () => { window.clearTimeout(timer); press = null; if (L.drag) drop(); };
    // Touch (the iPhone): the move handler isn't passive, so a lifted prayer can stop the page from scrolling.
    const ts = (e: TouchEvent) => { if (e.touches.length === 1) begin(e.target, e.touches[0].clientX, e.touches[0].clientY); };
    const tm = (e: TouchEvent) => moveTo(e.touches[0].clientX, e.touches[0].clientY, e);
    const ctx = (e: Event) => { if (press || L.drag) e.preventDefault(); }; // no copy/select menu on a long press
    // Mouse (a computer).
    const md = (e: MouseEvent) => { if (e.button === 0) begin(e.target, e.clientX, e.clientY); };
    const mm = (e: MouseEvent) => moveTo(e.clientX, e.clientY, e);
    el.addEventListener("touchstart", ts, { passive: true });
    el.addEventListener("touchmove", tm, { passive: false });
    el.addEventListener("touchend", end); el.addEventListener("touchcancel", end);
    el.addEventListener("contextmenu", ctx);
    el.addEventListener("mousedown", md);
    window.addEventListener("mousemove", mm); window.addEventListener("mouseup", end);
    return () => {
      window.clearTimeout(timer); cancelAnimationFrame(L.raf);
      el.removeEventListener("touchstart", ts); el.removeEventListener("touchmove", tm);
      el.removeEventListener("touchend", end); el.removeEventListener("touchcancel", end);
      el.removeEventListener("contextmenu", ctx); el.removeEventListener("mousedown", md);
      window.removeEventListener("mousemove", mm); window.removeEventListener("mouseup", end);
    };
  }, [ids]);

  if (!items.length) return null;
  const shift = (i: number): number => {
    if (!drag) return 0;
    if (i === drag.from) return drag.dy;
    if (drag.from < drag.to && i > drag.from && i <= drag.to) return -drag.h;
    if (drag.to < drag.from && i >= drag.to && i < drag.from) return drag.h;
    return 0;
  };
  const guard = (f: () => void) => () => { if (eatClick.current) return; f(); };
  return (
    <div ref={box} className={"mo-prays" + (drag ? " moving" : "")}>
      {items.map((p, i) => {
        const on = p.last === day;
        const note = firstLine(p.notes);
        const y = shift(i);
        return (
          <div key={p.id} data-id={p.id} className={"mo-pray" + (on ? " on" : "") + (drag?.id === p.id ? " lifted" : "")}
            style={y ? { transform: `translateY(${y}px)` } : undefined}>
            <button className="mo-pray-c" aria-pressed={on} aria-label={`${on ? "Prayed" : "Pray"}: ${p.text}`} onClick={guard(() => void togglePrayed(p.id, day))}>
              <span className="mo-pray-ic"><Icon n={on ? "tick" : "pray"} size={17} tone={false} /></span>
            </button>
            <button className="mo-pray-t" onClick={guard(() => void openPrayer(p.id))} aria-label={`${p.text}${note ? `. ${note}` : ""}. Open. Hold to move`}>
              <b>{p.text}</b>
              {note && <small>{note}</small>}
            </button>
          </div>
        );
      })}
    </div>
  );
}

export function PrayerAdd({ autoFocus }: { autoFocus?: boolean }) {
  const [text, setText] = useState("");
  const add = async () => { if (text.trim()) { await addPrayer(text); setText(""); } };
  return (
    <div className="row mo-add">
      <input className="field" placeholder="Add someone or something" value={text} aria-label="Add to your prayer list" autoFocus={autoFocus}
        enterKeyHint="done" onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void add(); }} />
      <button className="btn" aria-label="Add" disabled={!text.trim()} onClick={() => void add()}><I n="plus" /></button>
    </div>
  );
}

export function AnsweredRows({ items, day }: { items: Prayer[]; day: string }) {
  if (!items.length) return null;
  return (
    <div className="mo-answered">
      <div className="lbl">Answered</div>
      {items.map((p) => (
        <button key={p.id} className="mo-ans" onClick={() => void openPrayer(p.id)}>
          <Icon n="star" size={15} /> <span className="grow">{p.text}</span><small>{when(p.answered!, day)}</small>
        </button>
      ))}
    </div>
  );
}

/* ---------- one prayer: its words and notes ---------- */
function Grow(props: { value: string; onChange: (v: string) => void; onBlur: () => void; label: string; className: string; placeholder?: string; oneLine?: boolean }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => { const el = ref.current; if (el) { el.style.height = "auto"; el.style.height = el.scrollHeight + "px"; } }, [props.value]);
  return (
    <textarea ref={ref} className={props.className} rows={1} value={props.value} aria-label={props.label} placeholder={props.placeholder}
      enterKeyHint={props.oneLine ? "done" : undefined}
      onChange={(e) => props.onChange(props.oneLine ? e.target.value.replace(/\s*\n+\s*/g, " ") : e.target.value)}
      onKeyDown={(e) => { if (props.oneLine && e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } }}
      onBlur={props.onBlur} />
  );
}

function PrayerSheet({ id, done }: SheetProps & { id: string }) {
  const all = usePrayers();
  const p = all.find((x) => x.id === id);
  const day = todayKey();
  const [text, setText] = useState<string | null>(null);
  const [notes, setNotes] = useState<string | null>(null);
  // Whatever he typed is kept, however the sheet closes (Done, ✕, a tap outside).
  const latest = useRef({ text, notes, p });
  latest.current = { text, notes, p };
  useEffect(() => () => { const l = latest.current; if (l.p && (l.text != null || l.notes != null)) void editPrayer(l.p.id, { text: l.text ?? undefined, notes: l.notes ?? undefined }); }, []);
  if (!p) return <p className="quiet">This prayer was taken off the list.</p>;
  const save = async () => { if (text != null || notes != null) await editPrayer(p.id, { text: text ?? undefined, notes: notes ?? undefined }); };
  const on = p.last === day;
  const meta = [`Added ${when(p.added, day)}`, p.answered ? `Answered ${when(p.answered, day)}` : p.last && p.last !== day ? `Last prayed ${when(p.last, day)}` : null].filter(Boolean).join(" · ");
  return (
    <>
      <Grow className="pr-title" label="Prayer" value={text ?? p.text} onChange={setText} onBlur={() => void save()} oneLine />
      <div className="pr-meta">
        <span>{meta}</span>
        {!p.answered && <button className={"pr-prayed" + (on ? " on" : "")} aria-pressed={on} onClick={() => void togglePrayed(p.id, day)}><Icon n={on ? "tick" : "pray"} size={15} tone={false} /> {on ? "Prayed today" : "Prayed"}</button>}
      </div>
      <Grow className="pr-notes" label="Notes" placeholder="Notes: the specifics, dates, updates" value={notes ?? p.notes ?? ""} onChange={setNotes} onBlur={() => void save()} />
      {!p.answered && openPrayers(all)[0]?.id !== p.id && (
        <button className="pr-top" onClick={async () => { await save(); await movePrayer(p.id, 0); toast("Moved to the top"); }}><I n="arrowUp" /> Move to the top</button>
      )}
      <div className="sheet-actions">
        {p.answered
          ? <button className="btn" onClick={async () => { await answered(p.id, null); toast("Back on the list"); }}><I n="undo" /> Back on the list</button>
          : <button className="btn" onClick={async () => { await save(); const u = await answered(p.id, day); done(undefined); toast("Answered. Kept below.", u); }}><I n="star" /> Answered</button>}
        <button className="btn primary" onClick={async () => { await save(); done(undefined); }}>Done</button>
      </div>
      <button className="pr-off" onClick={async () => { await save(); const u = await removePrayer(p.id); done(undefined); toast("Taken off the list", u); }}>Take off the list</button>
    </>
  );
}
export const openPrayer = (id: string) => openSheet(PrayerSheet, { id });

/* ---------- the whole list (from Today, Talk, Head) ---------- */
export function PrayerList() {
  const all = usePrayers();
  const day = todayKey();
  const list = openPrayers(all);
  const done = answeredList(all, day);
  const prayed = list.filter((p) => p.last === day).length;
  return (
    <Layer><div className="scrim" onClick={closeOverlay}>
      <div className="sheet has-x tall prayers" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Prayer list">
        <button className="sheet-x" aria-label="Close" onClick={closeOverlay}><Icon n="close" size={18} tone={false} /></button>
        <h2>Prayer list</h2>
        <p className="lede pr-lede">{list.length
          ? `${list.length} on your list${prayed ? ` · ${prayed} prayed for today` : ""}. Tap one for its notes; hold one to move it.`
          : "Who and what is on your heart? Add them once; they stay here until they're answered."}</p>
        <PrayerAdd />
        <div style={{ height: 12 }} />
        <PrayerRows items={list} day={day} />
        <AnsweredRows items={done} day={day} />
      </div>
    </div></Layer>
  );
}
