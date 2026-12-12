/* Talk to Perch (Dec 10): the ＋ opens a conversation. Type or speak; Perch says what it will do while you type,
   does everyday things right away (with Undo), and passes the rest to Claude. A task said first thing still
   works like Quick add: it's added, the sheet closes, a toast says where it went. */
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { onKeyboard } from "../lib/keyboard";
import { useDictation } from "../head/ui/ramble";
import { defaultsForRoute } from "../head/ui/capture";
import { openOverlay, useHeadData } from "../head/useHead";
import type { Task } from "../head/types";
import { Layer } from "../ui/Layer";
import { Icon } from "../ui/Icon";
import { useToast } from "../lib/toast";
import * as T from "../lib/talk";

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
  const opts = { defaults };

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
    const t = text.trim();
    if (!t) { setHint(""); return; }
    let live = true;
    const id = window.setTimeout(() => void T.previewOf(t).then((h) => { if (live) setHint(h); }).catch(() => undefined), 120);
    return () => { live = false; window.clearTimeout(id); };
  }, [text]);

  // Grow with what's typed; keep the newest words in view.
  useLayoutEffect(() => { const el = ta.current; if (el) { el.style.height = "auto"; el.style.height = Math.min(el.scrollHeight + 2, 160) + "px"; } }, [text]);
  useLayoutEffect(() => { th.current?.scrollTo({ top: th.current.scrollHeight }); }, [thread.length, hello]);
  useEffect(() => onKeyboard(() => window.setTimeout(() => th.current?.scrollTo({ top: th.current.scrollHeight }), 30)), []); // the keyboard came up: newest in sight

  const send = async (said?: string) => {
    const t = (said ?? text).trim();
    if (!t || busy) return;
    if (dict.on) dict.stop();
    setBusy(true); setText(""); setHint("");
    try {
      const first = sent.current === 0 && !said;
      sent.current++;
      const r = await T.say(t, opts);
      // Quick add, as before: a task said first thing goes in and the sheet steps aside.
      if (first && r.intent.k === "task" && (r.intent as { sure: boolean }).sure) {
        const undo = T.undoFor(r.reply.id);
        toast(r.reply.text.replace(/^Added: /, "Added · ").replace(/\.$/, ""), undo);
        closeTalk();
        return;
      }
    } finally { setBusy(false); }
    window.setTimeout(() => ta.current?.focus(), 0);
  };
  const tapHello = (c: string) => void send(c);
  const tap = async (m: T.Msg, c: T.Chip) => {
    if (c.act === "dump") closeTalk();
    await T.tapChip(m.id, c, opts);
  };

  return (
    <Layer><div className="scrim" onClick={closeTalk}>
      <div className="sheet talk" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Talk to Perch">
        <div className="talk-top">
          <span className="talk-name"><Icon n="perch" size={18} /> Perch</span>
          <button className="talk-dump" onClick={() => { closeTalk(); openOverlay("dump"); }}><Icon n="layers" size={16} tone={false} /> Empty your head</button>
          <button className="sheet-x" aria-label="Close" onClick={closeTalk}><Icon n="close" size={18} tone={false} /></button>
        </div>
        <div className="talk-th" ref={th} aria-live="polite">
          {thread.map((m, i) => {
            const prev = thread[i - 1];
            return (
              <div key={m.id}>
                {(!prev || m.at - prev.at > STAMP) && <div className="talk-when">{stamp(m.at)}</div>}
                <div className={"tb " + m.who}>
                  {m.from === "claude" && <span className="tb-from">Claude</span>}
                  <div className="tb-x">{m.text}</div>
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
          {(hint || dict.interim) && <div className="talk-hint">{dict.interim ? `Hearing · ${dict.interim}` : hint}</div>}
          <div className="talk-box">
            <textarea ref={ta} className="talk-in" rows={1} value={text} aria-label="Say something to Perch" placeholder="Ask, tell, or add a task"
              onChange={(e) => setText(e.target.value.replace(/\n/g, " "))}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); void send(); } }} />
            {dict.supported && (
              <button className={"iconbtn" + (dict.on ? " on" : "")} aria-label={dict.on ? "Stop listening" : "Speak"} aria-pressed={dict.on} onClick={() => (dict.on ? dict.stop() : dict.start())}>
                <Icon n={dict.on ? "pause" : "mic"} size={20} tone={false} />
              </button>
            )}
            <button className="iconbtn send" aria-label="Send" disabled={!text.trim() || busy} onClick={() => void send()}><Icon n="arrow" size={20} tone={false} /></button>
          </div>
        </div>
      </div>
    </div></Layer>
  );
}
