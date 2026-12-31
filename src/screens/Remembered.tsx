/* What Perch remembers (Dec 26, X1): everything he's told it, newest first. Type to find one, tap to fix or take it off.
   Codes keep their digits covered here until he opens one. Opens from Talk ("what do you remember?") and, once there's
   something in it, from the side panel. */
import { useMemo, useRef, useState, useEffect } from "react";
import { hear } from "../lib/hear";
import { DayField } from "../ui/DayPicker";
import { covered, factStore, find, remember, SECRET, useFacts, type Fact } from "../lib/remember";
import { comingUp, dateSaid, dateStore, keepDate, mdWord, nameOf, nextOf, seenDate, useDates, whenIn, type KeptDate } from "../lib/dates";
import * as H from "../head/store";
import { keyLabel, today as todayKey } from "../lib/time";
import { toast } from "../lib/toast";
import { openSheet, type SheetProps } from "../head/ui/sheets";
import { closeOverlay } from "../head/useHead";
import { Layer } from "../ui/Layer";
import { PhotoStrip, Thumb } from "../ui/Photos";
import { newId } from "../lib/items";
import { I, Icon } from "../ui/Icon";

const when = (day: string) => (day === todayKey() ? "today" : keyLabel(day).split(" · ")[1] ?? day);

function FactSheet({ id, done }: SheetProps & { id: string }) {
  const f = useFacts().find((x) => x.id === id);
  const [text, setText] = useState<string | null>(null);
  // What he typed is kept however the sheet closes.
  const latest = useRef({ f, text }); latest.current = { f, text };
  const save = async () => { const l = latest.current; const t = l.text?.replace(/\s+/g, " ").trim(); if (l.f && t && t !== l.f.text) await factStore.save({ ...l.f, text: t, was: l.f.text, at: Date.now(), added: todayKey() }); };
  useEffect(() => () => { void save(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!f) return <p className="quiet">This one's been taken off.</p>;
  return (
    <>
      <h2>Remembered</h2>
      <textarea className="field rm-text" rows={f.photos?.length ? 2 : 3} autoFocus={f.text === "Photo"} placeholder="What is it?" value={text ?? (f.text === "Photo" ? "" : f.text)} aria-label="What to remember" onChange={(e) => setText(e.target.value)} />
      <PhotoStrip owner={{ kind: "fact", id: f.id }} photos={f.photos ?? []} big={(f.photos?.length ?? 0) === 1} />
      <p className="quiet rm-meta">Told {when(f.added)}{f.was ? ` · before: ${f.was}` : ""}</p>
      <div className="sheet-actions">
        <button className="btn" onClick={async () => { latest.current.text = null; const u = await factStore.remove(f.id); done(undefined); toast("Forgotten", u); }}><I n="trash" /> Forget it</button>
        <button className="btn primary" onClick={() => done(undefined)}>Done</button>
      </div>
    </>
  );
}
export const openFact = (id: string) => openSheet(FactSheet, { id });

/* ---------- dates: birthdays, anniversaries ---------- */
function DateSheet({ id, done }: SheetProps & { id: string }) {
  const d = useDates().find((x) => x.id === id);
  if (!d) return <p className="quiet">This one's been taken off.</p>;
  const n = nextOf(d, todayKey()), y = +n.day.slice(0, 4);
  return (
    <>
      <h2>{nameOf(d)}</h2>
      <p className="lede">{n.days === 0 ? "Today." : `${mdWord(d.md)} · ${n.days} ${n.days === 1 ? "day" : "days"} away`}{n.nth ? ` · ${/birthday/i.test(d.what) ? `turning ${n.nth}` : `${n.nth} years`}` : ""}</p>
      <div className="kv"><span style={{ whiteSpace: "nowrap" }}>The day</span><DayField label="The day" className="df-in" noYear value={`${d.md === "02-29" ? 2024 : y}-${d.md}`} onPick={(v) => { if (v) void dateStore.save({ ...d, md: v.slice(5), seen: [] }); }} /></div>
      <div className="kv"><span>{/birthday/i.test(d.what) ? "Year born" : "Year it started"}</span><input type="number" inputMode="numeric" className="field sm" style={{ width: 110 }} placeholder="Optional" aria-label="Year" defaultValue={d.year ?? ""} onBlur={(e) => { const v = +e.target.value; void dateStore.save({ ...d, year: v > 1900 && v <= y ? v : null }); }} /></div>
      <div className="sheet-actions">
        <button className="btn" onClick={async () => { const u = await dateStore.remove(d.id); done(undefined); toast("Forgotten", u); }}><I n="trash" /> Forget it</button>
        <button className="btn primary" onClick={() => done(undefined)}>Done</button>
      </div>
    </>
  );
}
/** On Today: a week ahead, then on the day. */
export function DatesLine({ today }: { today: string }) {
  const x = comingUp(useDates(), today)[0];
  if (!x) return null;
  const { d } = x, bday = /birthday/i.test(d.what), who = d.who;
  const sms = `sms:${/iPhone|iPad|Mac/.test(navigator.userAgent) ? "&" : "?"}body=${encodeURIComponent(bday ? "Happy birthday!" : `Happy ${d.what}!`)}`;
  return (
    <div className="nx nx-strip dd-strip dd-ask">
      <span className="nx-l">{x.days ? "Soon" : "Today"}</span><span className="nx-t" />
      <span className="nx-ic"><Icon n="gift" size={16} /></span>
      <span className="dd-body"><b>{nameOf(d)}{x.days ? ` is ${whenIn(x)}` : bday && x.nth && who ? `: ${who} turns ${x.nth}` : ""}</b>
        <span className="dd-chips">
          {x.days === 0 && who && <a className="chip" href={sms} onClick={() => void seenDate(d.id, x.key)}>Text {who.split(" ")[0]}</a>}
          {x.days > 0 && <button className="chip" onClick={async () => { const t = await H.createTask({ title: `Get something for ${nameOf(d).charAt(0) === "Y" && !who ? nameOf(d).toLowerCase() : nameOf(d)}`, when: today }); const u = await seenDate(d.id, x.key); toast("On today's list", async () => { await H.deleteTask(t.id); await u(); }); }}>Add a task</button>}
          <button className="chip" onClick={async () => { const u = await seenDate(d.id, x.key); toast(x.days ? "I'll say so on the day too" : "Got it", u); }}>Got it</button>
        </span>
      </span>
    </div>
  );
}

export function Remembered() {
  const all = useFacts();
  const dates = useDates();
  const [text, setText] = useState("");
  const soon = useMemo(() => dates.map((d) => ({ d, n: nextOf(d, todayKey()) })).filter((x) => !text.trim() || nameOf(x.d).toLowerCase().includes(text.trim().toLowerCase())).sort((a, b) => a.n.days - b.n.days), [dates, text]);
  const list = useMemo(() => {
    const s = [...all].sort((a, b) => b.at - a.at);
    const q = text.trim();
    if (!q) return s;
    const low = q.toLowerCase(), hits = new Set(find(q, all).map((h) => h.it.id));
    return s.filter((f) => hits.has(f.id) || f.text.toLowerCase().includes(low));
  }, [all, text]);
  const add = async () => {
    const t = text.trim();
    if (!t) return;
    const kd = dateSaid(hear(t, todayKey()));
    if (kd) { const { undo } = await keepDate(kd); setText(""); toast("Every year from now on", undo); return; }
    if (SECRET.test(t)) { toast("Passwords and cards belong in a password manager."); return; }
    const { before, undo } = await remember(t, todayKey());
    setText("");
    toast(before ? "Updated" : "Got it", undo);
  };
  const cam = useRef<HTMLInputElement>(null);
  // Snap first, words after: the photo is kept at once, then he says what it is.
  const snap = async (file: File) => {
    const fact: Fact = { id: newId(), text: text.trim() || "Photo", added: todayKey(), at: Date.now() };
    await factStore.save(fact);
    try { await H.addPhoto({ kind: "fact", id: fact.id }, file); } catch (e) { await factStore.remove(fact.id); toast((e as Error).message); return; }
    setText(""); void openFact(fact.id);
  };
  const row = (f: Fact) => (
    <button key={f.id} className="rm-row" onClick={() => void openFact(f.id)}>
      {f.photos?.[0] && <Thumb id={f.photos[0]} />}<span className="grow">{covered(f.text)}</span><Icon n="chevR" size={16} tone={false} />
    </button>
  );
  const dateRow = ({ d, n }: { d: KeptDate; n: ReturnType<typeof nextOf> }) => (
    <button key={d.id} className="rm-row" onClick={() => void openSheet(DateSheet, { id: d.id })}>
      <span className="grow">{nameOf(d)}<small className="cl-when">{mdWord(d.md)}{n.days <= 60 ? ` · ${n.days === 0 ? "today" : `in ${n.days} ${n.days === 1 ? "day" : "days"}`}` : ""}</small></span><Icon n="chevR" size={16} tone={false} />
    </button>
  );
  return (
    <Layer><div className="scrim" onClick={closeOverlay}>
      <div className="sheet has-x tall remembered" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="What Perch remembers">
        <button className="sheet-x" aria-label="Close" onClick={closeOverlay}><Icon n="close" size={18} tone={false} /></button>
        <h2>Remembered</h2>
        <p className="lede">{all.length ? "Ask in Talk any time: “what size is the furnace filter?”" : "Sizes, codes, where things are. Say it once: “remember the PF furnace filter is 20x25x4”."}</p>
        <div className="row mo-add">
          <input className="field" placeholder={all.length ? "Find one, or add one" : "Add something to remember"} value={text} aria-label="Find or add something to remember"
            enterKeyHint="done" onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void add(); }} />
          <button className="btn" aria-label="Remember a photo" onClick={() => cam.current?.click()}><Icon n="camera" size={20} tone={false} /></button>
          <input ref={cam} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void snap(f); }} />
          <button className="btn" aria-label="Remember this" disabled={!text.trim()} onClick={() => void add()}><I n="plus" /></button>
        </div>
        {list.length > 0 && <div className="rm-list">{list.map(row)}</div>}
        {soon.length > 0 && <><div className="lbl rm-lbl">Dates</div><div className="rm-list">{soon.map(dateRow)}</div></>}
        {!list.length && !soon.length && all.length + dates.length > 0 && <p className="quiet rm-none">Nothing like that yet. Tap + to keep it.</p>}
      </div>
    </div></Layer>
  );
}
