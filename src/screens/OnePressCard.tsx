/* Settings → One-press dump (ROADMAP N3): a key for the iPhone Shortcut, and the steps to make it. */
import { useEffect, useState } from "react";
import { CLOUD } from "../lib/supabase";
import { dumpStatus, newDumpKey, SHORTCUT_URL } from "../lib/onepress";
import { useToast } from "../lib/toast";
import { I } from "../ui/Icon";

export function OnePressCard() {
  const toast = useToast();
  const [set, setSet] = useState<boolean | null>(null);
  const [key, setKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!CLOUD) return;
    let live = true;
    void dumpStatus().then((r) => { if (live && r.ok) setSet(!!r.data?.set); });
    return () => { live = false; };
  }, []);
  if (!CLOUD) return null;
  const make = async () => {
    setBusy(true);
    const k = await newDumpKey();
    setBusy(false);
    if (k) { setKey(k); setSet(true); } else toast("Sign in first, then try again");
  };
  const copy = async (t: string, what: string) => {
    try { await navigator.clipboard.writeText(t); toast(`${what} copied`); } catch { toast("Press and hold to copy"); }
  };
  return (
    <>
      <div className="lbl">One-press dump</div>
      <div className="card onepress">
        <p className="lc-line" style={{ marginTop: 0 }}>Press the Action button, talk, done. Perch sorts it, and it's waiting the next time you open the app.</p>
        {!key && <button className="btn primary" style={{ width: "100%", marginTop: 10 }} disabled={busy} onClick={make}>
          {busy ? "One moment…" : set ? "Set up again (new key)" : "Set it up"}
        </button>}
        {set && !key && <p className="quiet lc-line">It's set up. A new key stops the old Shortcut.</p>}
        {key && <>
          <div className="op-key"><code>{key}</code><button className="btn quiet" onClick={() => copy(key, "Key")}>Copy</button></div>
          <p className="quiet lc-line">Shown once. Keep it private.</p>
          <ol className="lc-steps">
            <li>Shortcuts app, then the plus sign.</li>
            <li>Add "Dictate Text".</li>
            <li>Add "Get Contents of URL" with this address: <button className="linkbtn" onClick={() => copy(SHORTCUT_URL, "Address")}>copy it</button>.</li>
            <li>Tap the arrow: Method POST. Header "X-Perch-Key" = your key. Request Body: Form, field "text" = Dictated Text.</li>
            <li>Add "Show Notification" with "Contents of URL".</li>
            <li>Name it "Perch dump". Then iPhone Settings, Action Button, Shortcut, Perch dump.</li>
          </ol>
          <p className="quiet lc-line">No Action button? Add the Shortcut to your Lock Screen or Control Center.</p>
          <button className="btn" style={{ width: "100%", marginTop: 6 }} onClick={() => setKey(null)}><I n="tick" /> Done</button>
        </>}
      </div>
    </>
  );
}
