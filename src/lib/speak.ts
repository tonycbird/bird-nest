/* Perch out loud (Dec 26): the phone's own voice, free, works with no signal. An iPhone only starts talking from a tap, so
   every tap that might lead to words calls prime() first; after that it can answer a second later. */
import { useSyncExternalStore } from "react";
import { focusNow } from "./focus";

const synth = (): SpeechSynthesis | null => { try { return typeof window !== "undefined" && "speechSynthesis" in window ? window.speechSynthesis : null; } catch { return null; } };
export const canSpeak = () => !!synth();
const VOICE = "nest:voice";

/* ---------- which voice ---------- */
/** The best English voices first: the ones the phone calls enhanced or premium, then the friendly plain ones. */
export function rank(v: { name: string; lang: string; localService?: boolean }): number {
  const n = v.name.toLowerCase();
  let s = /^en[-_]us/i.test(v.lang) ? 40 : /^en/i.test(v.lang) ? 20 : -100;
  if (/premium/.test(n)) s += 30; else if (/enhanced|natural|neural/.test(n)) s += 24;
  if (/\b(ava|zoe|evan|nathan|joelle|samantha|allison|tom|noelle)\b/.test(n)) s += 10;
  if (/\b(albert|bad news|bahh|bells|boing|bubbles|cellos|good news|jester|organ|superstar|trinoids|whisper|wobble|zarvox|fred|junior|kathy|ralph|grandma|grandpa|rocko|shelley|flo|eddy|reed|sandy)\b/.test(n)) s -= 40;
  if (v.localService === false) s -= 6; // needs a signal
  return s;
}
export function voices(): SpeechSynthesisVoice[] { return (synth()?.getVoices() ?? []).filter((v) => rank(v) > 0).sort((a, b) => rank(b) - rank(a)); }
export const voiceName = () => { try { return localStorage.getItem(VOICE) ?? ""; } catch { return ""; } };
export function setVoice(name: string) { try { if (name) localStorage.setItem(VOICE, name); else localStorage.removeItem(VOICE); } catch { /* storage blocked */ } bump(); }
const pick = () => { const all = voices(), want = voiceName(); return all.find((v) => v.name === want) ?? all[0] ?? null; };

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

/* ---------- talking ---------- */
let now = { on: false, line: -1 }; // line: which one is being said
const subs = new Set<() => void>();
function bump(p?: Partial<typeof now>) { now = { ...now, ...p }; subs.forEach((f) => f()); }
export const useSpeaking = () => useSyncExternalStore((cb) => { subs.add(cb); return () => { subs.delete(cb); }; }, () => now, () => now);
let turn = 0, primed = false;
type Sess = { type: string };
const session = (type: string) => { try { const s = (navigator as Navigator & { audioSession?: Sess }).audioSession; if (s) s.type = type; } catch { /* older phone */ } };

/** Call inside the tap itself, before anything is awaited. */
export function prime(): void {
  const s = synth(); if (!s || primed) return;
  try { const u = new SpeechSynthesisUtterance(" "); u.volume = 0; s.speak(u); primed = true; } catch { /* no voice here */ }
}
export function hush(): void { turn++; const s = synth(); if (now.on) { try { s?.cancel(); } catch { /* fine */ } session("auto"); bump({ on: false, line: -1 }); } }
/** Say these, one after another. `line` in useSpeaking follows along. Resolves when it's finished or hushed. */
export function speak(lines: string[]): Promise<void> {
  const s = synth(); if (!s || !lines.length) return Promise.resolve();
  hush(); const mine = ++turn, voice = pick();
  session("playback"); // he asked to hear it: the silent switch doesn't stop it
  bump({ on: true, line: 0 });
  return new Promise((ok) => {
    let watch = 0;
    const end = () => { window.clearInterval(watch); if (turn === mine) { session("auto"); bump({ on: false, line: -1 }); } ok(); };
    lines.forEach((t, i) => {
      const u = new SpeechSynthesisUtterance(forEar(t));
      if (voice) u.voice = voice; u.lang = voice?.lang ?? "en-US"; u.rate = 1.02;
      u.onstart = () => { if (turn === mine) bump({ line: i }); };
      u.onend = () => { if (i === lines.length - 1 || turn !== mine) end(); };
      u.onerror = () => { if (i === lines.length - 1 || turn !== mine) end(); };
      s.speak(u);
    });
    // Some phones drop the words without a peep. After a moment of real silence, let go.
    let quiet = 0; watch = window.setInterval(() => { if (turn !== mine) return end(); quiet = s.speaking || s.pending ? 0 : quiet + 1; if (quiet >= 4) end(); }, 500);
  });
}
/** Perch's answer in Talk, when "Out loud" is on. */
export const sayAnswer = (t: string) => { if (focusNow().speak) void speak(t.split("\n").filter(Boolean)); };
