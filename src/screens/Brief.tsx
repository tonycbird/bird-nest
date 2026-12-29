/* "Read me my day" (Dec 26): the bird sings it, line by line, big enough to follow from across the kitchen. Opened from the
   Morning, from Talk ("read me my day", "read me tomorrow"), or a Siri shortcut (?open=brief). */
import { useEffect, useRef, useState } from "react";
import { closeOverlay } from "../head/useHead";
import { FlowShell } from "../head/ui/flows";
import { briefFor } from "../lib/brief";
import { addDays, today as todayKey } from "../lib/time";
import { canSpeak, hush, prime, speak, useSpeaking } from "../lib/speak";
import { Bird } from "../ui/Bird";
import { I } from "../ui/Icon";

export function BriefFlow({ day, auto }: { day?: string; auto?: boolean }) {
  const which = day === "tomorrow" ? addDays(todayKey(), 1) : todayKey();
  const [lines, setLines] = useState<string[] | null>(null);
  const [heard, setHeard] = useState(false);
  const s = useSpeaking(), box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let live = true;
    void briefFor(which).then((l) => { if (!live) return; setLines(l); if (auto && canSpeak()) { setHeard(true); void speak(l); } }).catch(() => { if (live) setLines(["I couldn't put your day together just now. Try again in a moment."]); });
    return () => { live = false; hush(); };
  }, [which, auto]);
  useEffect(() => { if (s.on) box.current?.children[s.line]?.scrollIntoView({ block: "center", behavior: "smooth" }); }, [s.on, s.line]);
  const play = () => { prime(); setHeard(true); if (lines) void speak(lines); };
  return (
    <FlowShell title={day === "tomorrow" ? "Tomorrow, out loud" : "Your day, out loud"} onClose={() => { hush(); closeOverlay(); }}
      foot={canSpeak() ? <><span className="grow" />{s.on ? <button className="btn" onClick={hush}><I n="pause" tone={false} /> Stop</button> : <button className="btn primary" disabled={!lines} onClick={play}><I n="play" tone={false} /> {heard ? "Again" : "Play"}</button>}</> : <><span className="grow" /><button className="btn primary" onClick={closeOverlay}>Done</button></>}>
      <div className={"br-bird" + (s.on ? " on" : "")} aria-hidden="true"><svg className="br-wire" viewBox="0 0 340 154" preserveAspectRatio="none"><path d="M0 104Q170 128 340 98" /></svg><Bird size={128} sing={s.on} eye={s.on ? "happy" : "open"} />{s.on && <><i>♪</i><i>♫</i><i>♪</i></>}</div>
      <div className={"br-lines" + (s.on ? " on" : "")} ref={box}>{(lines ?? []).map((l, i) => <p key={i} className={s.on ? (i === s.line ? "now" : i < s.line ? "past" : "") : ""}>{l}</p>)}</div>
    </FlowShell>
  );
}
