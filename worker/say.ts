/* Perch's voice (Dec 29): "I really really hate all the voices that sound super robotic." A phone only lends web apps its
   plain voices, so the phone's are gone. This one is made by Cloudflare's own AI (Deepgram Aura, part of this account:
   no key, nothing to paste). Signed in only. It costs about 2.7 neurons a letter-and-space; 10,000 a day are free, and
   the cap below keeps it well inside that with room for the dumps. Whatever goes wrong, Perch stays quiet and the words
   are on the screen to read. Never the robot. */
import type { Ai } from "./sort";

/** The most natural one, and the one before it if that says no. */
export const SAY_MODELS = ["@cf/deepgram/aura-2-en", "@cf/deepgram/aura-1"] as const;
/** The four he can pick from. All four are in the newer model; the older one knows the first two. */
export const SAY_VOICES = ["luna", "arcas", "cora", "odysseus"] as const;
const OLDER = new Set(["luna", "arcas"]);
/** Letters a day, everyone together: about 6,500 of the 10,000 free neurons. */
export const SAY_CAP = 2400;
const MAX_TEXT = 420;

export interface SayInput { text: string; voice: string }
/** What the phone sent → what to say, or why not. */
export function sayInput(body: Record<string, unknown>): SayInput | string {
  const text = typeof body.text === "string" ? body.text.replace(/[\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim() : "";
  if (!text || !/[a-z0-9]/i.test(text)) return "empty";
  if (text.length > MAX_TEXT) return "too long";
  const voice = String(body.voice ?? "");
  return { text, voice: (SAY_VOICES as readonly string[]).includes(voice) ? voice : SAY_VOICES[0] };
}

const HEAD = { "content-type": "audio/mpeg", "cache-control": "no-store" };
/** Whatever shape the sound comes in → a plain reply, or null. */
export function soundOf(out: unknown): Response | null {
  if (out instanceof Response) {
    const type = out.headers.get("content-type") || "";
    return out.ok && out.body && !/json|text|html/i.test(type) ? new Response(out.body, { headers: { ...HEAD, "content-type": /^audio\//i.test(type) ? type : HEAD["content-type"] } }) : null;
  }
  if (out instanceof ReadableStream) return new Response(out, { headers: HEAD });
  if (out instanceof ArrayBuffer || ArrayBuffer.isView(out)) return new Response(out as BodyInit, { headers: HEAD });
  const b64 = out && typeof out === "object" ? (out as { audio?: unknown }).audio : null;
  if (typeof b64 === "string" && b64.length > 40) { try { return new Response(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)), { headers: HEAD }); } catch { return null; } }
  return null;
}
/** "You've used today's free neurons": tomorrow, then. */
export const spent = (e: unknown) => /\b3036\b|neurons|daily free|quota|limit/i.test(String((e as Error)?.message ?? e));

export async function runSay(ai: Ai, i: SayInput): Promise<Response | null> {
  let why: unknown = null;
  for (const [k, model] of SAY_MODELS.entries()) {
    try {
      const r = soundOf(await ai.run(model, { text: i.text, speaker: k === 0 || OLDER.has(i.voice) ? i.voice : SAY_VOICES[0] }, { returnRawResponse: true }));
      if (r) return r;
    } catch (e) { why = e; if (spent(e)) throw e; }
  }
  if (why) throw why;
  return null;
}
