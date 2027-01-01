import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { cloud } from "./lib/sync";
import { useSetting } from "./lib/settings";
import { ToastProvider } from "./lib/toast";
import Today from "./screens/Today";
import Settings from "./screens/Settings";
import Money from "./screens/Money";
import UpdateToast from "./screens/UpdateToast";
import HeadScreen, { HeadOverlays } from "./head/HeadScreen";
import { appNav, goTab, openOverlay } from "./head/useHead";
import BodyScreen, { BodyFrame, TimerPill } from "./body/BodyScreen";
import { TestFlag } from "./screens/Testing";
import { setTestingOn } from "./lib/testing";
import { startMarks } from "./lib/marks";
import { startSparkle } from "./lib/sparkle";
import { startBuzz } from "./lib/buzz";
import { moneyFollows, moneyOn, useFocus } from "./lib/focus";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "./lib/db";
import { TalkHost, openTalk } from "./screens/Talk";
import { EdgeGrab, SidePanel, TalkButton } from "./ui/SidePanel";

export default function App() {
  const c = cloud.use();
  const tab = appNav.use().tab;
  const focus = useFocus(); // Money and groceries wait until he brings them back (Dec 9)
  const [online, setOnline] = useState(navigator.onLine);
  const details = useSetting<boolean>("details", false);
  const testing = useSetting<boolean>("testing", false);
  // Money comes on by itself on his other devices once a month has begun on one of them (Dec 31).
  const begun = useLiveQuery(async () => !!(await db.budget.get("prefs"))?.start, [], false);
  useEffect(() => { if (moneyFollows(begun)) void import("./lib/budget").then((m) => m.startMoney()).then(() => import("./lib/bank")).then((m) => m.syncBank()).catch(() => undefined); }, [begun]);
  useEffect(() => { setTestingOn(testing); }, [testing]);

  // Quiet by default: anything marked .detail shows only when "Show details" is on (Settings).
  useEffect(() => { document.documentElement.classList.toggle("quiet", !details); }, [details]);

  useEffect(() => {
    // Ask the browser to keep this data (installed iPhone apps are kept; plain Safari tabs can be cleared).
    void navigator.storage?.persist?.().catch(() => false);
    // Sync runs on its own (src/lib/sync.ts); Perch never waits for the cloud or a sign-in.
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  }, []);

  const [, marksChanged] = useState(0);
  // Buzzes: plan them (rest timer, shutdown), and open the right place when one is tapped.
  useEffect(() => {
    startBuzz();
    startSparkle(); // a finished thing feels finished (Dec 26)
    startMarks(() => marksChanged((n) => n + 1)); // the Morning done on the phone is done on the Mac
    void import("./lib/bill-buzz").then((m) => m.startBills()).catch(() => undefined); // bills that can't slip
    void import("./lib/autofill").then((m) => m.startAutofill()).catch(() => undefined); // the day fills itself
    if (moneyOn()) void import("./lib/budget").then((m) => m.startMoney()).catch(() => undefined); // a new day: this month's numbers
    void import("./lib/bank").then((m) => m.startBank()).catch(() => undefined); // and what the bank has done since
    window.setTimeout(() => void import("./lib/cleanup").then(async (m) => {
      await m.lightenOnce().catch(() => 0);        // once: only what's real on Today (Dec 10)
      await m.clearClaudeGroceries().catch(() => 0); // once: Claude's grocery items go to Trash (Dec 9)
    }), 4000);
    void import("./head/store").then((m) => m.tidyTitles()).catch(() => undefined); // no emoji at the start of a title
    void import("./lib/onepress").then((m) => m.startOnePress()).catch(() => undefined); // what he said on the Action button (N3)
    void import("./lib/study").then((m) => m.startStudy()).catch(() => undefined); // a finished Study time counts (Dec 26)
    void import("./lib/badge").then((m) => m.startBadge()).catch(() => undefined); // the number on the icon: only what needs him today (N7)
    const open = (href: string) => {
      const what = new URL(href, location.origin).searchParams.get("open");
      if (what === "body") goTab("body");
      else if (what === "today") goTab("today");
      else if (what === "bills") { goTab("today"); void import("./screens/Bills").then((m) => m.openBills()); } // a bill buzz
      else if (what === "money") goTab("money"); // the payday buzz (Dec 27)
      else if (what === "asks") { goTab("today"); void import("./lib/bank").then((m) => m.refreshStatus()).catch(() => undefined); void import("./screens/AbbySheet").then((m) => m.openAsks()); } // Abby asked something on her sheet (Dec 31)
      else if (what === "talk") { goTab("today"); openTalk(); } // Claude answered (Dec 10)
      else if (what === "answers") { goTab("today"); void import("./screens/Answers").then((m) => m.openAnswers()); } // a double-booking buzz
      else if (what === "shutdown") { goTab("today"); openOverlay("shutdown"); } // Close the day (N4)
      else if (what === "brief") { goTab("today"); openOverlay("brief", { day: new URL(href, location.origin).searchParams.get("day") ?? undefined }); } // "Hey Siri, Perch my day"
      else if (what === "low") { goTab("today"); openOverlay("low"); } // the low-balance buzz (Dec 29)
      else if (what === "ahead") { goTab("today"); openOverlay("ahead"); } // a heads up's buzz (Dec 29)
      else if (what === "wins") { goTab("today"); openOverlay("wins"); }
      else if (what === "week") { goTab("today"); openOverlay("week"); } // Sunday: Plan your week (Dec 11)
      else if (what === "morning") { goTab("today"); openOverlay("morning"); } // the Morning (Dec 12)
      else if (what === "list") { goTab("today"); const id = new URL(href, location.origin).searchParams.get("id"); openOverlay(id ? "list" : "lists", id ? { id } : {}); } // a checklist's buzz (Dec 26)
      else if (what === "prayers") { goTab("today"); openOverlay("prayers"); } // his prayer list (Dec 12)
      else if (what === "dump") { goTab("today"); openOverlay("dump"); } // the brain dump
    };
    if (location.search.includes("open=")) { open(location.href); history.replaceState(null, "", location.pathname); }
    const msg = (e: MessageEvent) => { const d = e.data as { type?: string; url?: string } | null; if (d?.type === "nest-open" && d.url) open(d.url); };
    navigator.serviceWorker?.addEventListener("message", msg);
    return () => navigator.serviceWorker?.removeEventListener("message", msg);
  }, []);

  // Scroll to top when switching tabs (the page itself never scrolls: .scroller does).
  const scroller = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { if (scroller.current) scroller.current.scrollTop = 0; }, [tab]);
  // iPhone still nudges the page itself to show a field above the keyboard. Once typing is done, put it back,
  // or the tab bar and the Body frame would sit off where they belong.
  useEffect(() => {
    const typing = () => !!document.activeElement?.matches("input, textarea, select, [contenteditable]");
    const home = () => { if (!typing() && (window.scrollY || document.documentElement.scrollTop)) window.scrollTo(0, 0); };
    const later = () => window.setTimeout(home, 120);
    window.addEventListener("scroll", home, { passive: true });
    window.addEventListener("focusout", later);
    window.visualViewport?.addEventListener("resize", later);
    return () => { window.removeEventListener("scroll", home); window.removeEventListener("focusout", later); window.visualViewport?.removeEventListener("resize", later); };
  }, []);


  return (
    <ToastProvider>
      <div className={"app" + (tab === "body" ? " body-on" : "")}>
        <div className="scroller" ref={scroller}>
        <main className="main" key={tab}>
          {tab === "today" && <Today online={online} onSettings={() => goTab("settings")} />}
          {tab === "head" && <HeadScreen />}
          {tab === "body" && <BodyScreen />}
          {tab === "settings" && <Settings email={c.email} online={online} />}
          {tab === "money" && (focus.money ? <Money /> : <Today online={online} onSettings={() => goTab("settings")} />)}
        </main>
        </div>
        <BodyFrame />
        <TimerPill />
        <HeadOverlays />
        <TalkButton />
        <EdgeGrab />
        <SidePanel />
        <TalkHost />
        <UpdateToast />
        {testing && <TestFlag />}
      </div>
    </ToastProvider>
  );
}
