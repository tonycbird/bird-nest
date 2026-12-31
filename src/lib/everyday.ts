/* The everyday things, said the way people say them (Dec 29). A plan was read right, but "I don't work tomorrow", "I'm not
   going to make it to the gym", "set a reminder for tomorrow at 7 to unlock the doors" and "what's late?" went to Claude for
   hours, or turned into odd tasks. Two halves, both pure:
     plainly()     the same thing, in the words the rest of Perch already knows
     everydayOf()  what nothing else knew: what's late, this weekend, how long until, the grocery list, "I'm home"
   Whole sentences only: when something is left over that isn't understood, it's left alone. */
import { addDays } from "./time";
import { dowOf } from "./week";
import { cutAt, dayIn, inOrder, timeIn, weekdayOn, type Clock } from "./when";
import { isVerb, unGerund } from "./verbs";
import { mathOf } from "./quick-math";

export interface EdCtx { today: string; nowMin: number }

const WDAY = "(?:sun|mon|tues|wednes|thurs|fri|satur)day";
const PART = "(?:morning|afternoon|evening|night)";
/** A day, alone: "tomorrow", "Friday", "this afternoon", "the 12th", "January 8". */
const WHEN = `(?:today|tonight|tomorrow(?: ${PART})?|this ${PART}|(?:on |this |next )?${WDAY}(?: ${PART})?|(?:on )?the \\d{1,2}(?:st|nd|rd|th)|(?:on )?(?:january|february|march|april|may|june|july|august|september|october|november|december) \\d{1,2}(?:st|nd|rd|th)?|this weekend|next week|next weekend)`;
/** The words that only say when: "tomorrow at 7", "on Friday the 12th at noon", "every Tuesday night". */
const WHENS = `(?:(?:on|at|by|for|in|this|next|every|each|the|and|of|other|today|tonight|tomorrow|${WDAY}s?|${PART}s?|weekend|week|weekday|month|day|noon|midnight|early|late|first thing|(?:january|february|march|april|may|june|july|august|september|october|november|december)|\\d{1,2}(?::\\d{2})?(?:\\s?[AP]M)?|\\d{1,2}(?:st|nd|rd|th)),?\\s+)+`;
const re = (s: string, f = "i") => new RegExp(s, f);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const the = (x: string) => x.replace(/^(?:(?:the|my|our|all the|all of the|all my|those|these|that|this)\s+)+/i, "").trim();
const hhmm = (n: number) => `${((Math.floor(n / 60) + 11) % 12) + 1}${n % 60 ? `:${String(n % 60).padStart(2, "0")}` : ""} ${n < 720 ? "AM" : "PM"}`;

