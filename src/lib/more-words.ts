/* More of the things he'd naturally say (Dec 26 bug hunt: 250 everyday phrases, read one by one). Pure words only;
   what each does is in more-acts.ts. */
import type { Said } from "./talk-words";

export type More =
  | { k: "moveday"; what: string; day: string; raw: string }        // "push the filters to Friday"
  | { k: "moveat"; at: Said; to: Said; day: string }                // "move my 3 o'clock to 4"
  | { k: "heard"; who: string; what: string | null; raw: string }   // "Dave got back to me"
  | { k: "cancelplan"; what: string; day: string | null; raw: string } // "cancel the haircut"
  | { k: "notdone"; what: string; raw: string }                                  // "I didn't finish the paper"
  | { k: "nowdone"; what: string | null }                                                // "I'm done"
  | { k: "shop"; items: string[] }                                  // "add milk and eggs to the grocery list"
  | { k: "timer"; mins: number; what: string };                     // "start a 25 minute timer"

interface Tools { dayRef: (s: string, today: string) => { day: string | null; rest: string } | null; durMin: (s: string) => number | null; aliasOf: (s: string) => string | null; saidTime: (s: string) => { t: Said; rest: string } | null }
const clean = (x: string) => x.replace(/^(?:the|my|our|that|this)\s+/i, "").replace(/\s+/g, " ").trim();

