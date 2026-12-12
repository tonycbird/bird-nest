/* His prayer list (Dec 12). His words: "One concept I think is key, is an ever going prayer list. Something that I add
   in prayers, and add notes for specifics."
   - Every open prayer stays on the list, in the order he added it, until it's answered or he takes it off.
   - The circle says "prayed today"; tapping the words opens the prayer: its words, notes for the specifics (dates,
     updates, what to ask for), Answered, Take off the list.
   - Answered ones are kept, newest first.
   The same rows show in the Morning's Pray step. The whole list opens from Today (the praying-hands button), from
   Talk ("prayer list", "pray for…"), and from Head's More menu. */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { addPrayer, answered, answeredList, editPrayer, openPrayers, removePrayer, togglePrayed, usePrayers, type Prayer } from "../lib/morning";
import { today as todayKey, keyLabel } from "../lib/time";
import { toast } from "../lib/toast";
import { openSheet, type SheetProps } from "../head/ui/sheets";
import { closeOverlay } from "../head/useHead";
import { Layer } from "../ui/Layer";
import { I, Icon } from "../ui/Icon";

const when = (day: string, today: string) => (day === today ? "today" : keyLabel(day).split(" · ")[1] ?? day);
const firstLine = (s?: string) => (s ?? "").split("\n").map((x) => x.trim()).find(Boolean) ?? "";

/* ---------- a row: the circle is "prayed today", the words open it ---------- */
export function PrayerRows({ items, day }: { items: Prayer[]; day: string }) {
  if (!items.length) return null;
  return (
    <div className="mo-prays">
      {items.map((p) => {
        const on = p.last === day;
        const note = firstLine(p.notes);
        return (
          <div key={p.id} className={"mo-pray" + (on ? " on" : "")}>
            <button className="mo-pray-c" aria-pressed={on} aria-label={`${on ? "Prayed" : "Pray"}: ${p.text}`} onClick={() => void togglePrayed(p.id, day)}>
              <span className="mo-pray-ic"><Icon n={on ? "tick" : "pray"} size={17} tone={false} /></span>
            </button>
            <button className="mo-pray-t" onClick={() => void openPrayer(p.id)} aria-label={`${p.text}${note ? `. ${note}` : ""}. Open`}>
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
          ? `${list.length} on your list${prayed ? ` · ${prayed} prayed for today` : ""}. Tap one for its notes.`
          : "Who and what is on your heart? Add them once; they stay here until they're answered."}</p>
        <PrayerAdd />
        <div style={{ height: 12 }} />
        <PrayerRows items={list} day={day} />
        <AnsweredRows items={done} day={day} />
      </div>
    </div></Layer>
  );
}
