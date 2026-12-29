import { useEffect, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { blocksFor, loadWeek } from "../lib/week";
import { today } from "../lib/time";
import { helperReady, pushSupport, setBrief, setPushPrefs, testPush, turnOffPush, turnOnPush, usePushPrefs, type LinkResult, type TurnOnResult } from "../lib/push";
import { useHeadSettings } from "../head/useHead";
import { shortTime } from "../lib/time";
import { useToast } from "../lib/toast";
import { I } from "../ui/Icon";
import { setFocus, useFocus } from "../lib/focus";
import { setSetting, useSetting } from "../lib/settings";
import { DAY_DEFAULTS, type DayPrefs } from "../lib/autofill";

const LINK_WHY: Partial<Record<LinkResult, string>> = {
  signin: "Sign in first (Settings → Claude), then try again.",
  offline: "No connection. Try again with signal.",
  failed: "Couldn't link it yet. Try again in a minute.",
};
const WHY: Partial<Record<TurnOnResult, string>> = {
  denied: "Notifications are off for this app. Turn them on in iPhone Settings → Notifications.",
  offline: "No connection. Try again with signal.",
  failed: "Couldn't turn it on. Try again in a minute.",
};

/** Settings → Buzz: morning, the rest timer and shutdown, even with the phone locked. */
export function BuzzCard() {
  const p = usePushPrefs();
  const head = useHeadSettings();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState("");
  const [ready, setReady] = useState<"ok" | "nokey" | "mismatch" | null>(null);
  const [linkWhy, setLinkWhy] = useState("");
  const focus = useFocus();
  const dayP: DayPrefs = { ...DAY_DEFAULTS, ...useSetting<Partial<DayPrefs>>("day", {}) };
  const support = pushSupport();
  const wake = useLiveQuery(async () => blocksFor(await loadWeek(), today())[0]?.start ?? null, [], null);
  useEffect(() => { if (p.on) void helperReady().then(setReady); }, [p.on]);

  async function on() {
    setBusy(true); setWhy("");
    const r = await turnOnPush();
    setBusy(false);
    if (r === "ok") toast("🔔 Buzzing on");
    else setWhy(WHY[r] ?? "");
  }

  return (
    <>
      <div className="lbl">Buzz</div>
      <div className="card">
        {support === "install" && <p className="quiet">Open Perch from your Home Screen to turn this on.</p>}
        {support === "browser" && <p className="quiet">This browser can't buzz.</p>}
        {support === "ok" && !p.on && <>
          <p className="quiet" style={{ marginBottom: 10 }}>Your day brief, reminders, meeting changes and Close the day, even when your phone is locked.</p>
          <button className="btn primary" style={{ width: "100%" }} disabled={busy} onClick={() => void on()}><I n="bell" /> {busy ? "Turning on…" : "Turn on buzzing"}</button>
          {why && <p className="quiet" style={{ marginTop: 8, color: "var(--warn-ink)" }}>{why}</p>}
        </>}
        {support === "ok" && p.on && <>
          <label className="kv"><span><I n="calendar" /> Day brief · 5:00</span><input type="checkbox" checked={p.brief !== false} onChange={async (e) => { setLinkWhy(""); const r = await setBrief(e.target.checked); setLinkWhy(LINK_WHY[r] ?? ""); }} /></label>
          {p.brief !== false && <p className="quiet" style={{ margin: "2px 0 6px" }}>Your meetings and the day, in place of the morning buzz. Plus a buzz when a meeting is new or moves.</p>}
          {(linkWhy || (p.brief !== false && !p.linkedAt)) && <p className="quiet" style={{ marginBottom: 6, color: "var(--warn-ink)" }}>{linkWhy || "Not linked yet: sign in under Settings → Claude."}</p>}
          <label className="kv"><span><I n="later" /> Before each meeting · 10 min</span><input type="checkbox" checked={dayP.meetBuzz !== false} onChange={(e) => void setSetting("day", { ...dayP, meetBuzz: e.target.checked })} /></label>
          {p.brief === false && <label className="kv"><span><I n="morning" /> Morning{wake ? ` · ${shortTime(wake)}` : ""}</span><input type="checkbox" checked={p.morning !== false} onChange={(e) => setPushPrefs({ morning: e.target.checked })} /></label>}
          <label className="kv"><span><I n="bill" /> Bills · 2 days before and the day</span><input type="checkbox" checked={focus.bills} onChange={(e) => setFocus({ bills: e.target.checked })} /></label>
          <label className="kv"><span><I n="timer" /> Rest timer done</span><input type="checkbox" checked={p.rest} onChange={(e) => setPushPrefs({ rest: e.target.checked })} /></label>
          <label className="kv"><span><I n="bell" /> Reminders · at a task's time</span><input type="checkbox" checked={p.tasks !== false} onChange={(e) => setPushPrefs({ tasks: e.target.checked })} /></label>
          <label className="kv"><span><I n="shutdown" /> Close the day · {shortTime(head.shutdownTime)}</span><input type="checkbox" checked={p.shutdown} onChange={(e) => setPushPrefs({ shutdown: e.target.checked })} /></label>
          {ready === "nokey" && <p className="quiet" style={{ marginTop: 8, color: "var(--warn-ink)" }}>Almost: the push helper isn't ready yet.</p>}
          {ready === "mismatch" && <p className="quiet" style={{ marginTop: 8, color: "var(--warn-ink)" }}>Something's off with the push key. Tell Claude.</p>}
          <div className="sheet-actions" style={{ marginTop: 10 }}>
            <button className="btn" onClick={async () => { const r = await testPush(); toast(r.ok ? "🔔 Sent. Lock your phone to see it." : `⚠ Couldn't send · ${r.why}`); if (!r.ok) void helperReady().then(setReady); }}><I n="bell" /> Test</button>
            <button className="btn" onClick={async () => { await turnOffPush(); toast("Buzzing off"); }}><I n="quiet" /> Turn off</button>
          </div>
        </>}
      </div>
    </>
  );
}
