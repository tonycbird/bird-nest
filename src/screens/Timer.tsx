/* The timer on Today (Dec 26): counts down, and rings when it's up until he taps it. */
import { useEffect, useRef } from "react";
import { left, stopTimer, useTimer } from "../lib/timer";
import { joy } from "../lib/joy";
import { chirp } from "../lib/sound";
import { Icon } from "../ui/Icon";
import { useTick } from "./Jobs";

export function TimerLine() {
  const t = useTimer(), now = useTick(!!t), rung = useRef(0);
  const up = !!t && now >= t.at;
  useEffect(() => { if (!t || !up || rung.current === t.at) return; rung.current = t.at; if (Date.now() - t.at < 60_000) { joy("done"); chirp("closed", true); } }, [t, up]);
  if (!t || now - t.at > 30 * 60_000) return null; // long over: it steps aside
  return (
    <div className={"nx nx-strip tm-line" + (up ? " up" : "")} role="timer">
      <span className="nx-l">{up ? "Time's up" : "Timer"}</span><b className="jb-l-t">{up ? t.what || `${t.mins} min` : left(t.at - now)}</b><span className="jb-l-n">{up ? "" : t.what}</span>
      {!up && <span className="tm-bar" aria-hidden="true"><i style={{ width: `${Math.max(0, Math.min(100, ((t.at - now) / (t.mins * 60_000)) * 100))}%` }} /></span>}
      <button className="chip" onClick={() => void stopTimer()}><Icon n={up ? "tick" : "close"} size={15} tone={false} /> {up ? "Got it" : "Stop"}</button>
    </div>
  );
}
