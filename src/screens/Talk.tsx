/* Talk to Perch (Dec 10): the ＋ opens a conversation. Type or speak; Perch says what it will do while you type,
   does everyday things right away (with Undo), and passes the rest to Claude. A task said first thing still
   works like Quick add: it's added, the sheet closes, a toast says where it went. */
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { addDays, today as todayKey } from "../lib/time";
import { dayWords } from "../ui/DayPicker";
import { onKeyboard } from "../lib/keyboard";
import { useDictation } from "../head/ui/ramble";
import { defaultsForRoute } from "../head/ui/capture";
import { goTab, openOverlay, openTask, useHeadData } from "../head/useHead";
import type { Task } from "../head/types";
import { Layer } from "../ui/Layer";
import { Icon } from "../ui/Icon";
import { Snap } from "../ui/Photos";
import { useToast } from "../lib/toast";
import * as T from "../lib/talk";
import { moneyOn, setFocus, useFocus } from "../lib/focus";
import { hush, prime, sayAnswer, speak, useCanSpeak } from "../lib/speak";

let state: { open: boolean; defaults?: Partial<Task>; route?: boolean } = { open: false };
const subs = new Set<() => void>();
/** Open Talk. `defaults` for a task said here (Today: today); `route`: take them from the Head page he's on. */
export function openTalk(o: { defaults?: Partial<Task>; route?: boolean } = {}) { state = { open: true, ...o }; subs.forEach((f) => f()); }
export function closeTalk() { state = { open: false }; subs.forEach((f) => f()); }
const useTalkOpen = () => useSyncExternalStore((cb) => { subs.add(cb); return () => { subs.delete(cb); }; }, () => state, () => state);

export function TalkHost() {
  const s = useTalkOpen();
  return s.open ? <TalkSheet defaults={s.defaults} route={s.route} /> : null;
}

/** What went on his calendar, as itself: the day on a tile, then what, when and where. */
function PlanCard({ c, onOpen }: { c: T.Card; onOpen?: () => void }) {
  const t = todayKey(), day = c.day;
  const when = c.kind ? c.time : `${day === t ? "Today" : day === addDays(t, 1) ? "Tomorrow" : dayWords(day, { today: t })} · ${c.time}`;
  const body = (
    <>
      {c.kind ? <span className="tc-tile tc-ic"><Icon n={c.kind === "shop" ? "groceries" : c.kind === "fact" ? "idea" : c.kind === "pray" ? "pray" : c.kind === "do" ? "perch" : "check"} size={18} tone={false} /></span>
        : <span className="tc-tile" aria-hidden><small>{dayWords(day, { short: true, today: t }).slice(0, 3)}</small><b>{+day.slice(8)}</b></span>}
      <span className="tc-main"><b>{c.title}</b><span>{when}</span>{c.place && <span>{c.place.charAt(0).toUpperCase() + c.place.slice(1)}</span>}</span>
    </>
  );
  return onOpen ? <button className="tcard" aria-label={`${c.title}, ${when}. ${c.kind ? "Open it" : "Change it"}`} onClick={onOpen}>{body}</button> : <div className="tcard">{body}</div>;
}

const STAMP = 60 * 60 * 1000;
function stamp(at: number): string {
  const d = new Date(at), now = new Date();
  const time = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  const same = d.toDateString() === now.toDateString();
  const y = new Date(now); y.setDate(now.getDate() - 1);
  if (same) return time;
  if (d.toDateString() === y.toDateString()) return `Yesterday ${time}`;
  return `${d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })} · ${time}`;
}

