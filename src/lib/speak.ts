/* Perch out loud (Dec 26; a new voice Dec 29: "I really really hate all the voices that sound super robotic"). The phone's
   own voices are gone from Perch: a web app only gets the plain ones. Now it's a natural voice, made by the helper
   (worker/say.ts), one line at a time. Quiet until he asks for it. When it can't come (no signal, signed out, used up for
   today), Perch stays quiet and the words are there to read. Never the robot (tests/speak.test.ts).
   An iPhone only plays sound that a tap started, so every tap that might lead to words calls prime() first. */
import { useSyncExternalStore } from "react";
import { focusNow } from "./focus";
import { CLOUD, supabase } from "./supabase";
import { cloud } from "./sync";

/* ---------- which voice ---------- */
export const VOICES: { id: string; name: string }[] = [{ id: "luna", name: "Luna" }, { id: "arcas", name: "Arcas" }, { id: "cora", name: "Cora" }, { id: "odysseus", name: "Odysseus" }];
const VOICE = "nest:voice2";
export const voiceNow = (): string => { try { const v = localStorage.getItem(VOICE); return VOICES.some((x) => x.id === v) ? v! : VOICES[0].id; } catch { return VOICES[0].id; } };
export function setVoice(id: string) { try { localStorage.setItem(VOICE, id); } catch { /* storage blocked */ } bump(); }

/** Signed in: that's where the voice lives. */
export const canSpeak = () => CLOUD && cloud.get().signedIn;
export const useCanSpeak = () => { const c = cloud.use(); return CLOUD && c.signedIn; };