/* ---------- the parts of his usual day, however he names them ---------- */
const BLOCKS: [string, string][] = [
  ["the gym", "(?:the |my )?(?:gym|work ?outs?|working out|work out|lifting|lift|exercis(?:e|ing)|training session)"],
  ["study", "(?:the |my |our )?(?:study(?:ing)? ?time|study(?:ing)?|homework|school ?work)"],
  ["wind down", "(?:the |my |our )?wind(?:ing)? ?down"],
];
const blockIn = (s: string): { name: string; m: RegExpExecArray } | null => { for (const [name, r] of BLOCKS) { const m = re(`\\b${r}\\b`).exec(s); if (m) return { name, m }; } return null; };
const cut = (s: string, m: RegExpExecArray) => `${s.slice(0, m.index)} ${s.slice(m.index + m[0].length)}`;
/** What's left when the small words are out. Nothing left: that was the whole sentence. */
const rest = (s: string, more: string) => s.toLowerCase().replace(/[.,!']/g, (x) => (x === "'" ? "" : " ")).replace(re(`\\b(?:i|im|ill|id|ive|we|were|well|weve|am|are|is|isnt|be|been|able|to|the|my|our|a|an|it|its|at|for|on|of|going|gonna|go|get|getting|make|making|made|do|doing|really|just|probably|definitely|actually|think|guess|so|lets|let|us|can|could|will|would|want|wanna|like|have|has|gotta|need|perch|please|okay|ok|now|then|today|tonight|instead|${more})\\b`, "gi"), " ").replace(/\s+/g, " ").trim();

const NO = /\b(?:not|can'?t|cannot|won'?t|don'?t|didn'?t|couldn'?t|no time|too (?:tired|busy|sore|sick|late|wiped|beat)|skip(?:ping)?|miss(?:ing|ed)?|bail(?:ing)?|isn'?t happening|no way|nope|pass on|passing on)\b/i;
function skipSaid(s: string, c: EdCtx): string | null {
  const b = blockIn(s); if (!b) return null;
  const instead = /\binstead\b/i.test(s) && !timeIn(s, dayIn(s, c.today));
  if (!NO.test(s) && !instead) return null;
  if (/\b(?:don'?t let|didn'?t (?:have|need)|never|why|if)\b/i.test(s)) return null;
  const left = cut(s, b.m), d = dayIn(left, c.today);
  if (/\bworkouts\b/i.test(s) && !d) return null; // "I don't want workouts": the switch, not today's
  const bare = d ? `${left.slice(0, d.a)} ${left.slice(d.b)}` : left;
  if (rest(bare, "not|cant|cannot|wont|dont|didnt|couldnt|no|time|too|tired|busy|sore|sick|late|wiped|beat|skip|skipping|miss|missing|missed|bail|bailing|happening|way|nope|pass|passing|there|theres|feel|feeling|up|hit|hitting|any|this|out|session|there's")) return null;
  const day = instead && d && d.day > c.today ? c.today : d?.day ?? c.today; // "I'll study tomorrow instead": tonight's is off
  return day < c.today ? null : `skip ${b.name} ${sayDay(day, c.today)}`;
}
const sayDay = (d: string, today: string) => (d === today ? "today" : d === addDays(today, 1) ? "tomorrow" : d <= addDays(today, 6) ? ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][dowOf(d)] : `${["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"][+d.slice(5, 7) - 1]} ${+d.slice(8)}`);
/** "Can we push my study time to 8 tonight", "let's do study at 8", "I'll hit the gym at 6 tomorrow". */
function retimeSaid(s: string, c: EdCtx): string | null {
  const b = blockIn(s); if (!b || NO.test(s) || /\?$/.test(s)) return null;
  const left = cut(s, b.m), d = dayIn(left, c.today), t = timeIn(left, d); if (!t || t.end) return null;
  const spans = [t, ...(d && d.b > d.a ? [d] : [])].sort((x, y) => y.a - x.a);
  let bare = left; for (const x of spans) bare = `${bare.slice(0, x.a)} ${bare.slice(x.b)}`;
  if (rest(bare, "move|push|shift|bump|slide|change|reschedule|start|starting|hit|hitting|back|up|over|time|should|this|until|till|with|abby|plan|planning|there")) return null;
  if (d && d.day < c.today) return null;
  return `move ${b.name} to ${left.slice(t.a, t.b).replace(/^\s*(?:at|by|around|from|for|to|starting at|starting|starts at|starts)\s+/i, "").trim()}${d ? ` ${/\btonight\b/i.test(left) ? "tonight" : sayDay(d.day, c.today)}` : ""}`;
}

/* ---------- reminders, every way they're asked for ---------- */
const MADE = /^(?:please )?(?:(?:set|make|create|add|give|put(?: in)?|schedule|leave|do)(?: me| us)?(?: up)? (?:a |an |another |my )?(?:quick )?reminders?|(?:i|we)(?:'ll| will)? (?:need|want|could use)(?: a| another)? reminders?|reminder)\b[:,]?(?: (?:that says|saying))?\s+(.+)$/i;
function reminders(t: string, c: EdCtx): string {
  const m = MADE.exec(t);
  if (m) {
    const x = m[1].trim(); let k: RegExpExecArray | null;
    const led = (y: string) => (isVerb(y.split(/\s+/)[0]) ? "to" : "about");
    if (!/^(?:to|that|about)\s/i.test(x) && (k = re(`^(?:for |at |on |in )?(${WHENS})(to|that|about|for)\\s+(.+)$`).exec(x))) t = `remind me ${k[1].trim()} ${/^(?:about|for)$/i.test(k[2]) ? "about" : "to"} ${k[3]}`;
    else if ((k = /^(?:to|that)\s+(.+)$/i.exec(x))) t = `remind me to ${k[1]}`;
    else if ((k = /^(?:for |on )?([^:]{2,40}):\s*(.+)$/i.exec(x)) && re(`^${WHENS}$`).test(`${k[1].trim()} `)) t = `remind me ${k[1].trim()} ${led(k[2])} ${k[2]}`;
    else if ((k = /^(?:for|about|on|of)\s+(.+)$/i.exec(x))) t = `remind me about ${the(k[1])}`;
    else t = `remind me ${led(x)} ${the(x)}`;
  }
  // "Don't let me forget the diapers", "help me remember to call Dave", "make sure I lock up"
  t = t.replace(/^(?:please )?(?:and )?(?:don'?t|do not) let me forget (?:that )?(to|about)\s+/i, (_m, w: string) => `remind me ${w.toLowerCase()} `)
    .replace(/^(?:please )?(?:and )?(?:don'?t|do not) let me forget\s+(?!(?:to|about|that|i|i'm|we|it's)\b)(?:the |my |our |those |that )?/i, "remind me about ")
    .replace(/^(?:(?:please )?help me(?: to)?|(?:i|we) (?:really |also |still |just )*(?:need to|have to|gotta|got to|must|should|want to)) remember to\s+/i, "remind me to ")
    .replace(/^(?:please )?(?:make|be) sure (?:that )?i (?:(?:don'?t|do not) forget to |remember to )?/i, "remind me to ");
  if (!/^(?:please )?remind me\b/i.test(t)) return t;
  const early = c.nowMin < 5 * 60, late = (n: number) => c.nowMin >= n;
  const morning = early ? "this morning" : "tomorrow morning";
  return t.replace(/^(please )?remind me again\b/i, "$1remind me")
    .replace(/^((?:please )?remind me) (?:first thing(?: in the morning| tomorrow(?: morning)?)?|in the morning|when i (?:wake|get) up|(?:bright and )?early tomorrow(?: morning)?)(?=,? (?:to|about|that)\b)/i, `$1 ${morning}`)
    .replace(/^((?:please )?remind me) first thing (?=(?:on |this |next )?[a-z]+day\b)/i, "$1 ")
    .replace(/^((?:please )?remind me) (?:later(?: on)?(?: today)?|in a (?:little )?(?:while|bit)|in a little|a little later)(?=,? (?:to|about|that)\b)/i, `$1 ${late(19 * 60) ? "tomorrow morning" : `at ${hhmm(Math.min(20 * 60 + 30, Math.ceil((c.nowMin + (/bit|while|little/i.test(t.slice(0, 40)) ? 45 : 120)) / 15) * 15))}`}`)
    .replace(/^((?:please )?remind me) after lunch(?=,? (?:to|about|that)\b)/i, `$1 ${late(13 * 60) ? "tomorrow " : ""}at 1 PM`)
    .replace(/^((?:please )?remind me) after (?:dinner|supper)(?=,? (?:to|about|that)\b)/i, `$1 ${late(19 * 60) ? "tomorrow " : ""}at 7 PM`)
    .replace(/^((?:please )?remind me) (?:before bed|at bed ?time|before i go to (?:bed|sleep)|right before bed)(?=,? (?:to|about|that)\b)/i, `$1 ${late(20 * 60 + 30) ? "tomorrow " : ""}at 8:30 PM`)
    .replace(/^((?:please )?remind me) (?:after work|on (?:my|the) way home|when i (?:leave|get out of) work|after i get off(?: work)?)(?=,? (?:to|about|that)\b)/i, "$1 when I'm off work")
    .replace(/^((?:please )?remind me) (?:at work|when i(?:'m| am) at (?:work|the church|church)|when i get to (?:the )?church|once i(?:'m| am) at work)(?=,? (?:to|about|that)\b)/i, "$1 when I get to work")
    .replace(/^((?:please )?remind me) (?:before (?:work|i (?:leave|go)(?: for| to)?(?: work)?)|on (?:my|the) way to work|when i leave for work)(?=,? (?:to|about|that)\b)/i, "$1 before work")
    .replace(/^((?:please )?remind me) (?:at home|when i(?:'m| am) home|once i(?:'m| am) home)(?=,? (?:to|about|that)\b)/i, "$1 when I get home")
    .replace(/^((?:please )?remind me) this weekend(?=,? (?:to|about|that)\b)/i, `$1 ${sayDay(weekendOf(c.today).from, c.today)}`)
    .replace(/^((?:please )?remind me) (?:next week|early next week|at the (?:start|beginning) of next week)(?=,? (?:to|about|that)\b)/i, "$1 next Monday");
}

/* ---------- days ---------- */
/** This weekend: Saturday and Sunday, or what's left of it. Next weekend: next week's, like every "next" here. */
export function weekendOf(today: string, next = false): { from: string; days: number } {
  const w = dowOf(today);
  return next ? { from: weekdayOn("saturday", today, true), days: 2 } : w === 0 ? { from: today, days: 1 } : { from: addDays(today, 6 - w), days: 2 };
}
/** The day he said, "next week" (its Monday) and "this weekend" (its Saturday) too. */
function dayAt(x: string | undefined, today: string): string | null {
  if (!x) return null;
  if (/^(?:the )?(?:early |beginning of |start of )?next week$/i.test(x.trim())) return weekdayOn("monday", today, true);
  const we = /^(?:the |this |next )?weekend$/i.exec(x.trim()); if (we) return weekendOf(today, /^next/i.test(x.trim())).from;
  return dayIn(x, today)?.day ?? null;
}
const OFF: RegExp[] = [
  // "I don't work tomorrow", "I'm not working Friday", "I'm not going in tomorrow", "I don't have to work Friday", "I won't be at work Monday"
  "(?:so )?(?:i|we)(?:'m| am|'re| are|'ll| will)?(?: probably| definitely| actually)? ?(?:do not|don'?t|not|won'?t|no longer)(?: be)?(?: have to| need to| gonna| going to)?(?: be)? (?:work(?:ing)?|at work|going in(?: to work)?|go in(?: to work)?|going to work|go to work|coming in(?: to work)?)(?: at all)? (@)",
  "(?:i|we) (?:do not|don'?t) have (?:any )?work (@)",
  "(?:there'?s |i have |i(?:'ve| have) got )?no work (?:for me )?(@)",
  "(?:i|we)(?:'ve| have)?(?: got| get| took| have)?(?: all)? (@) off(?: work| from work)?",
  "(?:i|we)(?:'ve| have)?(?: got| get| took| have)? the day off (@)",
  "they(?:'re| are)? (?:gave|giving|gave) me (@) off",
  "(?:(?:the |our )?(?:office|church|building|campus|school|offices)|work|we)(?:'s|'re| is| are| will be| was)? closed(?: up| down)? (@)",
  "(@),? (?:(?:the |our )?(?:office|church|building|campus)|work|we)(?:'s|'re| is| are| will be)? closed",
  "(?:i|we)(?:'m| am|'re| are) taking (@) (?:off|instead)",
  "i(?:'m| am| just)? (?:calling|called|call) (?:in|out)(?: sick)?(?: (@))?",
  "i(?:'m| am) (?:home|staying home|at home) sick(?: (@))?",
  "i(?:'m| am| will be|'ll be)?(?: gonna be| going to be)? (?:off|on vacation|on pto|out|out of (?:the )?office|not working)(?: from)?(?: all)? (@)",
  "(?:i(?:'m| am) )?(?:taking|take) (?:pto|vacation|(?:the |a )?day off|time off)(?: from| for)?(?: all)? (@)",
].map((x) => re(`^${x.replace("@", "@@")}$`.replace("@@", `${WHEN}(?: (?:through|thru|to|until|till|and|or) (?:the )?(?:${WHEN}|weekend))?|the rest of the week|this week|(?:until|till) (?:next )?${WDAY}`)));
/** "I have Friday off", "I'm off Wednesday through Friday", "I have next week off": the first day and the last. */
function offSaid(s: string, c: EdCtx): { day: string; to: string | null } | null {
  const lead = re(`^((?:on |this |next )?${WHEN}),? ((?:so )?(?:i|i'?m|we|we'?re|there'?s|no)\\b.+)$`).exec(s); // "Tomorrow I'm not going to work"
  if (lead && !re(`\\b${WHEN}\\b`).test(lead[2])) { const x = offSaid(`${lead[2]} ${lead[1]}`, c); if (x) return x; }
  for (const r of OFF) {
    const m = r.exec(s); if (!m) continue;
    const x = (m[1] ?? "today").replace(/^on /i, "").replace(re(` ${PART}$`), "").toLowerCase(), t = c.today;
    if (/^(?:the rest of the week|this week)$/.test(x)) return { day: t, to: dowOf(t) === 0 ? null : addDays(t, 7 - dowOf(t)) };
    const till = /^(?:until|till) (?:next )?(\w+day)$/.exec(x); if (till) { const back = weekdayOn(till[1], addDays(t, 1), /next/.test(x)); return back > t ? { day: t, to: addDays(back, -1) } : null; }
    if (x === "next week") { const d = weekdayOn("monday", t, true); return { day: d, to: addDays(d, 6) }; }
    if (/weekend$/.test(x) && !/ (?:through|thru|to|until|till|and|or) /.test(x)) { const w = weekendOf(t, /^next/.test(x)); return { day: w.from, to: w.days > 1 ? addDays(w.from, 1) : null }; }
    const two = /^(.+?) (?:through|thru|to|until|till|and|or) (?:the )?(.+)$/.exec(x), a = dayAt(two ? two[1] : x, t); if (!a) return null;
    if (!two) return { day: a, to: null };
    let b = /weekend/.test(two[2]) ? addDays(a, (7 - dowOf(a)) % 7) : dayAt(two[2], a); if (!b) return null;
    if (/ (?:until|till) /.test(x)) b = addDays(b, -1); // "off till Monday": back on Monday
    if (/ (?:and|or) /.test(x) && b > addDays(a, 1) && !/weekend/.test(two[2])) return null; // Monday and Wednesday: not the Tuesday between
    return b >= a && Date.parse(b) - Date.parse(a) <= 21 * 864e5 ? { day: a, to: b === a ? null : b } : null;
  }
  return null;
}

/* ---------- the same thing, plainly ---------- */
/** His sentence, in words the rest of Perch knows. Anything it doesn't know comes back as it was. */
const ONE_DAY = "(?:today|tonight|tomorrow(?: night| morning)?|(?:this |next )?(?:mon|tues|wednes|thurs|fri|satur|sun)day(?: night| morning)?)";
const EACH_DAY = new RegExp(`^((?:(?:please|can you|could you|i need to|i want to|i have to|i gotta|i'm gonna|let'?s|go ahead and|perch)[ ,]+)*(?:skip|cancel|i'?m off|i am off|we'?re off|i'?m not working|i(?: am|'m)? (?:don'?t|won'?t|not) (?:have to )?work(?:ing)?|i'?m taking|take|i have|i'?ve got|we have|i get)\\b.*?)\\s*\\b(?:on )?(${ONE_DAY}(?:(?:\\s*,\\s*(?:and |or )?| and | or )(?:on )?${ONE_DAY})+)( off)?(?: this week| next week)?$`, "i");
/** "I'm off Monday and Wednesday", "skip the gym Thursday and Friday": the same thing said once for each day (Dec 30: only the first day heard it).
    Days in a row off are one stretch already, so those stay as he said them. */
export function eachDay(said: string, today: string): string[] | null {
  const s = said.trim().replace(/[.!]+$/, ""), m = EACH_DAY.exec(s); if (!m) return null;
  if (/\b(?:have|got|get|take|taking)\b/i.test(m[1]) && !(m[3] && /\b(?:i have|i'?ve got|we have|i get|take|i'?m taking)$/i.test(m[1].trim()))) return null; // "I have the baby Monday and Wednesday"
  const days = inOrder(m[2].split(/\s*,\s*(?:and |or )?| and | or /i).map((x) => x.replace(/^on /i, "").trim()).filter(Boolean), today), at = days.map((d) => dayIn(d, today)?.day ?? "");
  if (days.length < 2 || at.some((d) => !d) || new Set(at).size !== at.length) return null;
  const off = !/\b(?:skip|cancel)\b/i.test(m[1]); if (off && at.every((d, i) => !i || d === addDays(at[i - 1], 1))) return null;
  return days.map((d) => (off ? `I'm off ${d}` : `${m[1].replace(/^(?:(?:please|can you|could you|i need to|i want to|i have to|i gotta|i'm gonna|let'?s|go ahead and|perch)[ ,]+)+/i, "")} ${d}`));
}
export function plainly(said: string, c: EdCtx): string {
  let t = said.replace(/\s+/g, " ").trim();
  const q = /\?$/.test(t);
  t = t.replace(/\b(?:i'm |i am |i'll |i will )?(?:doing|hitting|do|hit) (?:legs|chest|arms|shoulders|back and biceps|cardio|upper body|lower body|(?:leg|chest|arm|push|pull|back|shoulder) day)(?= (?:at|tomorrow|today|tonight|in the morning)\b)/i, "the gym");
  t = t.replace(/^(?:(?:i(?:'d| would)? (?:really |just )?(?:need|want|like|love)(?: for)? you to)|do me a favor(?: and|,)|be a (?:pal|friend) and|(?:please )?(?:just )?go ahead and|let'?s go ahead and|(?:please )?(?:make|be) sure (?:that )?you|if you (?:can|could|would),?(?: please)?)\s+(?=\S)/i, "")
    .replace(/^would you mind\s+(.+?)\??$/i, (_m, x: string) => unGerund(x));
  const end = /[.!]+$/.exec(t)?.[0] ?? "", s = t.slice(0, t.length - end.length).trim();
  if (!s || s.length > 220) return t;

  const rm = reminders(s, c); if (rm !== s) return rm;
  if (q) return t;

  const sk = skipSaid(s, c); if (sk) return sk;
  const mv = retimeSaid(s, c); if (mv) return mv;

  let m: RegExpExecArray | null;
  // "I already did the filters", "just got done with the filters", "got the filters done", "I was able to finish the paper"
  m = /^did\s+(?!(?:the|my|our|all|some|both|a|an|those|these|his|her|their|laundry|dishes|homework|devotions|chores|errands|yard ?work|paperwork|inventory|[a-z]+s)\b)/i.test(s) ? null : /^(?:(?:yeah|yep|yes|okay|well|so)[, ]+)*(?:i |we )?(?:just |already |finally |also |actually )*(?:did|got done (?:with|doing)|am done with|(?:was|were) able to (?:do|finish|get)|managed to (?:do|finish)|got around to(?: doing)?) (?!i\b|you\b|we\b|he\b|she\b|they\b|not\b|it$|that$|this$|good$|great$|well$|okay$|a lot\b|nothing\b|some(?:thing)?\b|my best\b)(.+)$/i.exec(s);
  if (m && !/\b(?:but|because|until|if|when)\b/i.test(m[1])) return `I finished ${m[1].replace(/\s+done$/i, "")}`;
  m = /^(?:(?:yeah|yep|yes|okay)[, ]+)?(?:i |we )?(?:finally |just |already )*got (?:the |my |our |all the )(.+?) (?:done|finished|taken care of|knocked out)$/i.exec(s);
  if (m) return `I finished the ${m[1]}`;

  // "Add Seth's birthday, it's May 4th", "Abby's birthday is coming up on February 12th", "Micah was born on April 2nd"
  const DATE = "((?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.? \\d{1,2}(?:st|nd|rd|th)?(?:,? \\d{4})?)";
  m = re(`^(?:(?:add|put|save|remember|note|write down)(?: down| in| that)? )?((?:[\\w'.-]+ ){0,3}?[\\w.-]+(?:'s|s'|s) (?:birthday|bday|b-day|anniversary)|(?:my|our) (?:wedding )?anniversary)(?:,| is| was| it'?s| that'?s|:)*(?: coming up)?(?: on| is| it'?s| the)* ${DATE}(?: (?:to|on|in) (?:my|the|our) (?:calendar|dates|list))?$`).exec(s);
  if (m) return `${m[1].replace(/\bb-?day\b/i, "birthday")} is ${m[2]}`;
  m = re(`^([A-Z][\\w'-]*(?: [A-Z][\\w'-]*)?|my \\w+|the baby) (?:was born(?: on)?|turns \\w+(?: on)?|is turning \\w+(?: on)?) (?:the )?${DATE}$`).exec(s);
  if (m) return `${cap(m[1])}'s birthday is ${m[2]}`;

  // "Save this number, 208-555-0188, it's the boiler guy"
  m = /^(?:save|write down|note|remember|keep)(?: down)?(?: this| the| that)?(?: phone)? number[:,]? ([\d(][\d() .-]{6,16}\d),? (?:it'?s|that'?s|this is|is|for|belongs to) (.+)$/i.exec(s);
  if (m) return `remember ${m[2].replace(/'s$/i, "")}'s number is ${m[1].trim()}`;
  return t;
}

/* ---------- what nothing else knew ---------- */
/** The part of a day he asked about: "do I have anything Friday morning?" */
export type DayPart = "morning" | "afternoon" | "evening";
export type Everyday =
  | { k: "shift"; day: string; start: Clock | null; end: Clock | null }
  | { k: "swapdays"; a: string; b: string }
  | { k: "latework"; day: string }
  | { k: "same"; day: string }
  | { k: "maps"; to: string }
  | { k: "math"; text: string }
  | { k: "clearchat" }
  | { k: "ahead"; ask: { from: string; to: string; label: string; due: boolean } }
  | { k: "listof"; kind: "calls" | "errands" | "buy"; place: string | null }
  | { k: "open"; what: "ahead" | "week" | "jobs" | "prayers" }
  | { k: "job"; job: { do: "owed" } }
  | { k: "shop"; items: string[] }
  | { k: "ask"; q: "one" | "sun" | "date" | "freeweek" | "late" | "weekend" | "start" | "next" | "work" | "meetings" | "tomorrow" | "today" | "off" | "leave"; day: string; part?: DayPart }
  | { k: "day"; day: string; kind: "off"; to?: string }
  | { k: "find"; what: string; ask: "until" | "where" | "when" }
  | { k: "here"; where: "home" | "work" | "gym" | "up" | "leaving" | "back" }
  | { k: "nowdone"; what: string | null }
  | { k: "night" }
  | { k: "running"; mins: number | null; to: string | null }
  | { k: "done"; what: string; win: string }
  | { k: "chat"; what: "how" | "praise" | "love" | "who" | "there" | "bad" | "listening" | "mind" | "verse" | "me" | "new" | "sick" | "ache" }
  | { k: "groc"; do: "show" | "clear" | "off" | "got"; items: string[]; raw: string }
  | { k: "startlist"; name: string; steps: string }
  | { k: "clearday"; day: string; part: DayPart | null }
  | { k: "pushall"; day: string }
  | { k: "moveday"; what: string; day: string; raw: string }
  | { k: "notdone"; what: string; raw: string }
  | { k: "one"; text: string }
  | { k: "recall"; q: string };

/* "What's late?", "did I forget anything?", "what am I behind on?" */
const LATEW = "(?:late|overdue|past due|behind|slipping|falling behind|slipped)", NOWISH = "(?: (?:right now|today|yet|this week))?";
const LATE = [`${LATEW}`, `what(?:'?s| is| all is)(?: (?:already|still|all))? ${LATEW}${NOWISH}`, `what (?:tasks|things|stuff|bills)? ?(?:are|is) ${LATEW}${NOWISH}`, `show me (?:what'?s|everything that'?s|anything) ${LATEW}`,
  `(?:is|are) (?:there )?(?:anything|any (?:tasks|things|bills)) (?:that'?s |that are )?${LATEW}${NOWISH}`, `(?:do i have )?any(?:thing| tasks)(?: that'?s)? ${LATEW}${NOWISH}`, `am i (?:behind|late)(?: on anything)?${NOWISH}`,
  `what (?:did i (?:miss|forget)|am i (?:forgetting|missing|behind on))${NOWISH}`, `(?:did i|have i|am i) (?:forget|miss|forgotten|missed|forgetting|missing) (?:anything|something)${NOWISH}`,
  `what (?:have ?n'?t i|have i not) (?:done|finished|gotten to|got to|gotten done)${NOWISH}`, `what(?:'?s| is) (?:still )?(?:not done|undone|unfinished)${NOWISH}`].map((x) => re(`^${x}$`));

const items = (x: string) => x.split(/\s*,\s*(?:and\s+)?|\s+and\s+/i).map((y) => the(y).replace(/^(?:some|a|an|more)\s+/i, "").trim()).filter(Boolean);
const LIST = "(?:(?:the |my |our )?(?:grocery|groceries|shopping|store) ?list)";

export function everydayOf(said: string, q: boolean, c: EdCtx): Everyday | null {
  const { today } = c, s = said.toLowerCase().replace(/[?.!]+$/, "").replace(/\s+/g, " ").trim();
  if (!s || s.length > 160) return null;
  let m: RegExpExecArray | null;
  const dayOf = (x: string | undefined) => dayAt(x, today);

  if (/^(?:i |we )?(?:just |already |finally )*(?:did|finished|completed|got) (?:it|that|this|that one)(?: done| finished| now)?$/.test(s)) return { k: "nowdone", what: null };
  /* "What about Saturday?", "and Sunday?": the last question again, for that day */
  m = / next week$/.test(s) ? null : re(`^(?:and|and then|what about|how about|and what about|and how about) (${WHEN})$`).exec(s);
  if (m && dayOf(m[1])) return { k: "same", day: dayOf(m[1])! };
  const mt = mathOf(said); if (mt) return { k: "math", text: mt };
  m = /^(?:(?:get |give |show )(?:me )?)?(?:directions|navigate|take me|the way|driving directions) (?:to|toward) (?:the )?(.{2,40})$|^how (?:far(?: away)?|long(?: a drive| of a drive)?) is (?:it|the drive) (?:to|from here to) (?:the )?(.{2,40})$|^how do i get to (?:the )?(.{2,40})$/.exec(s);
  if (m && !/^(?:it|that|work|home|sleep|bed|be)$/.test(m[1] ?? m[2] ?? m[3])) { const to = m[1] ?? m[2] ?? m[3], at = said.toLowerCase().lastIndexOf(to); return { k: "maps", to: at >= 0 ? said.slice(at, at + to.length) : to }; }
  m = re(`^(?:show me|go to|open|let me see|pull up|look at)(?: what'?s on| my)? (${WHEN})$`).exec(s);
  if (m && dayOf(m[1]) && !/week$/.test(m[1])) { const d = dayOf(m[1])!; return { k: "ask", q: d === today ? "today" : "tomorrow", day: d }; }
  if (/^(?:show me|open|go to|pull up|see|let me see|look at)(?: my| the)? (?:calendar|coming up|whole calendar|schedule)$/.test(s)) return { k: "open", what: "ahead" };
  /* Questions */
  if (LATE.some((r) => r.test(s))) return { k: "ask", q: "late", day: today };
  m = /^(?:what(?:'s| is)?|do (?:i|we) have|anything|is there anything|how'?s|what (?:do|are|am) (?:i|we)(?: have| doing)?|are we|am i)\b.*\b(this|next|the) weekend\b/.exec(s);
  if (m && !/\b(?:weather|snow|rain|cold|warm)\b/.test(s)) return { k: "ask", q: "weekend", day: weekendOf(today, m[1] === "next").from };
  if (/^(?:this |the )?weekend$/.test(s)) return { k: "ask", q: "weekend", day: weekendOf(today).from };
  // "What am I doing Saturday?" is about Saturday, not now.
  m = re(`^what (?:am i|are we) (?:doing|supposed to (?:do|be doing)|up to) (?:on )?(${WHEN})$`).exec(s) ?? re(`^what(?:'s| is) (?:happening|going on|up|the plan)(?: for| on)? (${WHEN})$`).exec(s);
  if (m) { const d = dayOf(m[1]); if (d) return { k: "ask", q: d === today ? "today" : "tomorrow", day: d }; }
  m = re(`^(?:what time|when|how early) (?:does|do|is|am|should|will)?\\s*(?:my|the)? ?(?:day|morning) (?:start|begin|get going)s?(?: (${WHEN}))?$`).exec(s)
    ?? re(`^(?:what time|when|how early) (?:do i (?:have to|need to|gotta|got to)|should i|am i supposed to|must i|do i) (?:get up|wake up|be up|be awake|set (?:my|the|an) alarm)(?: for)?(?: (${WHEN}))?$`).exec(s)
    ?? re(`^what(?:'s| is) (?:the |my )?first (?:thing|meeting|appointment|plan)(?: i have| i've got| on (?:my calendar|the calendar))?(?: (${WHEN}))?$`).exec(s);
  if (m) return { k: "ask", q: "start", day: dayOf(m[1]) ?? (c.nowMin > 9 * 60 ? addDays(today, 1) : today) };
  // "How late do I work Saturday?", "what time do I get off today?", "do I work tomorrow?"
  m = re(`^(?:how late|how long|what time|when) (?:do|am|will|should) i (?:work(?:ing)?(?: until| till)?|get off|done|get done|get out|be done|off)(?: of)?(?: work)?(?: (${WHEN}))?$`).exec(s) ?? re(`^(?:am i working|do i (?:have to )?work|do i have work|am i (?:on|scheduled))(?: (${WHEN}))?$`).exec(s);
  if (m && s !== "when am i off") return { k: "ask", q: "work", day: dayOf(m[1]) ?? today };
  m = re(`^(?:am i off|do i have (?:the day |it )?off)(?: (${WHEN}))?$`).exec(s) ?? re(`^do i have (${WHEN}) off$`).exec(s);
  if (m && m[1]) return { k: "ask", q: "work", day: dayOf(m[1]) ?? today };
  // "When's sunset?", "what's today's date?", "did Dave pay me?"
  if (/^(?:what time|when)(?:'s| is| does| will)?(?: the)? (?:sun ?(?:rise|set|up|down)|sun (?:come up|rise|go down|set)|it (?:get|be) (?:dark|light)|dark|light out)(?: (?:today|tonight|tomorrow|out|set|come))*$|^(?:sunrise|sunset)(?: (?:today|tonight|tomorrow|time))*$|^how late is it light(?: out)?$/.test(s)) return { k: "ask", q: "sun", day: /\btomorrow\b/.test(s) ? addDays(today, 1) : today };
  if (/^(?:what(?:'s| is)?|whats) (?:the |today'?s |today )*(?:date|day)(?: (?:is it|today|is today))*(?: today)?$|^what day (?:is it|of the week is it)(?: today)?$|^what is today$|^what's today$/.test(s)) return { k: "ask", q: "date", day: today };
  m = re(`^what(?:'s| is|'ll be| will be)? (?:the )?(?:date|day)(?: is| on| of| for)? (?:this |next )?(${WHEN})$`).exec(s) ?? re(`^what (?:date|day) is (${WHEN})$`).exec(s); if (m && dayOf(m[1])) return { k: "ask", q: "date", day: dayOf(m[1])! };
  if (/^(?:did|has|have) (?!i\b|you\b|we\b|it\b|that\b)(.{2,30}?) (?:paid|pay)(?: me| up| us| yet)*$|^(?:how much|what) (?:do|does|did) (?!i\b|we\b|you\b)(.{2,30}?) (?:still )?owe (?:me|us)$/.test(s)) return { k: "job", job: { do: "owed" } };
  if (/^when can (?:i|we) .+ this week$|^when (?:am i|are we|will i be|do i have time)(?: free)?(?: .+)? this week$/.test(s)) return { k: "ask", q: "freeweek", day: today };
  m = re(`^(?:what(?:'s| is|s)?(?: all)?|(?:is|do i have) anything|anything|what do i have) due (?:on |by )?(${WHEN})$`).exec(s);
  if (m && dayOf(m[1]) && !/week/.test(m[1])) { const d = dayOf(m[1])!; return { k: "ahead", ask: { from: d, to: d, label: sayDay(d, today), due: true } }; }
  if (/^(?:show me|open|see|let me see|what about|how about|and) (?:the )?next week$/.test(s)) { const d = dayAt("next week", today)!; return { k: "ahead", ask: { from: d, to: addDays(d, 6), label: "next week", due: false } }; }
  // "Who do I need to call?", "what errands do I have?", "what do I need at Lowe's?", "what's my one thing?"
  if (/^(?:who (?:all )?(?:do i (?:have to|need to|still need to|gotta)|should i|am i supposed to) (?:call|text|email|get back to|call back|talk to)(?: back)?(?: today| tomorrow)?|what (?:phone )?calls (?:do i (?:have|need)(?: to make)?|are left)(?: today)?|(?:my )?(?:phone )?calls(?: to make)?)$/.test(s)) return { k: "listof", kind: "calls", place: null };
  if (/^(?:what (?:all )?errands (?:do i have|are left|do i need to run)(?: today| tomorrow| to run)?|(?:my )?errands(?: list)?)$/.test(s)) return { k: "listof", kind: "errands", place: null };
  m = /^what (?:all )?(?:do i|do we|should i|am i supposed to) (?:still )?(?:need|have|get|buy|pick up)(?: to (?:buy|get|pick up|order|grab))?(?: (?:at|from) (?:the )?(.{2,24}))?$/.exec(s);
  if (m && (m[1] || /\b(?:buy|get|pick up|order|grab)$/.test(s)) && !/^(?:church|work|home|school)$/.test(m[1] ?? "")) return { k: "listof", kind: "buy", place: m[1] ?? null };
  if (/^what(?:'s| is| was) (?:my |the |today'?s )?one thing(?: today| for today)?$|^what did i (?:say|pick) (?:for |as )?(?:my |the )?one thing(?: was)?$/.test(s)) return { k: "ask", q: "one", day: today };
  if (/^how (?:many (?:things|tasks)|much) (?:do i (?:have|still have)|is left|are left)(?: left)?(?: to do| on my list)?(?: today)?$/.test(s)) return { k: "ask", q: "today", day: today };
  m = re(`^what (?:all )?(?:do i|should i) (?:need|have|bring|have ready|get ready) (?:for|ready for) (${WHEN})$`).exec(s); if (m && dayOf(m[1])) return { k: "ask", q: dayOf(m[1]) === today ? "today" : "tomorrow", day: dayOf(m[1])! };
  // "What's after this?", "then what?"
  if (/^(?:what(?:'s| is) after (?:this|that|it)|then what|and then(?: what)?|what do i do (?:next|after this|after that)|what comes next|what(?:'s| is) coming up next|what(?:'s| is) on deck)$/.test(s)) return { k: "ask", q: "next", day: today };
  m = re(`^(?:what(?:'s| is| do i have| have i got)?|do i have|is there|have i got|anything)(?: anything| something| much)?(?: going on| happening| left| on| planned)? (?:after|the rest of(?: the)?|later) ?(?:lunch|work|dinner|supper|noon|church|the day|my day|today|tonight)?(?: (${WHEN}))?$`).exec(s);
  if (m) { const d = dayOf(m[1]) ?? today; return { k: "ask", q: d === today ? "today" : "tomorrow", day: d, ...(/after (?:lunch|noon)/.test(s) ? { part: "afternoon" as const } : /after (?:work|dinner|supper)/.test(s) ? { part: "evening" as const } : {}) }; }
  // "How long until my next thing?", "how many days until my hunting trip?", "how long till the paper is due?"
  m = /^how (?:long|many (?:more )?(?:days|weeks|hours|minutes|months)|much (?:more )?time|soon)(?: (?:do i have|have i got|is it|do we have|is there|it is))?(?: left)? (?:until|till|til|before|to)(?: i (?:have to|need to|go to|leave for|start|get to|have))? (.+)$/.exec(s) ?? /^how (?:far away|far off|far out|soon) is (.+)$/.exec(s) ?? /^(?:days|weeks) (?:until|till) (.+)$/.exec(s);
  if (m) {
    const x = the(m[1].replace(/\s+(?:is|are) (?:due|here|over|done)$/, "").replace(/\s+(?:start|starts|begin|begins|come|comes|get here|gets here|happens)$/, ""));
    if (/^(?:next )?(?:thing|meeting|one|appointment|plan)$|^next$/.test(x)) return { k: "find", what: "", ask: "until" };
    if (/^(?:leave|go|head out|take off|get going)$/.test(x)) return { k: "ask", q: "leave", day: today };
    if (x) return { k: "find", what: x, ask: "until" };
  }
  // "Where am I meeting TJ?", "what time am I meeting with TJ?", "when do I see the dentist?"
  m = /^(where|when|what time|what day) (?:am i|are we|do i|do we|will i|i'm|is) (?:supposed to )?(?:be )?(?:meet(?:ing)?|see(?:ing)?|having|get(?:ting)? together)(?: up)?(?: with)? (.+)$/.exec(s);
  if (m && !dayOf(m[2])) return { k: "find", what: the(m[2]), ask: m[1] === "where" ? "where" : "when" };
  m = re(`^who (?:am i|are we|do i|do we) (?:supposed to )?(?:meet(?:ing)?|see(?:ing)?|have|having)(?: with)?(?: (${WHEN}))?$`).exec(s);
  if (m) return { k: "ask", q: "meetings", day: dayOf(m[1]) ?? today };
  // The grocery list. He says what goes on it; here he looks at it, crosses things off, or clears it.
  if (re(`^(?:(?:what(?:'s| is|s)|what do (?:i|we) have|show(?: me)?|open|read(?: me)?|see|pull up|let me see)(?: on)? )?${LIST}$`).test(s) || re(`^what(?:'s| is|s)?(?: all)?(?: still)?(?: left)? on ${LIST}$`).test(s) || /^what (?:do|did|all do) (?:i|we) (?:still )?need (?:from|at) (?:the )?(?:store|grocery store|grocery|costco|walmart|winco|fred meyer|super ?1|safeway|target)$|^what(?:'s| is) on the list for (?:the )?(?:store|costco|walmart|winco)$/.test(s)) return { k: "groc", do: "show", items: [], raw: said };
  // "What's the boiler guy's name?": only he could have told Perch.
  if (q && /^(?:what(?:'s| is| was)|whats|who(?:'s| is)|whos) (?:the |my |our |that )?[\w' .&-]{2,40}?(?:'s| of the| for the)? (?:(?:phone |cell |work |unit |room |account |part |model |serial )?(?:number|name|extension|email|address|code|size|birthday))$/.test(s) && !/\b(?:today|tomorrow|tonight|bill|meeting|bird)\b/.test(s)) return { k: "recall", q: said };
  if (q && /^(?:what(?:'s| is| was)|whats) (?:the |my |our )?(?:name|number|phone number|extension|email|address|code|size) (?:of|for|to) (?:the |my |our )?[\w' .&-]{2,40}$/.test(s) && !/\b(?:today|tomorrow|tonight|bill|meeting|bird)\b/.test(s)) return { k: "recall", q: said };
  if (q) return chat(s);

  /* His hours, when they aren't the usual ones: "I work 10 to 6 Saturday", "I have to work until 8 tomorrow", "I start at 10" */
  const sh = shiftSaid(said, c); if (sh) return sh;
  m = re(`^(?:please )?(?:swap|switch|trade) (?:my )?(${WHEN}) (?:and|for|with) (${WHEN})(?: around)?$`).exec(s);
  if (m) { const a = dayOf(m[1]), b = dayOf(m[2]); if (a && b && a !== b) return { k: "swapdays", a, b }; }
  /* A day off, or a few */
  const off = offSaid(s, c); if (off) return { k: "day", day: off.day, kind: "off", ...(off.to ? { to: off.to } : {}) };

  /* Where he is, and good night */
  if (/^(?:(?:okay|alright|well)[, ]+)?(?:i'?m |i am |just |finally )*(?:home|got home|made it home|back home|at home|home now|home from work|back at the house)(?: now)?$/.test(s)) return { k: "here", where: "home" };
  if (/^(?:i'?m |i am |just )*(?:at work|got to work|here at work|made it to work|at the church|at church|clocked in|on the clock)(?: now)?$/.test(s)) return { k: "here", where: "work" };
  if (/^(?:i'?m |i am )?(?:heading|going|headed|off|on my way|on the way|driving|leaving)(?: over| out)? (?:to|for) (?:the )?gym(?: now)?$|^(?:i'?m |just )*(?:at the gym|got to the gym)(?: now)?$/.test(s)) return { k: "here", where: "gym" };
  if (/^(?:i'?m |i am |just )*(?:up|awake|woke up|got up|out of bed)(?: now)?$/.test(s)) return { k: "here", where: "up" };
  if (/^(?:i'?m |i am )?(?:leaving|heading out|headed out|on my way|on the way|out the door|walking out(?: the door)?|taking off|in the (?:truck|car))(?: now)?$|^(?:i'?m |i am )?(?:heading|headed|driving|leaving|off|on my way)(?: in)? (?:to|for) (?:work|the church)(?: now)?$/.test(s)) return { k: "here", where: "leaving" };
  if (/^(?:i'?m |i am )?back(?: now)?$/.test(s)) return { k: "here", where: "back" };
  if (/^(?:i'?m |i am |just )*(?:leaving work|left work|leaving the church|getting off work|got off work|heading home|headed home|on my way home|driving home|done for the day|clocking out|clocked out|calling it a day|out of (?:work|here))(?: now| for the day| from work)?$|^(?:work|my shift)(?:'s| is) over$/.test(s)) return { k: "nowdone", what: "work" };
  if (/^(?:(?:add|make|create|start|new|put in|set up|set)(?: me)?(?: a| an| another)?(?: new)? (?:task|event|reminder|to-?do|appointment|plan|meeting|thing|something)|new one|add something|add one)$/.test(s)) return { k: "chat", what: "new" };
  if (/^(?:(?:make|start|create|new|begin)(?: me)?(?: a| an| another)?(?: new)? (?:check ?)?list)$/.test(s)) return { k: "startlist", name: "", steps: "" };
  if (/^(?:start over|clear (?:this|the (?:chat|thread|conversation|screen)|all this)|new (?:chat|conversation)|fresh start)$/.test(s)) return { k: "clearchat" };
  m = re(`^(?:i|i'?m) (?:have to |need to |gotta |got to |am )?(?:work(?:ing)?|staying) late(?: at work)?(?: (${WHEN}))?$`).exec(s); if (m) return { k: "latework", day: dayOf(m[1]) ?? today };
  if (/^(?:good ?night|night|nighty night|'?night)(?:[, ]+(?:perch|bud|buddy|man))?$|^(?:(?:okay|alright|well)[, ]+)?(?:i'?m |i am )?(?:going|heading|headed|off|about to (?:go|head)|time)(?: straight)? (?:to|for) (?:bed|sleep)(?: (?:early|now|for the night))*(?: tonight)?$/.test(s)) return { k: "night" };
  // "I'm running 20 minutes late", "I'm going to be late for the staff meeting"
  if (/^running (?:a (?:little|bit) )?(?:late|behind)$/.test(s)) return { k: "running", mins: null, to: null };
  m = /^(?:hey[, ]+)?(?:i'?m|i am|we'?re|we are|i'?ll be|i will be|i might be|i'?m (?:going to|gonna) be|we'?re (?:going to|gonna) be) (?:running )?(?:(?:about |like |maybe |probably )*(\d{1,2}|five|ten|fifteen|twenty|thirty|a few|a couple) ?(?:more )?(?:min(?:ute)?s?) )?(?:late|behind)(?: (?:to|for) (.+?))?(?: today| again| this morning)?$/.exec(s);
  if (m && (m[1] || /\b(?:running|be) |late (?:to|for)\b|late$/.test(s))) { const N: Record<string, number> = { five: 5, ten: 10, fifteen: 15, twenty: 20, thirty: 30, "a few": 5, "a couple": 5 }; return { k: "running", mins: m[1] ? N[m[1]] ?? +m[1] : null, to: m[2] ? the(m[2]) : null }; }
  // "I worked out", "I studied", "I did my devotions"
  if (/^(?:i |we )?(?:just |already |finally )*(?:worked out|lifted|hit the gym|went to the gym|got (?:my|a) work ?out in|(?:did|finished) my work ?out|got a lift in)(?: today| this morning)?$/.test(s)) return { k: "done", what: "gym", win: "Worked out" };
  if (/^(?:i |we )?(?:just |already |finally )*(?:studied|did my (?:studying|homework)|got my studying (?:in|done))(?: today| tonight)?$/.test(s)) return { k: "done", what: "study", win: "Studied" };
  const ch = chat(s); if (ch) return ch;

  /* The grocery list */
  if (re(`^(?:clear|empty|wipe|erase|reset|delete)(?: off| out)? ${LIST}$`).test(s) || re(`^(?:i |we )?(?:just )?(?:got|bought|grabbed|picked up) (?:everything|all of it|it all|all)(?: (?:on|off|from) ${LIST})?$`).test(s) || /^(?:i |we )?(?:just )?(?:got|did|finished|bought|picked up)(?: all)? the (?:groceries|grocery shopping|shopping)$/.test(s)) return { k: "groc", do: "clear", items: [], raw: said };
  m = re(`^(?:please )?(?:take|remove|cross|scratch|drop|delete)(?: off)? (.+?)(?: off(?: of)?| from) ${LIST}$`).exec(s) ?? /^(?:we|i) (?:don'?t|do not) need (.+?) (?:anymore|any more|after all)$/.exec(s);
  if (m) return { k: "groc", do: "off", items: items(m[1]), raw: said };
  m = /^(?:i |we |abby )?(?:just |already |finally )*(?:got|bought|grabbed|picked up)(?: us)? (?!a call\b|home\b|done\b|back\b|up\b|to\b|it\b|that\b|here\b|there\b|off\b|out\b|into\b|the job\b|lucky\b|sick\b|engaged\b|married\b|paid\b|fired\b|hired\b|hurt\b)((?:the |some |more |our )?[a-z][a-z' -]{1,40}(?:(?:, | and |, and )(?:the |some |more )?[a-z][a-z' -]{1,40}){0,6})$/.exec(s);
  if (m && !/\b(?:from|with|at|for|in|on|about|a new|a text|an email|a quote|when|because)\b|\b(?:done|working|going|clean|set up|[a-z]{2,}ed|fixed|hung|cut)$/.test(m[1])) return { k: "groc", do: "got", items: items(m[1]), raw: said };

  m = /^(?:i|we)(?:'ve| have)? (?:just |already |also )*(?:ran out of|run out of|used up(?: all)?|used the last of|finished(?: off)? the last of|ate the last of|need more) (.+)$/.exec(s);
  if (m && m[1].split(" ").length <= 9 && !/\b(?:time|room|space|money|energy|patience|gas|help|sleep|for|at)\b/.test(m[1])) return { k: "shop", items: items(m[1]) };

  /* A new list, with or without what goes on it */
  m = /^(?:please )?(?:(?:make|start|create|begin|build|write|do|give)(?: me| us)?|(?:i|we) (?:need|want)(?: to (?:make|start))?|new)(?: a| an| another| my| our| the)?(?: new)? (packing|supply|supplies|camping|hunting|reading|gift|christmas|wish|honey ?do|punch|materials?|tool)? ?(?:check ?)?list(?: (?:for|of|called|named|about)(?: (?:the|my|our|a|all the|all my))?(?: (?:things|stuff|what)(?: (?:to|i need to|we need to|i need for|we need for|for))?)? (.+?))?(?:\s*(?::|,? with| -|,? including|,? like)\s+(.+))?$/i.exec(said.replace(/[.!]+$/, "").trim());
  if (m && (m[1] || m[2])) {
    const kind = (m[1] ?? "").toLowerCase(), what = (m[2] ?? "").trim(), name = cap(kind ? `${kind} list${what && !/^(?:things|stuff)$/i.test(what) ? ` for ${what}` : ""}` : what);
    if (!/\b(?:grocer|shopping|store|to-?do|todo|prayer|tasks?)\b/i.test(`${kind} ${what}`) && !dayIn(what, today) && !/^(?:do|get done)\b/i.test(what) && name.split(" ").length <= 7) return { k: "startlist", name, steps: (m[3] ?? "").trim() };
  }

  /* Clearing a day: what's movable goes, plans stay */
  m = re(`^(?:please )?(?:clear|free up|open up|empty|wipe|clear out|clear off)(?: up)? (?:my |the |our |all of |everything (?:on|for|off) )?(?:(?:schedule|calendar|plate|list|day)(?: for| on)? ?)?(${WHEN}|day|schedule|plate|afternoon|morning|evening)?(?:'s (?:tasks|list|schedule))?$`).exec(s);
  if (m && s !== "clear" && s.split(" ").length >= 2) { const d = dayOf(m[1]) ?? (/\btomorrow\b/.test(s) ? addDays(today, 1) : today), p = /\b(morning|afternoon|evening|night)\b/.exec(s)?.[1]; return { k: "clearday", day: d, part: (p === "night" ? "evening" : p ?? null) as DayPart | null }; }
  m = re(`^(?:please )?(?:put|push|move|bump|leave|kick)(?: off)? (?:everything|it all|all of it|all of this|the whole day|my whole day|my day|the rest of my day|today|today's stuff|all my (?:stuff|tasks))(?: off| back)? (?:to|until|till|for) (${WHEN})$`).exec(s)
    ?? re(`^(?:everything|it all|all of it|all of this|the rest|the rest of (?:it|this)|today's stuff) (?:can|will have to|has to|is gonna have to|needs to) (?:wait|go|move)(?: until| till| to)? (${WHEN})$`).exec(s);
  if (m) { const d = dayOf(m[1]); if (d && d > today) return { k: "pushall", day: d }; }
  if (/^(?:i (?:can'?t|cannot|won'?t(?: be able to)?|don'?t have time to|am not going to(?: be able to)?|'m not going to(?: be able to)?|'m not gonna(?: be able to)?) (?:do|get to|finish|get through) (?:any of (?:this|it|that)|anything else|any more|all of (?:this|it)|the rest(?: of (?:this|it))?)(?: today| tonight)?|i'?m not (?:going to|gonna) get to (?:any of (?:this|it)|the rest)(?: today)?)$/.test(s)) return { k: "pushall", day: addDays(today, 1) };

  /* Another day for something on his list. If it isn't on it, `raw` is what he'd have typed. */
  const NOTIT = /^(?:it|that|this|something|anything|everything|rest(?: of .*)?|stuff|all of .*|(?:whole )?day|(?:dinner|lunch|breakfast|brunch|supper|coffee|java|drinks|church|date|game|movie|party|meeting)\b.*)$/;
  const other = (what: string, when: string, raw: string): Everyday | null => { const d = dayOf(when), w = the(what); return d && d >= today && w && w.split(" ").length <= 7 && !timeIn(what, null) && !NOTIT.test(w) ? { k: "moveday", what: w, day: d, raw: raw.replace(/\s+/g, " ").trim() } : null; };
  m = re(`^(?:the |my |our )?(.+?) (?:can|will have to|could|has to|have to|is gonna have to|is going to have to|needs to) (?:wait|go|hold off|hold)(?: until| till| for| to)? (${WHEN})$`).exec(s);
  if (m) { const r = other(m[1], m[2], `${isVerb(m[1].split(" ")[0]) ? "" : "do the "}${the(m[1])} ${m[2]}`); if (r) return r; }
  m = re(`^(?:let'?s|i'?ll|i will|i'?m going to|i'?m gonna|we'?ll|i can|i could|i(?:'d| would) rather)( (?:just )?(?:do|get to|work on|tackle|finish|knock out|take care of|handle|save) (?:the |my |our )?(.+?) (?:for |on )?(${WHEN}))(?:,? instead)?$`).exec(s);
  if (m) { const r = other(m[2], m[3], m[1].replace(/^ just /, " ")); if (r) return r; }
  m = re(`^((?:do|save|put|schedule) (?:the |my |our )(.+?) (for |on |to )?(${WHEN}))(?:,? instead)?$`).exec(s);
  if (m) { const r = other(m[2], m[4], /^put /.test(m[1]) && m[3] ? `do the ${m[2]} ${m[4]}` : m[1]); if (r) return r; }
  m = re(`^(?:i |we )?(?:need|want|have)(?: to)? ((?:do|move|get to|finish) (?:the |my |our )?(.+?) (?:for |on |to )?(${WHEN})),? (?:not|instead of) (?:today|tonight|tomorrow|${WDAY})$`).exec(s);
  if (m) { const r = other(m[2], m[3], m[1]); if (r) return r; }
  m = /^(?:i (?:really )?(?:don'?t|do not) (?:feel like|want to|have time (?:for|to)|think i'?ll (?:get to|have time for)|have it in me to)|i (?:can'?t|won'?t|cannot)(?: be able to)? (?:get to|do|finish|make time for)|i'?m not (?:going to|gonna)(?: be able to| have time to)? (?:get to|do|finish|have time for)|no time (?:for|to do)|i (?:ran|am running|'m running) out of time (?:for|to do)|too (?:tired|busy) (?:for|to do)) (?:do(?:ing)? )?(?:the |my |our )?(.+?)(?: (?:today|tonight|right now|now|this week))?$/.exec(s);
  if (m && m[1].split(" ").length <= 6 && !/^(?:it|that|this|anything|much|everything|any of|all of)\b/.test(m[1])) return { k: "notdone", what: the(m[1]), raw: said };

  /* What matters most today */
  m = /^(?:make |i want |put |set |mark )?(?:the |my |our )?(.+?) (?:a |as a |as the |as my |my |the |is my |is the |is a |are my |are the |are a |as )(?:top |number one |main |#1 |highest |high |first |big |biggest )?priority(?: (?:for )?today)?$/.exec(s) ?? /^(?:the |my |our )?(.+?) (?:is|are) (?:the |my )?(?:most important|number one|#1|main|biggest)(?: thing)?(?: (?:for |to do )?today)?$/.exec(s) ?? /^(?:if i (?:only )?(?:do|get) (?:only )?one thing(?: done)? today,? (?:it'?s|make it|let it be|it should be)|the most important thing(?: today)? is|i (?:really |just )?(?:need|have|want) to focus on|today is all about) (?:the |my |our )?(.+?)(?: today)?$/.exec(s);
  if (m && m[1].split(" ").length <= 7 && !/^(?:it|that|this|what)$/.test(m[1])) return { k: "one", text: cap(m[1]) };
  return null;
}

/** "I work 10 to 6 Saturday", "my shift got moved to 9 to 5 Thursday", "I have to work until 8 tomorrow", "I start at 6 tomorrow". */
function shiftSaid(said: string, c: EdCtx): Everyday | null {
  const t = said.replace(/[.!]+$/, "").trim();
  if (!/^(?:(?:so|oh|okay|well)[, ]+)*(?:(?:on )?(?:today|tomorrow|tonight|this|next|sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b[\w ]{0,14}?[, ]+)?(?:i|i'm|i am|i'll|my shift|my (?:work )?hours|work)\b/i.test(t) || !/\b(?:work|working|shift|hours|start|get off|off at|scheduled|in at|go in|done at|at work)\b/i.test(t)) return null;
  // "Thursday I work till 5" → "I work till 5 Thursday": the day said first reads the same.
  const lead = /^((?:(?:so|oh|okay|well)[, ]+)*)((?:on )?(?:this |next )?(?:tomorrow|today|(?:sun|mon|tues|wednes|thurs|fri|satur)day))[, ]+((?:i|i'm|i am|i'll|my)\b.+)$/i.exec(t); if (lead && !dayIn(lead[3], c.today)) return shiftSaid(`${lead[3]} ${lead[2]}`, c);
  const d = dayIn(t, c.today), x = d ? cutAt(t, d.a, d.b) : t, h = timeIn(x, d); if (!h) return null; // "Thursday I work till 5"
  const bare = cutAt(x, h.a, h.b).toLowerCase().replace(/'/g, "").replace(/[.,]/g, " ");
  // Only the shift, nothing else in the sentence ("I work with Seth at 9" is a plan).
  if (bare.replace(/\b(?:so|oh|okay|well|i|i'm|im|am|i'll|will|be|have|has|to|need|gotta|got|get|my|the|work|working|works|shift|hours|hour|is|are|was|were|from|at|on|until|till|til|by|late|early|start|starting|starts|off|in|go|going|done|scheduled|moved|changed|now|new|only|just|there|for|and|actually|supposed|this|next|day|a|an)\b/g, "").replace(/[^a-z0-9]/g, "")) return null;
  const until = /\b(?:until|till|til|get off|off at|done at|done by|ends?)\b/i.test(x.slice(0, h.b)), day = d?.day ?? c.today;
  if (h.end) return { k: "shift", day, start: h.start, end: h.end };
  if (until) return { k: "shift", day, start: null, end: h.start };
  return /\b(?:start|starting|go in|going in|in at|at work|have (?:to )?work|work at|working at|scheduled)\b/i.test(x) ? { k: "shift", day, start: h.start, end: null } : null;
}

/** A word back, not a wait for Claude. */
function chat(s: string): Everyday | null {
  if (/^(?:the baby|micah|the kids|abby|abigail|my (?:wife|son|mom|dad))(?:'s| is| has| has got| just)? (?:a |got a |still |really |running a |got |been )*(?:fever|cold|cough|flu|rash|sick|throwing up|not feeling (?:well|good)|ear infection|stomach bug|teething)(?: again| today| tonight| now)?$/.test(s)) return { k: "chat", what: "sick" };
  if (/^(?:i(?:'ve| have|'m| am)?|my [a-z]+(?: [a-z]+)?) (?:a |got a |got |have a |is |are |really |still |so |not )*(?:headache|migraine|cold|fever|flu|sore throat|hurts?|hurting|sore|aches?|aching|killing me|killing me today|feeling (?:good|well|great)|exhausted|tired|wiped out|worn out|beat)(?: again| today| tonight| right now)?$/.test(s) && !/^i'?m sick/.test(s)) return { k: "chat", what: "ache" };
  if (/^(?:how are you|how'?s it going|how you doing|how are things|what'?s up|sup|how'?s your day)(?: (?:today|perch|doing|buddy|man))*$/.test(s)) return { k: "chat", what: "how" };
  if (/^(?:(?:you'?re|you are|that'?s|that was|this is) )?(?:so |really |pretty |very )?(?:awesome|amazing|great|the best|helpful|good job|nice job|good work|good bird|brilliant|smart|incredible|perfect|good stuff|nice work|well done)(?:[, ]+(?:perch|buddy|man|today))?$/.test(s)) return { k: "chat", what: "praise" };
  if (/\b(?:verse|bible verse|scripture) (?:of|for) (?:the day|today)\b|^(?:daily|today'?s) (?:verse|devotional)$/.test(s)) return { k: "chat", what: "verse" };
  if (/^what(?:'s| is) my name$|^who am i$/.test(s)) return { k: "chat", what: "me" };
  if (/^(?:i )?love (?:you|this(?: app)?|it)(?:[, ]+perch)?$/.test(s)) return { k: "chat", what: "love" };
  if (/^(?:who|what) are you$|^what(?:'s| is) your name$|^are you (?:a robot|real|ai|an ai|claude)$/.test(s)) return { k: "chat", what: "who" };
  if (/^(?:are you there|you there|hello\?*|can you hear me|is this (?:on|working)|testing|test|testing testing|testing 1 2 3|testing one two three)$/.test(s)) return { k: "chat", what: "there" };
  if (/^(?:(?:can|could|may) i ask (?:you )?(?:something|a question)|(?:i(?:'ve| have)?|i) ?(?:have|got|had) (?:a |an |another |some |one )?(?:quick |little )?(?:question|questions|thought|idea|ideas|thoughts)(?: (?:for you|about .{2,30}|for .{2,30}))?)$/.test(s)) return { k: "chat", what: "listening" };
  if (/^(?:(?:actually |wait |no )*i changed my mind|on second thought|actually no|wait no|no wait)$/.test(s)) return { k: "chat", what: "mind" };
  if (/^(?:that'?s (?:not right|wrong|not what i (?:said|meant|asked))|wrong|no that'?s wrong|you got (?:that|it) wrong|not what i (?:said|meant)|you(?:'re| are) wrong|bad bird)$/.test(s)) return { k: "chat", what: "bad" };
  return null;
}