function TalkSheet(props: { defaults?: Partial<Task>; route?: boolean }) {
  const toast = useToast();
  const { data } = useHeadData();
  const [defaults] = useState<Partial<Task>>(() => (props.route ? defaultsForRoute(data) : props.defaults ?? {}));
  const thread = T.useThread();
  const [text, setText] = useState("");
  const [hint, setHint] = useState("");
  const [busy, setBusy] = useState(false);
  const [hello, setHello] = useState<{ line: string; chips: string[] } | null>(null);
  const sent = useRef(0);
  const ta = useRef<HTMLTextAreaElement>(null);
  const th = useRef<HTMLDivElement>(null);
  const hadUnread = useRef(T.unreadCount() > 0);
  const dict = useDictation((s) => setText((t) => (t ? t + " " : "") + s));
  // Heard so far, right in the box as he says it.
  const shown = dict.interim ? `${text}${text && !/\s$/.test(text) ? " " : ""}${dict.interim}` : text;
  const opts = { defaults };
  const f = useFocus(), voice = useCanSpeak();
  const [pic, setPic] = useState<{ file: File; url: string } | null>(null);
  const cam = useRef<HTMLInputElement>(null);
  useEffect(() => () => hush(), []);

  // Opening Talk reads Claude's answers; the keyboard comes up unless there's an answer to read first.
  useEffect(() => {
    T.markRead();
    if (!hadUnread.current) ta.current?.focus();
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") closeTalk(); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, []);
  useEffect(() => { T.markRead(); }, [thread.length]);

  // A quiet thread starts with hello: where the day is, and a few things to tap.
  const last = thread[thread.length - 1];
  const fresh = !last || Date.now() - last.at > 3 * STAMP;
  useEffect(() => {
    if (!fresh) return;
    let live = true;
    void (async () => {
      const line = await T.answer("next", "", (await import("../lib/time")).today()).catch(() => "");
      const chips = await T.suggestions().catch(() => ["Help"]);
      if (live) setHello({ line, chips });
    })();
    return () => { live = false; };
  }, [fresh]);

  // What Perch will do, under the box while he types.
  useEffect(() => {
    const t = shown.trim();
    if (!t) { setHint(""); return; }
    let live = true;
    const id = window.setTimeout(() => void T.previewOf(t).then((h) => { if (live) setHint(h); }).catch(() => undefined), t.length > 200 ? 350 : 120);
    return () => { live = false; window.clearTimeout(id); };
  }, [shown]);

  // Grow with what's typed; keep the newest words in view.
  useLayoutEffect(() => { const el = ta.current; if (el) { el.style.height = "auto"; el.style.height = Math.min(el.scrollHeight + 2, 160) + "px"; el.scrollTop = el.scrollHeight; } }, [shown]);
  useLayoutEffect(() => { th.current?.scrollTo({ top: th.current.scrollHeight }); }, [thread.length, hello]);
  useEffect(() => onKeyboard(() => window.setTimeout(() => th.current?.scrollTo({ top: th.current.scrollHeight }), 30)), []); // the keyboard came up: newest in sight

  const send = async (said?: string) => {
    if (busy) return;
    // Still listening? Stop, and wait for the last words: they're part of it.
    const tail = !said && (dict.on || dict.interim) ? await dict.finish() : "";
    const t = (said ?? `${text} ${tail}`).replace(/\s+/g, " ").trim();
    if (!t && !pic) return;
    if (pic && !said) {
      const x = pic; setPic(null); setBusy(true); setText(""); setHint("");
      try { await T.sayPhoto(t, x.file, opts); } finally { setBusy(false); URL.revokeObjectURL(x.url); }
      return;
    }
    if (f.aloud || /\b(read|brief|out loud|sing|play|tell me my)\b/i.test(t)) prime(); // inside the tap, so it can speak a moment later (and never touches his music otherwise)
    setBusy(true); setText(""); setHint("");
    try {
      const first = sent.current === 0 && !said;
      sent.current++;
      const r = await T.say(t, opts);
      // A list (Dec 14, "This is my to-do list for tomorrow…"): the dump opens, already sorting it.
      if (r.intent.k === "dump" && r.intent.strong) { closeTalk(); await T.openDumpSorting(r.intent.text); return; }
      // "Close the day", "start my morning", "brain dump" (Dec 26): it opens.
      if (r.intent.k === "open") {
        closeTalk();
        if (r.intent.what === "settings") goTab("settings");
        else if (r.intent.what === "money") goTab(moneyOn() ? "money" : "settings"); // off: the switch is there
        else if (r.intent.what === "bills") void import("./Bills").then((m) => m.openBills());
        else openOverlay(r.intent.what, r.intent.what === "brief" ? { auto: true, day: r.intent.day } : {});
        return;
      }
      if (r.intent.k === "list" && r.intent.ask.do === "open") { const id = r.reply.chips?.[0]?.arg?.split(":")[1]; if (id) { closeTalk(); openOverlay("list", { id }); return; } }
      // Quick add, as before: a task said first thing goes in and the sheet steps aside. Not when there's something to see: he had
      // it already, the hour was a guess, or there's a number to call.
      const look = r.reply.chips?.some((c) => c.act === "second" || c.act === "fliptask" || c.act === "sms");
      if (first && !look && r.intent.k === "task" && (r.intent as { sure: boolean }).sure) {
        const undo = T.undoFor(r.reply.id);
        toast(r.reply.text.replace(/^Added: /, "Added · ").replace(/\.$/, ""), undo);
        closeTalk();
        sayAnswer(r.reply.text);
        return;
      }
      sayAnswer(r.reply.text);
    } finally { setBusy(false); }
    window.setTimeout(() => ta.current?.focus(), 0);
  };
  const tapHello = (c: string) => void send(c);
  const tap = async (m: T.Msg, c: T.Chip) => {
    if (c.act === "dump" || (c.act === "open" && c.arg === "money")) closeTalk();
    await T.tapChip(m.id, c, opts);
  };

  return (
    <Layer><div className="scrim" onClick={closeTalk}>
      <div className="sheet talk" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Talk to Perch">
        <div className="talk-top">
          <span className="talk-name"><Icon n="perch" size={18} /> Perch</span>
          {voice && <button className={"talk-loud" + (f.aloud ? " on" : "")} aria-pressed={f.aloud} aria-label={f.aloud ? "Answers out loud: on" : "Answers out loud: off"} onClick={() => { prime(); if (f.aloud) hush(); setFocus({ aloud: !f.aloud }); if (!f.aloud) void speak(["Okay. I'll answer out loud."]); }}><Icon n={f.aloud ? "sound" : "soundoff"} size={19} tone={false} /></button>}
          <button className="talk-dump" onClick={() => { closeTalk(); openOverlay("dump"); }}><Icon n="layers" size={16} tone={false} /> Empty your head</button>
          <button className="sheet-x" aria-label="Close" onClick={closeTalk}><Icon n="close" size={18} tone={false} /></button>
        </div>
        <div className="talk-th" ref={th} aria-live="polite" onLoadCapture={() => { const e = th.current; if (e && e.scrollHeight - e.scrollTop - e.clientHeight < 320) e.scrollTo({ top: e.scrollHeight }); }}>
          {thread.map((m, i) => {
            const prev = thread[i - 1];
            return (
              <div key={m.id}>
                {(!prev || m.at - prev.at > STAMP) && <div className="talk-when">{stamp(m.at)}</div>}
                <div className={"tb " + m.who}>
                  {m.from === "claude" && <span className="tb-from">Claude</span>}
                  {m.cards?.length ? <div className="tcards">{m.cards.map((c, k) => <PlanCard key={k} c={c} onOpen={c.id && m.chips?.some((x) => x.act === "change" && x.arg === c.id) ? () => void tap(m, { label: "Change", act: "change", arg: c.id }) : c.task && data.tasks.has(c.task) ? () => { closeTalk(); openTask(c.task!); } : undefined} />)}</div> : null}
                  {(!m.cards?.length || m.note) && <div className={"tb-x" + (m.cards?.length ? " tb-note" : "")}>{m.cards?.length ? m.note : m.text}</div>}
                  {!!m.pics?.length && <div className="tb-pics">{m.pics.map((x) => <Snap key={x} id={x} size={m.pics!.length === 1 ? 180 : 84} />)}</div>}
                  {m.wait && <span className="tb-wait"><Icon n="timer" size={14} tone={false} /> Waiting for Claude</span>}
                </div>
                {!!m.chips?.length && m.who === "nest" && (
                  <div className="talk-chips">
                    {m.chips.map((c) => <button key={c.label} className="chip" onClick={() => void tap(m, c)}>{c.act === "undo" && <Icon n="undo" size={14} tone={false} />}{c.label}</button>)}
                  </div>
                )}
              </div>
            );
          })}
          {fresh && hello && (
            <div className="talk-hello">
              <h2>{T.greeting()}</h2>
              {hello.line && <p>{hello.line}</p>}
              <div className="talk-chips">
                {hello.chips.map((c) => <button key={c} className="chip" onClick={() => tapHello(c)}>{c}</button>)}
              </div>
            </div>
          )}
        </div>
        <div className="talk-foot">
          {(hint || dict.on) && <div className="talk-hint" aria-live="polite">{dict.on && <span className="talk-ear"><i /><i /><i /></span>}{hint || "Listening"}</div>}
          {pic && <div className="talk-pic"><img src={pic.url} alt="" /><span>{text.trim() ? "Remembers it with your words" : "Say what it is, or just send it"}</span><button className="iconbtn" aria-label="Take the photo off" onClick={() => setPic(null)}><Icon n="close" size={16} tone={false} /></button></div>}
          <div className="talk-box">
            {shown.length < 25 && !dict.on && <button className="iconbtn talk-cam" aria-label="Add a photo" onClick={() => cam.current?.click()}><Icon n="camera" size={20} tone={false} /></button>}
            <input ref={cam} type="file" accept="image/*" hidden onChange={(e) => { const x = e.target.files?.[0]; e.target.value = ""; if (x) { setPic({ file: x, url: URL.createObjectURL(x) }); ta.current?.focus(); } }} />
            <textarea ref={ta} className={"talk-in" + (dict.on ? " hearing" : "")} rows={1} value={shown} aria-label="Say something to Perch" placeholder={dict.on ? "Go ahead" : "Ask or tell me"}
              onChange={(e) => { if (dict.on || dict.interim) dict.drop(); setText(e.target.value.replace(/\n/g, " ")); }}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); void send(); } }} />
            {dict.supported && (
              <button className={"iconbtn" + (dict.on ? " on" : "")} aria-label={dict.on ? "Stop listening" : "Speak"} aria-pressed={dict.on} onClick={() => (dict.on ? dict.stop() : dict.start())}>
                <Icon n={dict.on ? "pause" : "mic"} size={20} tone={false} />
              </button>
            )}
            <button className="iconbtn send" aria-label="Send" disabled={(!shown.trim() && !pic) || busy} onClick={() => void send()}><Icon n="arrow" size={20} tone={false} /></button>
          </div>
        </div>
      </div>
    </div></Layer>
  );
}