/* ---------- words made for the ear ---------- */
const DAY: Record<string, string> = { sun: "Sunday", mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday", fri: "Friday", sat: "Saturday" };
const MON: Record<string, string> = { jan: "January", feb: "February", mar: "March", apr: "April", jun: "June", jul: "July", aug: "August", sep: "September", oct: "October", nov: "November", dec: "December" };
export function forEar(t: string): string {
  return t.replace(/\b(Sun|Mon|Tue|Wed|Thu|Fri|Sat)\b(?=[ ,.]|$)/g, (m) => DAY[m.toLowerCase()])
    .replace(/\b(Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\.? (?=\d)/g, (_m, x: string) => MON[x.toLowerCase()] + " ")
    .replace(/(\d)\s*[×x]\s*(?=\d)/g, "$1 by ").replace(/(\d{1,2}:\d{2}|\d)\s*–\s*(?=\d)/g, "$1 to ")
    .replace(/(\d+)°/g, "$1 degrees").replace(/\bin\.(?= |$)/g, "inches").replace(/\b(\d{1,2}):00\b/g, "$1").replace(/(\d) ?AM\b/g, "$1 A.M.").replace(/(\d) ?PM\b/g, "$1 P.M.")
    .replace(/\bPF\b/g, "P.F.").replace(/\bCdA\b/g, "C.D.A.").replace(/\s*·\s*/g, ", ").replace(/[“”"]/g, "").replace(/\p{Extended_Pictographic}/gu, "").replace(/\n+/g, ". ").replace(/\.\s*\./g, ".").replace(/\s+/g, " ").trim();
}
/** One breath at a time: long lines go in two, at a sentence. */
export function breaths(t: string, max = 380): string[] {
  const out: string[] = []; let cur = "";
  for (const s of forEar(t).split(/(?<=[.!?])\s+/)) { for (const x of s.length > max ? s.match(new RegExp(`.{1,${max}}(?:\\s|$)`, "g")) ?? [s.slice(0, max)] : [s]) { if (cur && (cur + " " + x).length > max) { out.push(cur); cur = ""; } cur = (cur ? cur + " " : "") + x.trim(); } }
  return cur ? [...out, cur] : out;
}

/* ---------- the sound ---------- */
/** Why there's no voice right now: no signal, signed out, used up for today, or it just didn't come. */
export type Why = "" | "offline" | "signin" | "cap" | "error" | "tap";
export const WHY: Record<Exclude<Why, "">, string> = {
  offline: "No signal for my voice. Here it is to read.", signin: "Sign in to hear me. Here it is to read.", cap: "That's all the talking I can do today. Here it is to read.",
  error: "My voice didn't come through. Here it is to read.", tap: "Tap Play and I'll read it.",
};
const kept = new Map<string, Blob>(); // said once this time around: free the second time
const CACHE = "perch-voice", MOST = 120;
async function sound(text: string): Promise<Blob | Exclude<Why, "">> {
  const voice = voiceNow(), key = `${voice}|${text}`, url = `https://voice.perch/${voice}/${encodeURIComponent(text)}`;
  const had = kept.get(key); if (had) return had;
  const store = await (async () => { try { return await caches.open(CACHE); } catch { return null; } })();
  const old = await store?.match(url).catch(() => undefined);
  if (old) { const b = await old.blob(); kept.set(key, b); return b; }
  if (typeof navigator !== "undefined" && navigator.onLine === false) return "offline";
  let token: string | undefined;
  try { token = (await supabase.auth.getSession()).data.session?.access_token; } catch { token = undefined; }
  if (!token) return "signin";
  const ctl = new AbortController(), t = window.setTimeout(() => ctl.abort(), 12_000);
  try {
    const r = await fetch("/api/say", { method: "POST", signal: ctl.signal, headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: JSON.stringify({ text, voice }) });
    if (!r.ok || !/^audio\//.test(r.headers.get("content-type") || "")) return r.status === 429 ? "cap" : r.status === 401 ? "signin" : "error";
    const b = await r.blob(); if (b.size < 100) return "error";
    kept.set(key, b);
    if (store) void store.put(url, new Response(b.slice(), { headers: { "content-type": b.type || "audio/mpeg" } })).then(async () => { const all = await store.keys(); if (all.length > MOST) await Promise.all(all.slice(0, all.length - MOST + 30).map((k) => store.delete(k))); }).catch(() => undefined);
    return b;
  } catch { return typeof navigator !== "undefined" && navigator.onLine === false ? "offline" : "error"; } finally { window.clearTimeout(t); }
}

/* ---------- talking ---------- */
let now: { on: boolean; line: number; why: Why } = { on: false, line: -1, why: "" }; // line: which one is being said (-1: getting ready)
const subs = new Set<() => void>();
function bump(p?: Partial<typeof now>) { now = { ...now, ...p }; subs.forEach((f) => f()); }
export const useSpeaking = () => useSyncExternalStore((cb) => { subs.add(cb); return () => { subs.delete(cb); }; }, () => now, () => now);
let turn = 0, el: HTMLAudioElement | null = null, primed = false, stop: (() => void) | null = null;
type Sess = { type: string };
const session = (type: string) => { try { const s = (navigator as Navigator & { audioSession?: Sess }).audioSession; if (s) s.type = type; } catch { /* older phone */ } };
const player = () => { if (!el) { el = new Audio(); el.preload = "auto"; el.setAttribute("playsinline", ""); } return el; };
/** A twentieth of a second of nothing, so the tap unlocks the player. */
function silence(): string {
  const n = 400, b = new DataView(new ArrayBuffer(44 + n)), w = (o: number, s: string) => [...s].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0)));
  w(0, "RIFF"); b.setUint32(4, 36 + n, true); w(8, "WAVEfmt "); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true); b.setUint32(24, 8000, true); b.setUint32(28, 8000, true); b.setUint16(32, 1, true); b.setUint16(34, 8, true); w(36, "data"); b.setUint32(40, n, true);
  for (let i = 0; i < n; i++) b.setUint8(44 + i, 128);
  return URL.createObjectURL(new Blob([b.buffer], { type: "audio/wav" }));
}
/** Call inside the tap itself, before anything is awaited. */
export function prime(): void {
  if (primed || !canSpeak()) return;
  try { const a = player(); a.src = silence(); primed = true; void a.play()?.catch(() => { primed = false; }); } catch { primed = false; }
}
/** Play one line. "tap": the phone wants a tap first. */
function play(b: Blob): Promise<"ok" | "tap"> {
  return new Promise((ok) => {
    const a = player(), u = URL.createObjectURL(b);
    const end = (r: "ok" | "tap") => { a.onended = a.onerror = null; stop = null; URL.revokeObjectURL(u); ok(r); };
    stop = () => { try { a.pause(); } catch { /* fine */ } end("ok"); };
    a.onended = a.onerror = () => end("ok"); a.src = u;
    a.play()?.then(() => { primed = true; }, (e: Error) => end(e?.name === "NotAllowedError" ? "tap" : "ok"));
  });
}
export function hush(): void { turn++; stop?.(); if (now.on) { session("auto"); bump({ on: false, line: -1, why: "" }); } }
/** Say these, one after another; `line` in useSpeaking follows along. True when all of it was said. */
export async function speak(lines: string[]): Promise<boolean> {
  hush(); if (!lines.length || !canSpeak()) return false;
  const mine = ++turn, bits = lines.flatMap((t, line) => breaths(t).map((text) => ({ text, line }))), got: (ReturnType<typeof sound> | undefined)[] = [];
  const ask = (i: number) => (i < bits.length ? (got[i] ??= sound(bits[i].text)) : undefined);
  session("playback"); // he asked to hear it: the silent switch doesn't stop it
  bump({ on: true, line: -1, why: "" });
  const done = (why: Why) => { if (turn === mine) { session("auto"); bump({ on: false, line: -1, why }); } return !why; };
  for (let i = 0; i < bits.length; i++) {
    const b = await ask(i)!; if (turn !== mine) return false;
    if (typeof b === "string") return done(b);
    void ask(i + 1); // the next line gets ready while this one plays
    bump({ line: bits[i].line });
    if ((await play(b)) === "tap") return done("tap");
    if (turn !== mine) return false;
  }
  return done("");
}
/** Perch's answer in Talk, when he's turned the speaker on. */
export const sayAnswer = (t: string) => { if (focusNow().aloud) void speak(t.split("\n").filter(Boolean)); };
