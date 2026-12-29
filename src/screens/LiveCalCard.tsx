/* Settings → Your day → Live calendar (ROADMAP N2). Paste once; Perch reads Google every 15 minutes. */
import { useEffect, useState } from "react";
import { CLOUD } from "../lib/supabase";
import { liveLink, liveStatus, liveUnlink, looksPrivate, readAgo, whyNot, type LiveCal } from "../lib/livecal";
import { syncNow } from "../lib/sync";
import { useToast } from "../lib/toast";
import { I } from "../ui/Icon";

export function LiveCalCard() {
  const toast = useToast();
  const [st, setSt] = useState<LiveCal | null>(null);
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  useEffect(() => {
    if (!CLOUD) return;
    let live = true;
    void liveStatus().then((r) => { if (live && r.ok && r.data) setSt(r.data as LiveCal); });
    return () => { live = false; };
  }, []);
  if (!CLOUD) return null;

  const connect = async () => {
    if (!looksPrivate(url)) { setNote("That isn't the secret address. It ends in basic.ics and has \"private\" in it."); return; }
    setBusy(true); setNote("");
    const r = await liveLink(url);
    setBusy(false);
    if (r.data?.linked) {
      setUrl("");
      setSt({ linked: true, calendar: r.data.calendar ?? null, at: Date.now(), err: r.data.err ?? "", n: r.data.n ?? 0 });
      if (r.ok) { toast(`Live: ${r.data.n ?? 0} events this week`); void syncNow(); } else setNote(whyNot(r));
    } else setNote(whyNot(r));
  };
  const stop = async () => {
    const r = await liveUnlink();
    if (r.ok) { setSt({ linked: false, calendar: null, at: null, err: "", n: 0 }); toast("Live calendar off"); }
    else setNote(whyNot(r));
  };

  if (st?.linked) return (
    <div className="card livecal" style={{ marginTop: 10 }}>
      <div className="kv"><span className="kv-name"><I n="calendar" /> <b>Live calendar</b></span><button className="btn quiet" onClick={stop}>Stop</button></div>
      <p className="quiet lc-line">{st.calendar} · {st.err ? st.err : `${readAgo(st.at)} · ${st.n} events this week`}</p>
      {note && <p className="quiet lc-warn">{note}</p>}
    </div>
  );
  return (
    <div className="card livecal" style={{ marginTop: 10 }}>
      <div className="kv"><span className="kv-name"><I n="calendar" /> <b>Live calendar</b></span></div>
      <p className="quiet lc-line">New meetings show here within 15 minutes, any day. One time, on a computer:</p>
      <ol className="lc-steps">
        <li>Google Calendar, Settings.</li>
        <li>Your calendar, then Integrate calendar.</li>
        <li>Copy "Secret address in iCal format" and paste it here.</li>
      </ol>
      <input className="field" type="url" inputMode="url" autoCapitalize="off" autoCorrect="off" spellCheck={false}
        placeholder="https://calendar.google.com/…/basic.ics" aria-label="Secret address" value={url} onChange={(e) => { setUrl(e.target.value); setNote(""); }} />
      {note && <p className="quiet lc-warn">{note}</p>}
      <button className="btn primary" style={{ width: "100%", marginTop: 10 }} disabled={busy || !url.trim()} onClick={connect}>{busy ? "Connecting…" : "Connect"}</button>
      <p className="quiet lc-line">Keep the address private: anyone with it can see your calendar. Perch never shows it again.</p>
    </div>
  );
}
