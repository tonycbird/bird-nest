/* The wire across the top of Today (Dec 26). It's the day itself: the bird starts at the left when his day begins and
   gets home to the nest by night. A bead is a meeting. Tap him and he says something true; tap the nest for his wins. */
import { useEffect, useMemo, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { Bird, FOOT, type Look } from "./Bird";
import { Nest, rimOf } from "./Nest";
import { chatter, sceneOf, treasuresOf, twigsOf } from "../lib/birdlife";
import { onJoy, still, type Joy } from "../lib/joy";
import { lastTouch } from "./SwipeRow";
import { useDays } from "../lib/days";
import { cachedWx, useOne, weather, type Wx } from "../lib/morning";
import { comingUp, nameOf, useDates } from "../lib/dates";
import { dateDayDone, dateDayToday, useDateDay } from "../lib/dateday";
import { useSetting } from "../lib/settings";
import { openOverlay, useHeadData } from "../head/useHead";
import { minutes, shortTime } from "../lib/time";
import { BED } from "../lib/shape";
import { endOf, startMin, type Moment } from "../lib/coach";
import { weekKeyOf } from "../lib/week";
import type { RiverBlock } from "../lib/river";

const H = 90, Y0 = 67, YC = 81, Y1 = 60; // the wire: left end, the sag, right end
const wireY = (t: number) => (1 - t) ** 2 * Y0 + 2 * (1 - t) * t * YC + t ** 2 * Y1;
const SIZE = 72, K = SIZE / 200; // his page is 200 wide
const EDGE = 38; // room for his tail at the left end
type Act = "hop" | "look" | "flick" | "turn" | "shake" | "land" | "";
/** What a bluebird does when nothing is going on: look about, flick the tail, face the other way for a bit, fluff up. */
const IDLE: [Act, number, number][] = [["look", 0.45, 2200], ["flick", 0.25, 700], ["turn", 0.2, 3600], ["shake", 0.1, 900]];

export interface BirdSetting { name?: string }
export const useBird = () => useSetting<BirdSetting>("bird", {});

export function Wire({ day, nowMin, blocks, m, kind, wake = "06:00" }: { day: string; nowMin: number; blocks: RiverBlock[]; m: Moment; kind: string; wake?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  const [act, setAct] = useState<Act>("");
  const [glad, setGlad] = useState(false), [talk, setTalk] = useState(false);
  const [coming, setComing] = useState(() => !still()); // he flies in
  const [say, setSay] = useState<string | null>(null);
  const turn = useRef(0);
  const days = useDays(), bird = useBird(), one = useOne(day);
  const { data } = useHeadData();
  const dates = useDates(), dd = useDateDay();
  const [wx, setWx] = useState<Wx | null>(() => cachedWx(day));
  useEffect(() => { let live = true; void weather(day).then((x) => { if (live) setWx(x); }); return () => { live = false; }; }, [day, Math.floor(nowMin / 60)]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const el = box.current; if (!el) return;
    const size = () => setW(el.clientWidth); size();
    const o = new ResizeObserver(size); o.observe(el); return () => o.disconnect();
  }, []);

  // His day: from when he gets up (or his first thing, if that's earlier) to bed, whatever's on it (Dec 30: "I begin my day around 6am now").
  const timed = blocks.filter((b) => b.status !== "skipped" && !b.loose), up = minutes(wake);
  const from = Math.min(up, ...timed.map(startMin)), to = Math.max(BED - 60, ...timed.map(endOf));
  const key = m.now ? (m.now.source_type === "workout" ? "gym" : weekKeyOf(m.now)) : null;
  const today = comingUp(dates.map((d) => ({ ...d, seen: [] })), day).find((x) => x.days === 0);
  const closed = !!days[day]?.close, twigs = useMemo(() => twigsOf(days), [days]);
  const scene = sceneOf({ nowMin, from, to, key, closed, dayoff: kind === "off" || key === "dayoff", dateDay: dateDayToday(dd, day) === "today" && !dateDayDone(day), party: !!today || day.endsWith("-01-01"), wx });
  const { left, done } = useMemo(() => {
    const t0 = new Date(day + "T00:00:00").getTime(); let left = 0, done = 0;
    for (const t of data.tasks.values()) { if (t.grocery) continue; if (t.status === "open" && !t.someday && t.when && t.when <= day) left++; else if (t.status === "done" && (t.doneAt ?? 0) >= t0) done++; }
    return { left, done };
  }, [data, day]);
  const oneDone = !!one && (one.done || (!!one.taskId && data.tasks.get(one.taskId)?.status === "done"));

  // He lives a little: a hop when something gets done, a look around now and then.
  const wait = useRef(0);
  const play = (a: Act, ms = 900) => { window.clearTimeout(wait.current); setAct(""); requestAnimationFrame(() => setAct(a)); wait.current = window.setTimeout(() => setAct(""), ms); };
  useEffect(() => { const t = window.setTimeout(() => { setComing(false); play("land", 500); }, 720); return () => { window.clearTimeout(t); window.clearTimeout(wait.current); }; }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => onJoy((j: Joy) => { if (j === "send" || j === "undone") return; setGlad(true); play("hop"); window.setTimeout(() => setGlad(false), 1600); }), []);
  // He blinks and fidgets while Anthony is around, then sits still: a page left open on the Mac all day costs nothing.
  useEffect(() => {
    if (still() || scene.asleep) return;
    const born = Date.now(), around = () => !document.hidden && Date.now() - Math.max(born, lastTouch.at) < 3 * 60_000;
    let t = 0, b = 0;
    const next = () => { t = window.setTimeout(() => { if (around()) { let r = Math.random(); const [a, , ms] = IDLE.find((x) => (r -= x[1]) < 0) ?? IDLE[0]; play(a, ms); } next(); }, 7_000 + Math.random() * 11_000); };
    const blink = () => { b = window.setTimeout(() => { const el = box.current; if (el && around()) { el.classList.add("w-blink"); window.setTimeout(() => el.classList.remove("w-blink"), 700); } blink(); }, 2_600 + Math.random() * 4_400); };
    next(); blink(); return () => { window.clearTimeout(t); window.clearTimeout(b); };
  }, [scene.asleep]);
  useEffect(() => { if (!say) return; const t = window.setTimeout(() => setSay(null), 5200); return () => window.clearTimeout(t); }, [say]);

  const nestX = w - 42, home = nestX - 56 - (scene.family ? 72 : scene.date ? 50 : 0);
  const x = scene.nested ? nestX : EDGE + (Math.max(EDGE + 4, home) - EDGE) * scene.at;
  const nestY = wireY(nestX / Math.max(1, w)) - 63, y = scene.nested ? nestY + rimOf(twigs) * 0.75 + 20 : wireY(x / Math.max(1, w)); // y: where his feet are
  const hush = useRef(0); useEffect(() => () => window.clearTimeout(hush.current), []);
  const taps = useRef<number[]>([]), [fly, setFly] = useState(false);
  const tap = () => {
    taps.current = [...taps.current.filter((t) => Date.now() - t < 2600), Date.now()];
    if (taps.current.length >= 5 && !scene.nested && !still()) { taps.current = []; setFly(true); setSay("Wheeee!"); window.setTimeout(() => setFly(false), 2300); return; } // he loves this
    if (fly) return;
    const lines = chatter({ scene, name: bird.name ?? "", key, left, done, one: one?.text ?? null, oneDone, closed, twigs, hour: Math.floor(nowMin / 60), party: today ? nameOf(today.d) : day.endsWith("-01-01") ? "a new year" : null,
      next: m.next && m.next.source_type !== "week" ? { title: m.next.title, time: shortTime(m.next.start) } : null });
    setSay(lines[turn.current++ % lines.length]); play("hop");
    if (!scene.asleep) { setTalk(true); window.clearTimeout(hush.current); hush.current = window.setTimeout(() => setTalk(false), 1100); } // his bill moves while he says it
  };
  const past = 28 + (scene.nested ? 0 : scene.family ? 72 : scene.date ? 50 : 0), roomL = x - 26 - 10, roomR = w - x - past - 10; // the words go where there's room
  const side = Math.max(roomL, roomR) < 180 ? "under" : roomL > roomR ? "left" : "right"; // a tight spot: under the wire instead
  const label = `${bird.name || "The bird"}${scene.asleep ? ", asleep" : ""}. Tap to hear from him`;
  const beads = blocks.filter((b) => b.source_type === "calendar" && b.status !== "skipped");
  const at = (min: number) => EDGE + (Math.max(EDGE + 4, nestX - 56) - EDGE) * Math.min(1, Math.max(0, (min - from) / Math.max(60, to - from)));
  const place = (px: number, py: number, k = 1) => ({ left: px - FOOT.x * K * k, top: py - FOOT.y * K * k });
  const him: Look = { wear: scene.wear, eye: scene.asleep ? "shut" : glad ? "happy" : "open", asleep: scene.asleep, talk };
  const pal = (who: "her" | "chick", px: number, k: number, flip: boolean, cls: string) => <span className={"w-b w-pal " + cls} style={place(px, wireY(px / w), k)}><Bird who={who} size={SIZE * k} flip={flip} eye={glad ? "happy" : "open"} wear={scene.wear === "scarf" || scene.wear === "party" ? scene.wear : null} /></span>;
  return (
    <div className="wire" ref={box} style={{ height: H }}>
      {w > 0 && <>
        <svg className="w-line" width={w} height={H} aria-hidden="true"><path d={`M-4 ${Y0}Q${w / 2} ${YC} ${w + 4} ${Y1}`} />
          {beads.map((b) => { const bx = at(startMin(b)); return <circle key={b.id} className={endOf(b) <= nowMin ? "on" : ""} cx={bx} cy={wireY(bx / w)} r="4" />; })}
        </svg>
        {!scene.nested && <button className={`w-b w-him ${fly ? "w-loop" : coming ? "w-in-air" : act ? "w-" + act : ""}`} style={place(x, y)} onClick={tap} aria-label={label}><Bird size={SIZE} fly={fly || coming} {...him} /></button>}
        {scene.family && (scene.nested ? <>{pal("chick", nestX - 58, 0.74, false, "w-p1")}{pal("her", nestX - 96, 0.96, false, "w-p2")}</> : <>{pal("chick", x + 38, 0.74, false, "w-p1")}{pal("her", x + 72, 0.96, true, "w-p2")}</>)}
        {scene.date && <>{pal("her", x + 50, 0.96, true, "w-p1")}<svg className="w-heart" style={{ left: x + 16, top: y - 74 }} width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7.500-4.600-7.500-10.200A4.300 4.300 0 0 1 12 7.300a4.300 4.300 0 0 1 7.500 2.500C19.500 15.400 12 20 12 20z" fill="var(--c-home)" /></svg></>}
        <button className={"w-nest" + (scene.nested && act ? " w-" + act : "")} style={{ left: nestX - 31.5, top: nestY }} onClick={() => openOverlay("wins")} aria-label={`The nest, ${twigs} ${twigs === 1 ? "twig" : "twigs"}. Open your wins`}><Nest n={twigs} size={66} treasures={treasuresOf(twigs).map((t) => t.key)} bird={scene.nested ? him : null} /></button>
        {scene.nested && <button className="w-hit" style={{ left: x - 14, top: nestY + rimOf(twigs) * 0.75 - 32 }} onClick={tap} aria-label={label} />}{/* he's in the nest: his head still answers, the nest below it opens his wins */}
        {scene.asleep && <i className="w-z" style={{ left: x + 22, top: nestY + rimOf(twigs) * 0.75 - 26 }} aria-hidden="true">z</i>}
        <div className="w-say-live" aria-live="polite">{say && <span key={say} className={"w-say " + side} style={side === "under" ? { top: H - 2, maxWidth: Math.min(300, w - 24), left: Math.max(12, Math.min(x - 40, w - Math.min(300, w - 24) - 12)) } : { maxWidth: Math.min(236, Math.max(roomL, roomR)), ...(side === "left" ? { right: w - x + 31 } : { left: x + past }) }}>{say}</span>}</div>
      </>}
    </div>
  );
}