export function moreOf(said: string, today: string, { dayRef, saidTime, durMin, aliasOf }: Tools): More | null {
  const t = said.replace(/[.!]+$/, "").trim(), s = t.toLowerCase();
  let m: RegExpExecArray | null;

  if (/^(?:(?:ok(?:ay)?|alright|well)[, ]+)?(?:i'?m |all |we'?re )(?:all )?(?:done|finished)(?: (?:here|with (?:this|that|it)))?$|^(?:finished|all done|that'?s done|done with (?:this|that|it))$/.test(s)) return { k: "nowdone", what: null };
  if (/^(?:(?:i'?m |we'?re )?(?:done|finished) (?:with )?(?:at )?work|(?:i'?m )?off work|work'?s done)(?: (?:for (?:the day|today)|now))?$/.test(s)) return { k: "nowdone", what: "work" };

  // "Start a 25 minute timer", "set a timer for 20 minutes for the bread".
  if (/\btimer\b/.test(s)) {
    m = /^(?:(?:start|set|put on|give me)\s+)?(?:a\s+|the\s+)?(?:(.+?)\s+)?timer(?:\s+(?:for|of)\s+(.+?))?(?:\s+(?:for|on)\s+(?:the\s+)?(.+))?$/.exec(s);
    const mins = m ? durMin(m[1] ?? "") ?? durMin(m[2] ?? "") : null;
    if (m && mins && mins <= 12 * 60) return { k: "timer", mins, what: m[3] ?? "" };
  }

  // To the grocery list: he said so himself.
  m = /^(?:please )?(?:add|put)\s+(.+?)\s+(?:to|on|onto)\s+(?:my |the |our )?(?:grocery|groceries|shopping)(?: list)?$/i.exec(t) ?? /^(?:my |the )?(?:grocery|shopping) list:\s*(.+)$/i.exec(t);
  if (m) { const items = m[1].split(/\s*,\s*(?:and\s+)?|\s+and\s+/i).map((x) => x.replace(/^(?:some|a|an|more)\s+/i, "").trim()).filter(Boolean); if (items.length) return { k: "shop", items }; }

  // "We're out of milk", "we're almost out of diapers and wipes": he wants them on the list.
  m = /^(?:we'?re|we are|i'?m|i am) (?:all |almost |nearly |completely |about |totally |running )?(?:out of|low on) (.+)$/i.exec(t);
  if (m && !/^(?:time|town|here|there|luck|energy|ideas?|options|control|it|sorts|shape|breath|the .*|my .*|our .*|office|work|money|space|room|gas|battery)\b/i.test(m[1]) && m[1].split(" ").length <= 8) { const items = m[1].split(/\s*,\s*(?:and\s+)?|\s+and\s+/i).map((x) => x.replace(/^(?:some|a|an|more)\s+/i, "").trim()).filter(Boolean); if (items.length) return { k: "shop", items }; }

  // "My 3 o'clock to 4", "push the 2:30 to 3 tomorrow".
  m = /^(?:move|push|shift|bump|slide|reschedule)\s+(?:my |the |our )?(\d{1,2}(?::\d{2})?)(?:\s*(am|pm|a\.m\.|p\.m\.))?(?:\s*o'?clock)?(?:\s+(?:meeting|appointment|thing|one|call))?\s+(?:back\s+|up\s+)?to\s+(.+)$/.exec(s);
  if (m) {
    const d = dayRef(m[3], today) ?? { day: null, rest: m[3] }, at = saidTime(`at ${m[1]}${m[2] ? ` ${m[2].replace(/\./g, "")}` : ""}`), to = saidTime(/^(?:at |noon|midnight)/.test(d.rest) ? d.rest : `at ${d.rest}`);
    if (at && to && !to.rest.trim()) return { k: "moveat", at: at.t, to: to.t, day: d.day ?? today };
  }

  // "Push the filters to Friday": the task moves, no new one.
  m = /^(?:move|push|bump|shift|reschedule|delay|postpone|kick|put off)\s+(.+?)\s+(?:off\s+|back\s+|out\s+)?(?:to|until|till|for)\s+(.+)$/.exec(s);
  if (m) { const d = dayRef(m[2], today), what = clean(m[1]); if (d?.day && !d.rest.trim() && what && !aliasOf(what) && what.split(" ").length <= 8) return { k: "moveday", what, day: d.day, raw: t }; }

  const NEVER = /^(?:i|we|you)\b(?! heard)|\b(?:never|not|hasn'?t|haven'?t|didn'?t|won'?t|still)\b/;
  // "Dave got back to me", "Chris sent the quote", "heard back from Marty".
  m = /^(?:i )?(?:finally )?heard (?:back )?from ((?:the )?[\w'&.-]+(?: [A-Z][\w'&.-]+)?)$/i.exec(t)
    ?? /^((?:the )?[\w'&.-]+(?: [A-Z][\w'&.-]+)?) (?:finally )?(?:got back to (?:me|us)|(?:called|texted|emailed|wrote|messaged)(?: (?:me|us))? back|replied|responded|answered(?: me)?|came through)$/i.exec(t);
  if (m && !NEVER.test(s) && !/^(i|we|you|it|that|he|she|they|nobody|someone|no one)$/i.test(m[1])) return { k: "heard", who: m[1], what: null, raw: t };
  m = /^((?:the )?[\w'&.-]+(?: [A-Z][\w'&.-]+)?) (?:finally )?(?:sent|gave|brought|dropped off|delivered)(?: (?:me|us|over))? (?:the |my |a |our )?(.+)$/i.exec(t);
  if (m && !NEVER.test(s) && !/^(i|we|you|it|that)$/i.test(m[1])) return { k: "heard", who: m[1], what: m[2], raw: t };

  // "Cancel the haircut", "coffee with Marty is off".
  m = /^(?:cancel|call off|scrap)\s+(.+)$/.exec(s) ?? /^(.+?) (?:is|got|was|has been) (?:cancell?ed|called off)$/.exec(s);
  if (m) { const d = dayRef(m[1], today) ?? { day: null, rest: m[1] }, what = clean(d.rest || m[1]); if (what && !aliasOf(what) && what.split(" ").length <= 7 && !/\b(subscription|membership|order|account|service|card)\b/.test(what)) return { k: "cancelplan", what, day: d.day, raw: t }; }

  // "I didn't finish the paper", "didn't get to the filters".
  m = /^(?:i |we )?(?:didn'?t|did not|never|couldn'?t|haven'?t) (?:get to|got to|gotten to|get around to|finish|finished|do|done|get|make it to) (.+?)(?: (?:done|finished))?(?: (?:today|yet|tonight))?$/.exec(s);
  if (m && !/^(it|that|much|anything|sleep|enough)\b/.test(clean(m[1]))) return { k: "notdone", what: clean(m[1]), raw: t };
  return null;
}
