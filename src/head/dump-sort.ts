import { fixDates, rememberOf, SECRET } from "../lib/remember";
import { againOf, normTitle, samePlan, twinTask } from "./same";
import * as C from "./core/clearhead.js";
import { parseQuick } from "./ranges";
import { APPT, apptHead, planOf } from "../lib/plan-words";
import { BOOKS, hearAll } from "../lib/hear";
import { VERBS, isVerb, unGerund } from "../lib/verbs";
import { settleClock } from "../lib/task-words";
import { cutAt, datedNote, dayIn, inOrder, minsSaid, timeIn } from "../lib/when";
import { minutes, nowHHMM } from "../lib/time";
import { fixDictation } from "../lib/dictation";
import { PLACES as TOWNS, person, toDo } from "./statements";
import { holidayOn } from "../lib/holidays";
import type { Area, HeadData, HeadSettings, Project, RepeatRule } from "./types";
import { prayerOf } from "../lib/pray-words";
import type { Intent } from "../lib/talk-words";
import type { Doer, Doing, Have } from "../lib/dump-do";

/* Brain dump sorter. One messy block of text in (typed or dictated, run-on is fine). Out comes a plan:
   each thing as a short task title (the extra words kept in its notes), a day and time if one was said,
   the project or area it belongs to, and new projects when a rant is about a job that isn't on the list yet.
   Runs on the phone, offline, in a few milliseconds. Built on Clearhead's quick-add parser and word lists.

   How a rant is read:
   1. Split: paragraphs → sentences → clauses ("and then", "also", "and <verb>…") → comma lists (glued back
      together when they're one list: "milk, eggs and diapers").
   2. Topics: "Backyard: …", "For the Jon Wolfe project, …", "I want to build a deck for the Smiths." set what
      the next things are about. "Tomorrow: …" / "Sunday I need to …" set the day.
   3. Each clause: feelings → Thoughts; "maybe someday" → Someday; groceries → Shopping; the rest → a task.
   4. Titles: leads ("I'm going to need to") and fillers go; reasons ("because…") and conditions ("once…")
      move to notes; "it" becomes the thing named just before; long ones are cut at a natural break. */

export type DumpDest = "today" | "date" | "later" | "someday" | "shop" | "thought" | "event" | "fact" | "pray" | "do"; // event: his Google Calendar (Dec 11); fact: Perch remembers it (Dec 26); pray: his prayer list; do: Perch does it (Dec 29)
export interface DumpItem {
  id: string; title: string; dest: DumpDest; keep: boolean;
  when: string | null; due: string | null; time: string | null; tod: string | null; est: number | null; contexts: string[];
  areaId: string | null; projectId: string | null;
  /** The words that didn't fit in the title: why, on what condition, or the whole sentence when it was cut. */
  notes: string | null;
  /** A step of a project this dump is offering to make (DumpProject.key). */
  newProject: string | null;
  /** "every Monday" */
  repeat?: RepeatRule | null;
  /** Already on the list (that task's id): left unchecked so it isn't added twice. `adds`: he said something new about it (a day,
      a time, why), so Put away changes the one he has. */
  dupOf?: string | null; adds?: boolean;
  /** Where he has it already, in a few words: "On your calendar", "On your list for Friday". */
  have?: string;
  /** The words it came from, when it's kept as a fact (so the AI isn't asked about it too). */
  src?: string;
  /** The words he said that this row came from, and which piece of the dump they were (Dec 29). */
  said?: string; from?: number;
  /** A plan for his calendar (Dec 29): where, who it's with, when it ends, and whether morning or night was a guess. */
  place?: string | null; who?: string | null; end?: string | null; guess?: boolean;
  /** Something Perch does on Put away ("skip the gym today"), and what that is, in a few words (lib/dump-do.ts). */
  act?: Intent; hint?: string;
}
export interface DumpProject { key: string; name: string; areaId: string | null; outcome: string | null; deadline: string | null; on: boolean; client?: string | null; }
export interface DumpPlan { items: DumpItem[]; projects: DumpProject[]; }

/* ---------- words ---------- */
/** A plain sentence that's only good for looking up later: a code, a size, an extension, where a thing is. */
const LOOKUP = /\b(?:codes?|combo|combination|extension|wifi|size|sizes|model|serial|breaker|shut ?-?off|filters?)\b[^.]*\b(?:is|are|takes|=)\b/i;

/* iPhone typing and dictation use curly quotes (I’m, Gayle’s). Straighten them first so every rule sees the same text. */
const straight = (s: string) => s.replace(/[\u2018\u2019\u02BC]/g, "'").replace(/[\u201C\u201D]/g, '"');
const ABBR = /\b(pp|p|ch|st|dr|mr|mrs|ms|vs|etc|no|approx|appt|ave|rd|jr|sr)\./gi;
const DOT = "․"; // one-dot leader stands in for an abbreviation's period while splitting
const COMMA = "‚"; // the comma inside "every Monday, Wednesday and Friday": one when, not three things
const COLON = "∶"; // stands in for a verse's colon ("1 Corinthians 10:13") so it is never read as a header
const words = (s: string) => s.split(/\s+/).filter(Boolean).length;
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const VERB_RE = [...VERBS].sort((a, b) => b.length - a.length).map(esc).join("|");
const VERB_START = new RegExp(String.raw`^(?:${VERB_RE})\b`, "i");

/* Connectors that always start a new thing. "and <verb>" is decided case by case (see splitAndVerb). */
const CONNECT = /\s+(?:and then|then i(?=\s)|and also|also|plus|after that|oh and|oh,? and|another thing is|another thing|and (?=remember to|don't forget(?: to| the| about| my)\b))\s*/i;
const LINK_WORD = /^(?:and then|then i|then|after that|next|finally|once that's done)$/i;
const LINKED_START = /^(?:and\s+)?(?:then|after that|next(?!\s+(?:week|month|year|time|sun|mon|tue|wed|thu|fri|sat))|finally|once that's done)\b[,]?\s*/i; // "next Friday" says when (Dec 29)
const NEUTRAL = new Set(["then", "also", "and", "so", "first", "second", "next", "after that", "finally", "plus", "probably", "maybe", "then we will", "then we'll", "and then", "after that", "at some point", "wake up and", "get up and", "first thing in the morning", "first thing", "in the morning", "next we will"]);

const IDEA = /^(?:(?:maybe\s+)?(?:someday|some day|one day|eventually)(?:\s+maybe)?(?:[\s,]+(?:i|we)(?:'d| would)?\s+(?:really\s+)?(?:like|love|want|wanna)(?:\s+to)?)?\s*|idea[:,-]?\s*|what if\s*|it'?d be (?:nice|cool|fun) to\s*|would be (?:nice|cool|fun) to\s*|i'?d (?:like|love) to\s*|i wish i could\s*|i want to (?=(?:try|learn)\b)|look into\s*)/i;
const DREAM = /^(?:build|plant|make(?! sure)|learn|write|start|paint|visit|travel|go|see|try|play|run|climb|hike|record|teach|add|put in|open|own|raise|grow|design|preach|buy (?:a|an|some) (?:boat|land|house|cabin|truck|camper))\b/i;
const THOUGHT = /^(?:i'?m (?:so |really |kind of |pretty )?(?:worried|stressed|tired|nervous|anxious|excited|grateful|thankful|thinking|not sure|overwhelmed|behind|scared|frustrated|exhausted|burned out|sad|happy|angry|upset|lonely|discouraged|encouraged|proud|blessed|bummed|done with)|i feel|i don'?t know (?:where|how|what|if)|i felt|i think(?! (?:i|we) (?:need|have|should))|i wonder|i keep thinking|feeling|it'?s been|today was|honestly|i love|i hate|i slept|i didn'?t sleep|i haven'?t (?:eaten|slept)|i'?m not feeling|i don'?t feel|i'?m (?:so |really |kind of )?(?:sore|hungry|beat|wiped))\b/i;
const HEALTH = /^(?:(?:my|his|her|the baby'?s?|abby'?s?|micah'?s?)\s+(?:back|head|knees?|neck|shoulder|foot|feet|hand|stomach|throat|tooth|teeth|ears?)\s+(?:is |are |really |still |has been |been )*(?:hurts?|hurting|sore|killing me|aching?|aches?)|(?:i|we|he|she|they|abby|abigail|micah|the baby|the kids|my \w+)(?:'ve| have| has|'s| got)*\s+(?:got\s+)?(?:a |an |the )?(?:bad |really bad |little |slight )?(?:fever|cold|cough|flu|rash|headache|migraine|stomach ?ache|tummy ?ache|sore throat|ear infection|runny nose|stuffy nose|stomach bug)|(?:abby|abigail|micah|the baby|the kids|my (?:mom|dad|wife|brother|sister))(?:'s| is| are)\s+(?:really |pretty |still |so )?(?:sick|teething|fussy|not feeling (?:well|good|great)|under the weather))\b/i;
/* The weather, when it's what might happen: "it might snow Friday", "it's supposed to rain". */
const SKY = /^(?:it|we)(?:'s|\s+is|\s+might|\s+may|\s+could|\s+will|'ll|\s+should|'re)?\s+(?:supposed\s+to\s+|going\s+to\s+|gonna\s+|probably\s+)*(?:be\s+|get\s+)?(?:(?:really|super|pretty|some|a lot of)\s+)*(?:snow|snowing|rain|raining|freez(?:e|ing)|storm(?:ing|y)?|ic[ey]|cold|hot|windy|pour(?:ing)?|sleet)\b/i;
/* "If it snows tonight", said before what he'll do then. */
const IF_ONLY = /^(?:if|unless|in case|when|once|as soon as|by the time)\s+\S+(?:\s+\S+){1,8}$/i;
const CALLED = /^((?:(?:the|my)\s+)?[\w'.]+(?:\s+[\w']+){0,2}?)\s+(?:just\s+|finally\s+|also\s+)?(?:called|texted|emailed|messaged|left\s+(?:me\s+)?a\s+(?:message|voicemail)|reached\s+out)(?:\s+me|\s+us)?(?:\s+(?:about|asking\s+about|regarding|asking\s+for|looking\s+for)\s+(.+?))?(?:\s+(?:today|yesterday|this\s+morning|last\s+night|earlier|again))?$/i;
const GOT_CALL = /^(?:(?:i|we)\s+)?(?:just\s+)?(?:got|had|have|received|missed)\s+(?:a|an|another)\s+(?:call|text|email|message|voicemail)\s+from\s+((?:(?:the|my)\s+)?[\w'.]+(?:\s+[\w']+){0,2}?)(?:\s+(?:about|asking\s+about|regarding|asking\s+for)\s+(.+?))?(?:\s+(?:today|yesterday|this\s+morning|last\s+night|earlier))?$/i;
const FULL_UP = /^(?:(?:i|we)(?:'ve| have)?(?: got)?|there'?s)\s+(?:so much|way too much|too much|a (?:lot|ton|bunch))\s+(?:going on|on my (?:plate|mind)|to (?:do|think about|get done))\b/i;
const MUST = /\b(need to|have to|gotta|got to|should|must|don'?t forget|remember to)\b/i;
const SHOP_LEAD = /^(?:buy|get|grab|pick up|order|need|we need|i need|(?:(?:we'?re|we are|i'?m|i am)\s+)?(?:almost |all |running |nearly )?(?:out of|low on)|restock|more)\s+(?!to\b)(?:some\s+|more\s+|a few\s+|a couple\s+|a\s+|an\s+|the\s+)?(.+)$/i;
/* Grocery words from Clearhead's aisles, minus the little words that hide inside phrases ("half and half"). */
const SHOP_SKIP = new Set(["and", "half", "can", "hot", "light", "ice", "english", "sour", "dish", "bag", "bar", "roll", "pad", "paper", "plastic", "wrap", "ground", "deck", "bit", "blade", "drill", "water", "dog", "pie", "sauce", "fruit", "baking", "oil", "salt", "prescription", "medicine"]);
const END = "(?:s|es|ies|y)?\\b"; // whole words, plurals too ("strawberr" → strawberries; "baby" ≠ babysitter)
const SHOP_WORDS = new RegExp("\\b(?:" + C.GROCERY_CATS.flatMap((c) => c.words.split(/\s+/).filter((w) => w && !SHOP_SKIP.has(w))).map(esc).join("|") + ")" + END, "i");
/* Two-word groceries that must stay together when a list has no commas ("milk eggs bread"). */
const PAIRS = /\b(ground beef|ground turkey|peanut butter|paper towels?|toilet paper|ice cream|sour cream|cream cheese|hot dogs?|half and half|english muffins?|trash bags?|dish soap|light bulbs?|bell peppers?|green beans|chicken (?:thighs|breasts?|wings)|baby wipes|almond milk|orange juice|coffee filters?|furnace filters?|olive oil|brown sugar|baking soda|lunch meat|string cheese)\b/gi;
const PAIR1 = new RegExp(PAIRS.source, "i");
const SHOP_WORD = (w: string) => SHOP_WORDS.test(w) || C.MATERIAL_WORDS.test(w);
/* A shopping item is a short noun phrase ("a price on lumber" is a task, not lumber). */
const isShop = (s: string) => !/\b[a-z]+'s\b/i.test(s) && !/^[a-z]+\s+(?:the|my|our|an?)\s|\b(?:down|early|home|ready|dressed|done|fixed|started|going|asleep|to bed)\b/i.test(s) && s.split(/\s+/).length <= 5 && !/\b(?:on|for|from|about|with|to|at|in|back|of)\b/i.test(s.replace(/^(?:out of|low on|running low on)\s+/i, "")) && (SHOP_WORDS.test(s) || C.MATERIAL_WORDS.test(s) || PAIR1.test(s));
/* Food and house things (not the Hardware aisle): these go on the grocery list even when a project is being talked about. */
const FOOD_WORDS = new RegExp("\\b(?:" + C.GROCERY_CATS.filter((c) => c.id !== "hardware").flatMap((c) => c.words.split(/\s+/).filter((w) => w && !SHOP_SKIP.has(w))).map(esc).join("|") + ")" + END, "i");
const isFood = (s: string) => FOOD_WORDS.test(s) || PAIR1.test(s);
const MORE_FOOD = /^(?:salsa|tortillas?|hummus|guacamole|chips|crackers|pretzels|granola|oatmeal|bagels?|muffins?|donuts?|syrup|jam|jelly|honey|mustard|ketchup|mayo|ranch|pickles|olives|beans|lentils|tofu|tuna|salmon|shrimp|brisket|ribs|steaks?|roast|ham|turkey|lettuce|spinach|kale|broccoli|carrots|celery|cucumbers?|avocados?|lemons?|limes?|oranges|grapes|berries|blueberries|strawberries|peaches|pears|pineapple|yogurts?|butter|rice|pasta|noodles|cereal|creamer|juice|soda|bacon|sausage|breasts|thighs|wings)$/i;
/** "chicken breasts tortillas cheese salsa", said under "grocery list": each food its own. */
function eachFood(x: string): string[] {
  const kept: string[] = [], ws = x.replace(PAIRS, (m) => { kept.push(m); return `\u0000${kept.length - 1}\u0000`; }).split(/\s+/).filter(Boolean), out: string[] = []; let bit: string[] = [];
  const food = (w: string) => /\u0000/.test(w) || SHOP_WORD(w) || MORE_FOOD.test(w);
  for (const w of ws) { bit.push(w); if (food(w)) { out.push(bit.join(" ")); bit = []; } }
  if (bit.length) { if (out.length && bit.length <= 2 && !/^(?:a|an|the|some|of)$/i.test(bit[0])) out[out.length - 1] += ` ${bit.join(" ")}`; else out.push(bit.join(" ")); }
  return out.map((y) => y.replace(/\u0000(\d+)\u0000/g, (_m, i: string) => kept[Number(i)]));
}
function splitItem(x: string): string[] {
  const kept: string[] = [];
  const marked = x.replace(PAIRS, (m) => { kept.push(m); return `\u0000${kept.length - 1}\u0000`; });
  const ws = marked.split(/\s+/).filter(Boolean);
  const back = (w: string) => w.replace(/\u0000(\d+)\u0000/g, (_m, i: string) => kept[Number(i)]);
  if (ws.length >= 2 && ws.length <= 5 && ws.every((w) => /\u0000/.test(w) || SHOP_WORD(w))) return ws.map(back);
  return [back(marked)];
}
const splitList = (s: string) => s.split(/\s*(?:,|\band\b|&|\+)\s*/i)
  .map((x) => x.replace(/^(?:some|a few|a couple|a bunch|a bag|more)\s+of\s+(?:those|these|the|my)\s+/i, "").replace(/^(?:some|more|a few|a couple|a|an|the)\s+/i, "").replace(/[.\s]+$/, "").trim())
  .filter((x) => x.length > 1).flatMap(splitItem);
const OUT_OF = /^(?:(?:we'?re|we are|i'?m|i am)\s+)?(?:almost |all |running |nearly )?(?:out of|low on)\s/i;
const NOT_BOUGHT = /\b(?:time|town|office|money|energy|breath|shape|options|control|order|patience|ideas|room|space|vacation|luck|sleep|the way|it|here|state|country|funds|volunteers|people|help)\b/i;
/* "Pick up diapers on the way home", "we're out of trash bags at church": how and where, not what. */
const ON_THE_WAY = /\s+(?:on (?:the|my|our) way (?:home|back|there|in|to (?:work|church))|(?:at|from) the (?:grocery )?store|while (?:i'm|we're) (?:there|out|at it))$/i;
const SHOP_FOR = /\s+(?:at|for)\s+(church|work|the church|the office|school|the shop|the house)$/i;
const isShopList = (s: string) => SHOP_LEAD.test(s) || (words(s) <= 4 && !VERB_START.test(s) && isShop(s.replace(/^.*,\s*/, "")));

/* ---------- 1. split ---------- */

interface Piece { text: string; linked: boolean; para: number; sent: number; first: boolean; header?: string; /** "oh and…", "also…", "plus…": something new, not more about the last thing (Dec 29). */ fresh?: boolean; /** "so I need to…": because of the thing just said. */ so?: boolean; /** "after that…", "…after": right behind it. */ after?: boolean; /** Joined by a plain "and". */ joined?: boolean; }
const FRESH = /^(?:and\s+)?(?:also|plus|oh,? and|another thing(?: is)?)$/i;
/** How he starts another thing: "Oh and…", "Also…", "Plus…". */
const CHATTER = /^(?:(?:oh|ooh|ah|and|also|plus|so|but|well|yeah|okay|ok|alright|um+|uh+)[\s,]+)+(?=\S)/i;

/** "I'm gonna", "we will need to", "remind me to": how a thing starts, never a thing on its own. */
const LEAD_ONLY = /^\s*(?:(?:(?:it'?s been a\s+)?(?:long|rough|good|great|busy|crazy|full|hard)\s+(?:day|week|night|morning)(?:\s+(?:but\s+good|though|today))?|(?:just\s+)?thinking out loud(?:\s+here)?|let'?s see|(?:one\s+)?last thing)|(?:and|so|then|also|oh and|plus)\s+)?(?:(?:i'?m|i am|we'?re|we are)\s+(?:gonna|going to)(?:\s+(?:need|have)\s+to)?|(?:i|we)(?:'ll|\s+will|\s+need|\s+have|\s+gotta|\s+got|\s+should|\s+also have)(?:\s+(?:to|need to|have to))?|remind me(?:\s+to)?|don'?t (?:let me )?forget(?:\s+(?:to|that))?|make sure(?:\s+to)?|(?:can|could|would|will) you(?:\s+please)?|i'?ve|we'?ve|i was thinking(?:\s+that)?|i'?m thinking(?:\s+that)?|i also have to|i need|we need|(?:maybe\s+)?(?:someday|some day|one day|eventually)(?:\s+maybe)?)\s*$/i;

/** Break a dump into separate things. */
export function pieces(text: string): string[] {
  return split(text).filter((p) => !p.header).map((p) => p.text);
}

/** "print the lessons and set up the table" → two things; "rake and level it", "out of milk and water" stay one. */
/** "call Chris about the leak and I've got a haircut Saturday at 9", "…and dentist tomorrow at 8:15": what follows is a plan
    of its own (Dec 29). Never "coffee with TJ and Chris Friday at 9": Chris is a person, not a plan. */
const WHEN_THEN_WHO = /^(?:(?:mon|tues|wednes|thurs|fri|satur|sun)day|tomorrow|tonight|today|[A-Z][a-z]+ \d{1,2}(?:st|nd|rd|th)?|\d{1,2}(?::\d\d)?(?: [AP]M)?|the \d{1,2}(?:st|nd|rd|th)|at|on|in|by|around|this|next|noon|midnight|morning|afternoon|evening|night|\s|,)*(?:i|i'm|i've|i'll|we|we're|we've|there'?s|there is|my|abby|the baby)\b/i;
function splitAndPlan(clause: string): string[] {
  // "put the Harper gate at 9 and the Lee deck at 1": each has its own time.
  const two = clause.match(/^(.+?\s+at\s+\d{1,2}(?::\d\d)?(?:\s?[AP]M)?)\s+and\s+((?:the|my|our)\s+[\w' ]{2,30}?\s+at\s+\d{1,2}(?::\d\d)?(?:\s?[AP]M)?)$/i);
  const at2 = clause.match(/^(.{2,24}?)\s+needs?\s+((?:the|a|my|our)\s+.{3,40}?)\s+(by|at|before)\s+(\d\S*)\s+and\s+(.{2,24}?)\s+(?:by|at|before)\s+(\d\S*)$/i); // "Post Falls needs the walks salted by 7 and CDA by 8"
  if (at2 && TOWNS.test(at2[1]) && TOWNS.test(at2[5])) return [`${at2[1]} needs ${at2[2]} ${at2[3]} ${at2[4]}`, `${at2[5]} needs ${at2[2]} ${at2[3]} ${at2[6]}`];
  if (two && !/\b(?:meet|between|from)\b/i.test(two[1])) return [...splitAndPlan(two[1]), two[2]];
  // First where what follows says so itself ("and on Monday at 7 I have a haircut"), then where it only reads like a plan ("and dentist Friday at 9").
  for (const sure of [true, false]) {
    const re = /\s+(?:and|plus|also)\s+/gi; let m: RegExpExecArray | null;
    while ((m = re.exec(clause))) {
      const left = clause.slice(0, m.index).trim(), right = clause.slice(m.index + m[0].length).trim();
      if (words(left) < 2 || words(right) < 2 || !/\d|noon|midnight/i.test(right) || (sure && !WHEN_THEN_WHO.test(right))) continue;
      const pl = planOf(right, C.today(), { nowMin: 0 });
      if (!pl?.start || (!sure && !apptHead(pl.title))) continue;
      return [...splitAndPlan(left), ...splitAndPlan(right)];
    }
  }
  return [clause];
}
/** Whole as it stands, though it starts with no verb: "we need a babysitter", "I finished the filters", "no study on Fridays". */
const WHOLE = /^(?:(?:and|so|then|also|but)\s+)*(?:(?:i|we)\s+(?:(?:just|already|finally|also|still|really)\s+)*(?:need|want)\s+(?:a|an|the|some|another|new)\s+\w+|(?:i|we)(?:'m|'re|'ve|\s+am|\s+are|\s+have)?\s+(?:(?:just|already|finally|also|not|all)\s+)*(?:off|sick|covering|working|finished|done|took|got|paid|sent|went|did|made|bought|called|[a-z]{2,}ed)\b.{2,}|no\s+[a-z]+\s+(?:on|today|tonight|tomorrow|this)\b.{2,}|(?:he|she|they|it)(?:'s|'re|\s+expires|\s+ends|\s+closes|\s+costs|\s+is|\s+are|\s+was|\s+has|\s+needs|\s+wants)\b.{4,}|we\s+decided\s+to\b.{6,}|(?:can|could|would|will)\s+you\s+.{6,}|(?:i'?m|we'?re|i am|we are)\s+(?:not\s+)?(?!going\b|gonna\b|thinking\b|trying\b|planning\b|hoping\b|supposed\b)[a-z]+ing\b.{3,})/i;
/** "Chris owes me a quote by Friday": somebody, and what they did. */
const THEY_DID = /^(?:(?:and|so|then|also|but)\s+)*(?:(?:the|my|our)\s+)?(?:[A-Z][\w']*(?:\s+[A-Z][\w']*)?\s+(?:owes|paid|called|texted|emailed|needs|wants|is|has|said|got|can|will|moved|sent|asked)|(?:[A-Z][\w]*|baby|mom|dad|wife)'s\s+(?:[\w']+\s+){1,3}?(?:is|are|was|needs|has|got|starts|ends))\b.{3,}/;
/** "The trash needs taken out", "the lobby needs to be mopped": said whole. */
const IS_NEEDED = /^(?:(?:and|so|then|also|but)\s+)*(?:the|my|our|his|her|that|those|these)\s+.{2,40}?\s+needs?\s+(?:to\s+(?:be|get)\s+)?[a-z]+(?:ed|en|ne|t|g)(?:\s+(?:out|up|down|off|away))?$/i;
function splitAndVerb(clause: string): string[] {
  const out: string[] = [];
  let rest = clause;
  for (;;) {
    const re = new RegExp(String.raw`\s+and\s+(?:(?:maybe|probably|also|then|just|i guess)\s+)*(?=(?:${VERB_RE})\b|have\s+(?:the|my|our|it|them|everything|an?)\b|be\s+(?:back|home|there|at|in)\b|work\s+(?:out|on)\b|leave\s+(?:by|at|for|before|early)\b)`, "ig");
    let m: RegExpExecArray | null, cut = -1, len = 0;
    const em = rest.match(EST); // "…give around an hour of loading and dump trip" is one estimate, not two things
    while ((m = re.exec(rest))) {
      if (em && m.index >= em.index! && m.index < em.index! + em[0].length) continue;
      // "text Aaron and see if he can help" is one message, not two things.
      if (/^(?:see|ask|check|find out)\s+(?:if|whether|when|what|about|who|how|where|which|why)\b|^let (?:him|her|them) know\b/i.test(rest.slice(m.index + m[0].length)) && /^(?:call|text|email|message|contact|ping|talk to|ask|tell|see|meet|find|reach out|check with)\b/i.test(stripLeads(rest.replace(LEAD_DAY, "")).text)) continue;
      if (/^(?:ask|tell)\s+(?:him|her|them)\b/i.test(rest.slice(m.index + m[0].length)) && /^(?:i (?:need|have) to |i gotta |we need to )?(?:call|text|email|message|see|meet|visit|contact|ping|talk to|find)\b/i.test(stripLeads(rest).text)) continue;
      // Only the part after the last comma counts as the left side ("…morning, then cut and install them").
      const left = rest.slice(0, m.index).split(",").pop()!.trim().replace(LINKED_START, "").replace(CHATTER, ""), right = rest.slice(m.index + m[0].length).trim();
      // The left side must already be a whole thing (a verb and what it acts on); the right side a verb and its thing.
      // Look past "Sunday I need to…" to find the verb.
      const lw = stripLeads(left.replace(LEAD_DAY, "").replace(ASKED, "").replace(/^(?:i|we)(?:'ve|\s+have)\s+got\s+to\s+/i, "").replace(MEANS, "")).text.split(/\s+/);
      // "go around and make sure…", "go through and check…": the going is how, not a thing of its own.
      if (lw.length <= 2 && /^(?:go|come|run|walk|head|swing|stop)$/i.test(lw[0] ?? "") && (lw.length === 1 || /^(?:around|through|over|back|in|out|ahead|on|by|up|down)$/i.test(lw[1]))) continue;
      if ((WHOLE.test(left) || THEY_DID.test(left) || IS_NEEDED.test(left)) && words(right) >= 2 && (OBJ_START.has(right.split(/\s+/)[1]?.toLowerCase()) || /^\S+\s+(?:(?:someone|somebody|everyone|everybody|every|on|at|to|with|for|around|through|by)\b|[A-Z])/.test(right))) { cut = m.index; len = m[0].length; break; }
      if (lw.length >= 2 && (isVerb(lw[0]) || /^(?:work on|be (?:at|back|home|there))\b/i.test(lw.join(" "))) && words(right) >= 2) { cut = m.index; len = m[0].length; break; }
      // "someday build a garden box and return the rental tools": the tools aren't someday; "…and plant a garden" is.
      const dream = left.match(IDEA);
      if (dream && words(right) >= 2 && words(left.slice(dream[0].length)) >= 2) {
        cut = m.index; len = m[0].length;
        if (DREAM.test(right)) rest = `${rest.slice(0, cut + len)}someday ${rest.slice(cut + len)}`;
        break;
      }
      // "remember the gym code is 4471 and call Dave": a fact, then a thing to do (Dec 26).
      if (words(right) >= 2 && rememberOf(left)?.strong) { cut = m.index; len = m[0].length; break; }
      // "haircut Thursday at 4 and clean the garage": a plan, then a thing to do (Dec 11).
      if (APPT.test(left) && /\d|noon|tomorrow|today|tonight|day\b/i.test(left) && words(right) >= 2) { cut = m.index; len = m[0].length; break; }
      // "the insurance form is due tomorrow and sweep the garage", "I'm getting lunch with Aaron and finish the worksheet", "we need eggs and bread and measure the door" (Dec 29)
      if (words(right) >= 2 && (DUE_IS.test(left) || HAPPENING.test(left) || (OBS.test(left) && !MUST.test(left) && OBJ_START.has(right.split(/\s+/)[1]?.toLowerCase())) || WRONG_RE.test(left) || (SHOP_LEAD.test(left) && (/^(?:order|get|buy|grab|pick up)\s/i.test(right) || OBJ_START.has(right.split(/\s+/)[1]?.toLowerCase()) || !isShop(right)) && splitList(left.match(SHOP_LEAD)![1]).every(isShop)))) { cut = m.index; len = m[0].length; break; }
    }
    if (cut < 0) { out.push(rest); break; }
    out.push(rest.slice(0, cut)); rest = rest.slice(cut + len);
  }
  return out;
}

/* ---------- dictation: one long run-on with no commas ---------- */

const JOINED = "\u2060"; // "…and" + a verb
const BR = "\u2029"; // where a new thing starts inside a run-on
/* Words that start a new thing when they follow a finished one: "…the kids room print the coloring sheets". */
const SPLIT_VERBS = new Set(("call text email phone pick drop buy pay schedule return send finish start clean fix install replace measure grab take bring " +
  "mow print grout seal stain caulk sand prime hang cut build tear haul rent renew cancel confirm sign submit read study review write wash load unload " +
  "rake dig plant mail ask tell remind meet visit drive go head get check look see order book paint set give pull put move empty fill test pick " +
  "turn unlock lock salt shovel vacuum mop sweep wipe restock refill flush stack fold " +
  "add skip answer reschedule forward block reserve stop thank reply plug unplug collect arrange " +
  "patch deposit stock mend winterize organize tighten adjust insulate assemble sharpen laminate deliver donate sort research prepare update upload download scrub drain rotate swap wrap decorate cover carry pressure-wash seal thaw smoke grill bake cook make do schedule reschedule reset record feed bathe walk change hook unhook hitch").split(" "));
/* …but not after these ("the paint color", "to check", "I need to call", "and order"). */
const NO_PREV = new Set(("the a an no to and or i we you he she they it will can could should must need needs have has had gotta got please also then just " +
  "really still of for my our your his her their its this that these those would might may let's lets don't didn't doesn't won't can't not new old " +
  "first last next to-do work oil water front back fall spring summer winter kids kid's tile trim paint power test check work book set order " +
  "someday eventually maybe probably definitely ideally hopefully actually " +
  "is are was were be been am get gets stay stays look looks keep keeps").split(" "));
/* A line that ends on one of these isn't finished: "tell Abby that | I have…", "because | we've got…". */
/* "The gym door won't close", "Linda's gate sticks", "my truck's making a noise": something that's wrong. */
const TROUBLE = "(?:is|are|'s|has been|keeps?|was)\\s+(?:all\\s+|completely\\s+|still\\s+|kind of\\s+|really\\s+|super\\s+|too\\s+|so\\s+|pretty\\s+)*(?:loud|noisy|out of(?!\\s+(?:town|the|state|office|school|work|here|it|control|hand|country)\\b)|low on|out(?=\\s*(?:$|[,.;]|and\\b|so\\b|but\\b))|broken|leaking|running(?=\\s*(?:$|[,.;]|and\\b|so\\b|constantly|all))|loose|stuck|dirty|clogged|dead|cracked|peeling|dripping|flickering|squeaking|squeaky|sticking|jammed|backed up|falling|rotted|rotting|frozen|burnt out|burned out|making (?:a|an|this|that|some)|acting up|reading (?:wrong|high|low|off)|jammed|not (?:working|closing|heating|draining|turning|flushing)|due(?!\\s))|missing|looks?\\s+(?:low|flat|bad|worn|rough|broken|old|off|loose)|sounds?\\s+(?:bad|weird|funny|off)|(?:isn't|aren't|won't|doesn't|don't)\\s+(?:work|working|close|closing|open|lock|latch|drain|flush|heat|heating|turn|start|fit|shut|seal)\\w*|(?:(?<!(?:snack|drum|match|fish|yard|glue|chop|bread|pop|cinnamon)\\s)sticks|leaks|squeaks|drips|rattles|jams)(?=\\s*(?:$|[,.;]|and\\b|so\\b|when\\b|bad\\b|really\\b|again\\b|a (?:lot|little|bit)))|needs\\s+(?:a|an|some|new|more|to be)";
const WRONG = `(?:(?:(?:Coeur d'Alene|Post Falls|CDA|PF)(?:'s)?\\s+(?=\\w+\\s+(?:is|are|keeps?)\\b)|(?:the|my|our|his|her)\\s+)(?:(?!(?:and|then|so|but|that|which|who|is|are|i|we|because|cause|since|once|when|if|after|before|until|while|it|it's|they|he|she|or|for|from)\\b)[\\w'-]+\\s+){0,6}?[\\w-]+(?:\\s+(?=${TROUBLE})|(?='s\\s+(?:making|acting|leaking|broken|out|dead|stuck|loose|running)))|[A-Z][a-z]+'s\\s+[\\w-]+\\s+)(?:${TROUBLE})\\b`;
const WRONG_RE = new RegExp("^" + WRONG, "i");
const NO_LEAD = new Set("ones one stuff things everything anything someone who maybe that because cause if when since so before after until while what where how which who think thought know said says say told tell guess hope and or but the a an to my our his her with about like as than for of in on at from by where's whenever wherever unless though although".split(" "));
/* The word after the verb has to look like the start of its object. */
const OBJ_START = new Set("the a an my our his her their it them him some all up out off back over everything this that those these new more another any both two three four five six seven eight nine ten down away apart care".split(" "));
const DEPENDENT = new Set("if when that because so before after since until what where how which who think thought said says guess hope wish know whether".split(" "));
/* Talk (the phone's own speech) gives no commas at all: "…empty the baptismal order furnace filters buy mulch text Thomas".
   These verbs start a new thing even before a bare noun or a name, once the thing before has 3+ words (a name: 2+). Dec 2. */
const BARE_SPLIT = new Set("find wash sweep rake call text email phone buy order pay schedule return send empty clean fix install replace mow rake print mail book grab pick drop bring cancel renew confirm submit add skip answer reschedule forward tell ask".split(" "));
const DAY_WORD = "(?:sun|mon|tues|wednes|thurs|fri|satur)day|tomorrow|today|tonight|next week|the \\d{1,2}(?:st|nd|rd|th)|(?:january|february|march|april|may|june|july|august|september|october|november|december) \\d{1,2}(?:st|nd|rd|th)?";
/* A plan by its bare name: "we have small group", "lunch with John", "church at 6". */
const BARE_PLAN = "(?:small group|home group|life group|youth group|youth night|rehearsal|practice|church|class|work|dinner|lunch|coffee|breakfast|brunch|bible study|training|therapy|counseling|court|jury duty|school|safety (?:team|meeting|training)|security|staff meeting|date night|game night|kids church|sunday school|worship|family dinner)";
const FUNC = new Set("to for of in on at with and or but is are was were be been from by into onto than as so if up out off".split(" "));

/** "…and also get | my license renewed": the verb is still reaching for its object. "…about the quote" isn't. */
const reaching = (x: string) => { const m = x.match(/(?:^|\s)(?:(\S+)\s+)?(\S+)$/); return !!m && isVerb(m[2]) && (!m[1] || /^(?:to|and|also|then|should|gotta|please|or|must|will|can|i|we|just|oh|so)$/i.test(m[1])); };
/** "and tonight at 7:45 PM", "on January 8 at 9": a day and a time, and nothing else. */
function onlyWhen(t: string): boolean {
  let x = t.replace(/^(?:and|then|also|so|oh)\s+/i, "").replace(/\b(?:before|after|right after|during)\s+(?:church|work|school|class|lunch|dinner|breakfast|practice|rehearsal|service|that)\b/gi, "").replace(/^(?:every|each)\s+(?:single\s+|other\s+|\d+\s+)?(?:weekday|weekend|day|morning|afternoon|evening|night|week|month|(?:sun|mon|tues|wednes|thurs|fri|satur)day)s?\b(?:\s+(?:morning|night|evening|afternoon))?/i, "").trim(); if (!x) return true; const d = dayIn(x, C.today()); if (d) x = cutAt(x, d.a, d.b);
  const h = timeIn(/^\d/.test(x) ? "at " + x : x, null); if (h) x = cutAt(/^\d/.test(x) ? "at " + x : x, h.a, h.b);
  return !!(d || h) && !x.replace(/\b(?:and|then|on|at|by|in|this|next|the|for|also|night)\b/gi, "").replace(/[^a-z0-9]/gi, "");
}
/** The day and time a line ends on: "small group Friday at 8 PM | tomorrow at 9". -1 when it doesn't end on one. */
function tailWhen(t: string): number {
  const at = [...t.matchAll(/\s+/g)].map((m) => m.index!); let best = -1;
  for (const i of at.reverse()) { const tail = t.slice(i).trim(); if (words(tail) > 9) break; if (onlyWhen(tail)) best = i; }
  return best;
}
const HAPPENING = /^(?:(?:and|then|also|oh|so|plus)\s+)*(?:(?:i|we)(?:'ve|'ll have| have| got| will have)(?: got)?\s+(?!to\b)|(?:i'?m|we'?re|i am|we are)\s+(?:meeting|getting|having|grabbing|hosting|preaching|teaching|supposed to (?:meet|be|have|go))\b|there(?:'?s| is| are)\s|(?:abby|abigail|micah|the baby|the kids|my (?:mom|dad|brother|sister|wife))(?:'s got| has| have)\s)/i;
/** Two things side by side: the day and time between them goes with the one that needs it. */
function settleWhen(a: string, b: string): [string, string] {
  const i = tailWhen(a); if (i <= 0) return [a, b];
  const rest = a.slice(0, i).trim(), when = a.slice(i).trim(), today = C.today();
  if (/\b(?:instead of|not|than|or|from|to|until|till|between|like)$/i.test(rest)) return [a, b]; // "at 7 instead of 8 on Sunday"
  if (words(rest) < 2 || timeIn(b) || (dayIn(b, today) && dayIn(when, today))) return [a, b];
  const theirs = (HAPPENING.test(rest) || new RegExp(String.raw`^(?:(?:on|this|next)\s+)?(?:${DAY_WORD})(?:\s+(?:morning|night|afternoon|evening))?(?:'s|\s+is)\s`, "i").test(rest) || /\s(?:is|are|starts|begins)$/i.test(rest)) && !timeIn(rest), second = !!timeIn(rest) && !!(dayIn(rest, today) || dayIn(when, today)); // "…Friday at 8:15 this Friday at 8:45 | the baby has a checkup"
  if ((HAPPENING.test(b) && !theirs) || (second && !theirs)) return [rest.replace(/\s+(?:and|then|also|on|at)$/i, ""), `${when} ${b.replace(/^(?:and|then|also|so|oh)\s+/i, "")}`];
  return [a, b];
}
function settleAll(out: Piece[]): void {
  const near = (i: number) => i > 0 && !out[i - 1].header && !out[i].header && out[i - 1].sent === out[i].sent;
  // "wash the truck on the 5th at noon | I'm meeting my dad on the 5th at 6:30 | I have a dentist appointment": the last plan
  // has no time, so each time belongs to the thing after it.
  for (let i = out.length - 1; i > 1; i--) {
    const c = out[i].text; if (!near(i) || !HAPPENING.test(c) || timeIn(c) || dayIn(c, C.today())) continue;
    let j = i - 1; const ends = (k: number) => { const at = tailWhen(out[k].text); return at > 0 && !!timeIn(out[k].text.slice(at)) ? at : -1; };
    while (j > 0 && near(j) && HAPPENING.test(out[j].text) && ends(j) > 0 && !timeIn(out[j].text.slice(0, ends(j)))) j--;
    if (j === i - 1 || ends(j) < 0 || (HAPPENING.test(out[j].text) && !timeIn(out[j].text.slice(0, ends(j))))) continue; // it starts at a chore, or at a plan with two times
    for (let k = i; k > j; k--) { const at = ends(k - 1); out[k].text = `${out[k - 1].text.slice(at).trim()} ${out[k].text}`; out[k - 1].text = out[k - 1].text.slice(0, at).trim(); }
  }
  for (let i = 1; i < out.length; i++) if (near(i)) { const [x, y] = settleWhen(out[i - 1].text, out[i].text); out[i - 1].text = x; out[i].text = y; }
}
/** Where "and tomorrow at 9" starts at the end of a line, or -1. */
function whenTail(t: string): number {
  const re = /\s+(?:and|then|plus|also)\s+|[,;]\s+/gi; let m: RegExpExecArray | null, at = -1;
  while ((m = re.exec(t))) { if (words(t.slice(0, m.index)) >= 2 && onlyWhen(t.slice(m.index + m[0].length))) at = m.index; re.lastIndex = m.index + m[0].length - 1; }
  return at;
}
function breakRunOn(sentence: string): string {
  let t = " " + sentence + " ";
  const mark = (re: RegExp, ok: (before: string) => boolean = () => true) => {
    t = t.replace(re, (m: string, ...args: unknown[]) => {
      const at = args[args.length - 2] as number;
      const before = t.slice(0, at).trim();
      const prev = before.split(/\s+/).pop()?.toLowerCase() ?? "";
      if (!before || before.endsWith(BR) || DEPENDENT.has(prev) || /^help(?:ing)?$/.test(prev) || (prev === "then" && !/\band then$/i.test(before)) || !ok(before)) return m; // "…then I have to run": it breaks before the "then"
      return " " + BR + m.trimStart();
    });
  };
  const last = (b: string) => b.split(BR).pop()!.trim();
  /** Whole enough that something new can start: it has its verb. */
  const says = (x: string) => { const y = x.replace(/^(?:(?:and|then|also|so|but|plus|oh|please|can you|could you|would you)\s+)+/i, "").replace(/^at\s+\d{1,2}(?::\d\d)?(?:\s?[ap]\.?m\.?)?\s+to\s+/i, ""), f = stripLeads(y).text.split(/\s+/)[0]; return isVerb(f) || /\b(?:is|are|was|were|am|has|have|had|need|needs|owe|owes|know|think|like|feel|got|went|did|made|paid|took|sent|going|closed|[a-z]{2,}ed)\b|'(?:m|re|s|ve|ll)\b|n't\b|^(?:no|never)\s/i.test(y); };
  const telling = (b: string) => /\b(?:tell|text|remind|let|email|message)\s+(?:my\s+|the\s+)?[\w']+(?:\s+[A-Z][\w']+)?(?:\s+know)?$/i.test(last(b)) && !/\bremind me$/i.test(b); // "tell Seth | I need the trailer": that's what to tell him
  // "…rehearsal at 5 so I need to unlock at 4", "…my day off so I want to work on the shed", "so demo is Monday" (Dec 29): its own thing.
  mark(/\s(?=so\s+(?:now\s+)?(?:(?:some(?:body|one)|he|she|they|we all)\s+(?:needs?|has|have)|every\s+\w+|(?:i|we)(?:\s+(?:also|still|really|probably|just|might))?(?:\s+(?:need|have to|gotta|got to|should|must|want to|wanna|would like to|will)|'ve got to|'d like to|'d better|'ll)|(?:i'?m|we'?re|i am|we are)\s+(?:going to|gonna|taking|working|gone))\b)/gi,
    (b) => words(last(b)) >= 2 && !/\b(?:and|or|because|just|if|not|only)$/i.test(b));
  mark(new RegExp(String.raw`\s(?=so\s+(?:please\s+)?(?:make sure|remember to|remind me|don't forget|sleep|rest|relax|do (?:that|it|this)|put (?:that|those|them|it)|look for|watch for|keep an eye|start\s+[a-z]+ing|begin|keep|stop|find|go\s+(?:${VERB_RE})|(?:study|read|order|call|text|email|pay|finish|write|print|send|buy|book|pull|sign|thaw|pack|review|practice|bring|grab|add|check|measure|schedule|look|find|turn|keep|block)\s+[a-z\d][\w']*|(?:${VERB_RE})\s+(?:the|a|an|my|our|him|her|them|it|up|out|in|on|to|some|more|not|[A-Z]\w*))\b)`, "g"), (b) => words(last(b)) >= 2 && !/\b(?:and|or|not|is|are|was|do|did)$/i.test(b));
  mark(new RegExp(String.raw`\s(?=so\s+(?:the\s+|my\s+|our\s+)?(?:[\w']+\s+){1,3}?(?:is|are)\s+(?:on\s+)?(?:${DAY_WORD})\b)`, "gi"), (b) => words(last(b)) >= 2);
  // "…by Sunday so that means start filling it Saturday"
  mark(new RegExp(String.raw`\s(?=(?:(?:and|so)\s+)?(?:that|which|this)\s+means\s+(?:that\s+)?(?:(?:i|we)\s+(?:need to|have to|gotta|should)\s+)?(?:${VERB_RE})\b)`, "gi"), (b) => words(last(b)) >= 2);
  // "…so Monday I'm going to build the shed and Tuesday I have two jobs"
  mark(new RegExp(String.raw`\s(?=(?:so|and|then|but)\s+(?:on\s+)?(?:${DAY_WORD})(?:\s+(?:morning|afternoon|evening|night))?\s+(?:i|we|i'?m|we'?re|i'?ve|we'?ve|i'?ll|there'?s|abby|my|the)\b)`, "gi"), (b) => words(last(b)) >= 2 && says(last(b)) && !/^(?:(?:and|then|so|also)\s+)*(?:swap|switch|trade)\s+\w+$/i.test(last(b)));
  mark(new RegExp(String.raw`\s(?=so\s+(?:tonight|today|tomorrow|this\s+(?:morning|afternoon|evening|week|weekend))\s+(?!(?:is|was|i|we)\b))`, "gi"), (b) => words(last(b)) >= 3 && says(last(b)));
  mark(/\s(?=(?:and|but|then)\s+(?:before|after)\s+(?:that|then|this)\s*,?\s+(?:i|we)\b)/gi, (b) => words(last(b)) >= 2);
  // "…and for the backyard project rent the sod cutter", "…and on the shed I need to do the trim": what follows is about that (Dec 30).
  mark(new RegExp(String.raw`\s(?=(?:and|then|also|but)\s+(?:then\s+|also\s+)?(?:for|on)\s+(?:(?:the|my|our)\s+)?[\w']+(?:\s+[\w']+){0,3}?\s+(?:(?:project|job)\s+(?=\S)|(?:i|we)\s+(?:still\s+|also\s+)?(?:need|have\s+to|gotta|want|should)\b))`, "gi"), (b) => words(last(b)) >= 2);
  // "…for the jon wolfe job I need 2x4s", "…along the fence we need…"; never "then at 3 | I have to pick up the trailer"
  mark(/\s(?=(?:i|we)\s+(?:also\s+|still\s+|really\s+|probably\s+|just\s+)?(?:want\s+\$?\d+|need|have to|gotta|got to|should|must|want to|wanna|will|'ll|can)\b)/gi,
    (b) => !/\b(?:i|we|you|so|so now)$/i.test(b) && !telling(b) && !onlyWhen(last(b)) && whenTail(last(b)) < 0);
  mark(/\s(?=(?:oh,?\s+)?and\s+(?:i|we)(?:\s+(?:need|have|gotta|got|should|want|will|told|said|think|also)\b|'(?:ll|ve|m|re|d)\b))/gi, (b) => words(last(b)) >= 2 && !onlyWhen(last(b)));
  mark(/\s(?=(?:i'?m|i am|we'?re|we are)\s+(?:going to|gonna)\b)/gi, (b) => !/\bso$/i.test(b) && !onlyWhen(last(b)));
  mark(/\s(?=(?:and\s+)?(?:i'?m|i am|i feel|i'?ve been)\s+(?:so\s+|really\s+|kind of\s+|pretty\s+|a little\s+)?(?:stressed|worried|tired|nervous|anxious|excited|overwhelmed|behind|scared|frustrated|not sure|exhausted|burned out)\b)/gi);
  mark(new RegExp(String.raw`\s(?=(?:and|then)\s+(?:then\s+)?(?:at\s+\d{1,2}(?::\d\d)?(?:\s?[ap]\.?m\.?)?|(?:${DAY_WORD})(?:\s+(?:morning|afternoon|evening|night))?(?:\s+at\s+\d{1,2}(?::\d\d)?(?:\s?[ap]\.?m\.?)?)?)\s+to\s+(?:${VERB_RE})\b)`, "gi"), (b) => /\bremind me\b/i.test(b));
  // Said in one breath, with no punctuation (Dec 29): each of these starts something of its own, once what's before it is finished.
  const done = (b: string) => {
    let x = last(b);
    if (/(?:^|\b(?:and|then|also|plus|oh|so)\s+)(?:[A-Z][a-z]+|my \w+|the \w+)\s+and$/.test(x)) return false; // "Abby and I have a date night"
    x = x.replace(/(?:\s+(?:and|also|then|plus|oh|so))+$/i, "");
    const w = x.split(/\s+/).pop()?.toLowerCase().replace(/[^a-z']/g, "") ?? "";
    if (/^(?:(?:and|then|so|also)\s+)*(?:swap|switch|trade)\s+\w+day\s+(?:and|for|with)\s+\w+day$/i.test(x)) return true; // "swap Friday and Saturday": whole, though it ends on a day
    if (/(?:'d|'ll)$/i.test(x)) return false;
    if (/\b(?:turns out|looks like|sounds like|i heard|found out|so basically)$/i.test(x)) return false;
    return words(x) >= 2 && !NO_LEAD.has(w) && !onlyWhen(x) && whenTail(x) < 0; // "…then Friday at 7 | I have a haircut": Friday is the haircut's
  };
  mark(new RegExp(String.raw`\s(?=(?:i|we)(?:'ve|'ll have| have| got| will have)(?: got)?\s+(?:also\s+)?(?:(?:a|an|another|my|our|the|two|three|four|five|some|\d+)\s+\w|${BARE_PLAN}\b))`, "gi"), done); // "…I've got coffee with", "…we have small group"; never "the ones we have"
  mark(/\s(?=(?:and\s+)?(?:somebody|someone)\s+(?:left|broke|spilled|needs|took|put|dropped|forgot|said|called|has|is|was)\b)/gi, (b) => done(b) && says(last(b)));
  mark(/\s(?=(?:i|we)\s+(?:think|believe|guess|figure|feel like)(?:\s+that)?\s+(?:i|we|i'm|we're|it's|there's|he|she|they|my|the|our|abby|that's)\b)/gi, done); // "…and I think we're low on dog food"
  mark(/\s(?=(?:i'?m|we'?re|i am|we are)\s+(?:meeting|getting|having|grabbing|doing|taking|hosting|preaching|teaching|helping|covering|supposed to|on the|on call|on duty)\b)/gi, done);
  mark(/\s(?=there(?:'?s| is| are|'ll be| will be)\s+(?:a|an|another|the|our|two|three)\b)/gi, done);
  mark(/\s(?=(?:abby|abigail|micah|the baby|the kids|my (?:mom|dad|brother|sister|wife))(?:'s got| has| have)\s+(?:a|an|his|her|their)\b)/gi, done);
  mark(/\s(?=(?:my|the|our|his|her)\s+(?:(?!(?:my|the|our|his|her|and|then|which|that)\b)[\w']+\s+){1,4}?(?:is|are)\s+due\b)/gi, (b) => done(b) && !reaching(last(b))); // "…my Greek paper is due Friday"
  mark(new RegExp(String.raw`\s(?=(?:my|the|our|his|her)\s+(?:(?!(?:my|the|our|his|her|and|then|is|are)\b)[\w']+\s+){1,3}?(?:comes?|arrives?|gets?\s+(?:here|in)|starts?|begins?|is|are|will be)\s+(?:here\s+)?(?:on\s+)?(?:${DAY_WORD})\b)`, "gi"), done); // "…and the cabinets come Wednesday"
  mark(/\s(?=(?:and\s+)?(?:the|my|our)\s+(?:(?!(?:my|the|our|and|then|is|are)\b)[\w']+\s+){1,4}?(?:is|are)\s+(?:(?:in|on|at|behind|under)\s+the\b|[\w-]*\d))/gi, (b) => done(b) && LOOKUP.test(last(b))); // "the wifi code is 12345 and the alarm code is 4471"
  mark(/\s(?=(?:we'?re|we are|i'?m|i am)\s+(?:almost |all |running |nearly )?(?:out of|low on)\b)/gi, done);
  mark(/\s(?=remember\s+(?:that\s+)?(?:the|my|our|his|her|[A-Z][\w]+'s)\s+(?:[\w'-]+\s+){1,6}?(?:is|are)\s+\S)/gi, done); // "…remember the gate code is 4471"
  mark(/\s(?=(?:maybe\s+)?(?:someday|some day|one day|eventually)\s+(?:i|we|build|make|learn|try|take|get|buy|go|plant|put|start)\b)/gi, done);
  mark(/\s(?=(?:get|buy|grab)\s+(?:some |more |a few )?[a-z]+\b)/gi, (b) => done(b) && !/\b(?:to|and|or|should|must|can|could|will|gotta|please|go|then|also|just|we|i|need|you|not|n't)$/i.test(b) && ((w: string) => isShop(w) || isShop(w.split(" ")[0] ?? "") || /^(?:ice|gas|propane|cash|bait|stamps|flowers|food|water|salt|snacks|pizza|donuts|firewood|ammo)\b/i.test(w))(t.slice(t.indexOf(b) + b.length).trim().split(/\s+/).slice(1, 3).join(" ").replace(/^(?:some|more|a few)\s+/i, "")));
  // "…at 9 a walkthrough with a new client at 11:30": the next one, once this one has its time
  mark(/\s(?=(?:a|an|another|my)\s+(?:[\w-]+\s+){0,2}?(?:walkthrough|walk-through|appointment|meeting|call|estimate|interview|consult|showing|lesson|class|game|party|job|check-?up|haircut|visit|service|practice)\b)/gi, (b) => /(?:\b\d{1,2}(?::\d\d)?(?: [AP]M)?|noon|midnight)$/.test(last(b)) && !onlyWhen(last(b)) && words(last(b)) >= 4);
  // "Greek vocab quiz Friday reading response due Sunday"
  mark(new RegExp(String.raw`\s(?=(?:(?!(?:and|then|is|are|was|to|the|which|that|it|it's)\b)[\w'-]+\s+){1,4}?due\s+(?:on\s+|at\s+)?(?:${DAY_WORD})\b)`, "gi"), (b) => new RegExp(String.raw`(?:${DAY_WORD})$`, "i").test(last(b)) && !onlyWhen(last(b)) && words(last(b)) >= 3);
  mark(/\s(?=(?:and\s+)?it'?s\s+due\s+(?:at|by|before|in)\b)/gi, (b) => words(last(b)) >= 2 && !/\b(?:when|if|because|so|think|says?|said|know|sure)$/i.test(b));
  mark(new RegExp(String.raw`\s(?=(?:and\s+)?it'?s\s+(?:due\s+)?(?:on\s+|at\s+|by\s+|this\s+|next\s+)?(?:${DAY_WORD})\b)`, "gi"), (b) => words(last(b)) >= 2 && !/\b(?:when|if|once|until|before|after|that|because|sure|so|while|where|as|think)$/i.test(b));
  mark(new RegExp(String.raw`\s(?=and\s+(?:(?:the|my|our)\s+)?[a-z]+(?:\s+[a-z]+)?\s+(?:is|are)\s+(?:due\s+)?(?:on\s+)?(?:${DAY_WORD})\b)`, "gi"), (b) => /\b(?:is|are)\s+due\b/i.test(last(b)));
  // "…my certification it expires in February", "…my grandma back she called this morning", "…for Thomas he's having surgery Thursday"
  mark(/\s(?=(?:and\s+)?(?:it|that)\s+(?:expires?|runs\s+out|ends|closes|opens|starts|costs?|comes|goes|takes)\b)/gi, (b) => words(last(b)) >= 3 && !/\b(?:when|if|once|until|before|after|that|because|make sure|sure|so|while|where|as|time|how)$/i.test(b));
  mark(/\s(?=(?:and\s+)?(?:he|she|they)(?:\s+(?:called|texted|emailed|left|came|stopped|gave|just|can|can't|will|won't|is|are|has|have|had)|'(?:s|re|ll|ve|d))\s)/gi, (b) => words(last(b)) >= 3 && !/\b(?:when|if|once|until|before|after|that|because|make sure|sure|so|while|where|as|time|how|what|who|where|why|whether|unless|and see|than)$/i.test(b));
  mark(new RegExp(String.raw`\s(?=(?:and\s+)?(?:a|an|another|my|the)\s+(?:(?!(?:and|then|is|are|was|which|that|it|due)\b)[\w'-]+\s+){1,6}?due\s+(?:on\s+|at\s+)?(?:${DAY_WORD})\b)`, "gi"), (b) => !onlyWhen(last(b)) && words(last(b)) >= 4 && !reaching(last(b)) && (dayIn(last(b), C.today()) !== null || /\band$/i.test(b)));
  // "…about my grade and it needs to be before Thursday", "…for my mom her birthday's the 9th", "…the meat it's ready"
  mark(/\s(?=(?:and\s+)?it\s+(?:needs? to|has to|should|must)\s+be\s+(?:(?:done|finished|ready|in|there|submitted)\s+)?(?:by|before|on)\b)/gi, (b) => words(last(b)) >= 2);
  mark(new RegExp(String.raw`\s(?=(?:and\s+)?(?:his|her|their|the|our|my|[A-Z][a-z]+'s|my\s+\w+'s)\s+(?:birthday|anniversary|party|wedding)(?:'s|\s+is)\s+(?:on\s+)?(?:${DAY_WORD})\b)`, "gi"), (b) => words(last(b)) >= 2 && !/\b(?:forget|remember|know|that|think|for|on|before|after|until|sure|if|when|because)$/i.test(b));
  mark(/\s(?=(?:and\s+)?(?:it'?s|they'?re)\s+(?:all\s+)?(?:ready|done|finished|paid|free|open|closed)\b)/gi, (b) => words(last(b)) >= 3 && !/\b(?:when|if|once|until|before|after|that|because|make sure|sure)$/i.test(b));
  // "get up early go hunting be back by noon"
  mark(/\s(?=(?:go\s+[a-z]+ing|be\s+(?:back|home|there))\b)/gi, (b) => done(b) && !/n't$|\b(?:to|will|should|gonna|i'll|we'll|must|can|could|would|might|and|or|not|never|always|still|also|let's|please|gotta|need|have|it'll|he'll|she'll|they'll|i'd|we'd|he'd|she'd|they'd|supposed|going)$/i.test(b));
  mark(/\s(?=(?:shower|eat|nap|rest)\b(?!\s+(?:of|curtain|head|gift)))/gi, (b) => /(?:\b\d{1,2}(?::\d\d)?(?: [AP]M)?|noon)$/.test(last(b)) && !onlyWhen(last(b)));
  // "…this week the toilet is running", "…new labels the printer is out of ink", "…and the exit sign by the gym is out": something's wrong.
  mark(new RegExp(String.raw`\s(?=(?:and\s+)?${WRONG})`, "gi"), (b) => done(b) && !reaching(last(b)) && !/\b(?:make sure|all|that)\b/i.test(last(b)));
  // "…rake the leaves talk to Seth about Sunday look into a new vacuum"
  mark(/\s(?=(?:talk (?:to|with)|check (?:on|with|in with|out)|look (?:into|at|up|on|for|through)|apply for|ask for|sign up for|search for|reply to|respond to|go over|pray for|prep for|pack for|shop for|throw (?:out|away)|follow up|meet with|work on|go (?:to|through|get|by)|run to|reach out to|swing by|stop by|sign up|clean (?:up|out)|figure out|find out|get (?:ready|back to|rid of)|do the|make (?:the|a|some)|sort (?:out|through)|come up with)\s)/gi,
    (b) => done(b) && !reaching(last(b)) && !/\b(?:have|get|let|make|ask|tell|need|want|help)\s+(?:him|her|them|someone|somebody|[A-Z]\w+)(?:\s+to)?(?:\s+(?:come|go|stop by|swing by))?$/i.test(b) && !NO_PREV.has(last(b).split(/\s+/).pop()!.toLowerCase().replace(/[^a-z'-]/g, "")) && !/\b(?:and|or|not|even|people|who|that|we|places|someone|guy|crew)$/i.test(b));
  // "I have a haircut at 9 lunch with John at noon": once a plan has its time, the next one starts.
  mark(new RegExp(String.raw`\s(?=${BARE_PLAN}\b|(?:meeting|dentist|doctor|haircut|appointment)\b)`, "gi"), (b) => /(?:\b\d{1,2}(?::\d\d)?(?: [AP]M)?|noon|midnight)$/.test(last(b)) && !onlyWhen(last(b)) && words(last(b)) >= 4 && whenTail(last(b)) < 0);
  // "…before thanksgiving need to measure first"
  mark(/\s(?=(?:need to|have to|gotta|got to|remember to|don't forget to)\s(?!be\s+(?:done|finished|ready|complete|completed|submitted|turned in|in)\b))/gi,
    (b) => !/\b(?:i|we|you|i've|we've|you've|i'd|we'd|he|she|they|will|really|still|also|just|probably|definitely|to|and|or|might|may|'ll|don't|didn't|doesn't|i'll|we'll|would|wants?|needs?)$/i.test(b) && !/(?:^|\b(?:and|also|oh|so|then|plus)\s+)(?:the|my|our|his|her|their|those|these|all the)\s+(?:[\w'-]+\s+){0,3}[\w'-]+$/i.test(last(b)));
  // "…all the garbage are clean make sure that all the bathrooms are clean make sure…" (Dec 11): each "make sure" is a new thing.
  mark(/\s(?=(?:make sure|making sure)\b)/gi,
    (b) => words(b.split(BR).pop()!) >= 3 && !/\b(?:to|and|or|i|we|you|gonna|will|'ll|just|please|go|then|also|need|needs|have|has|gotta|must|should|can|could|would|let's|lets|me|always|really|definitely|not|never)$/i.test(b));
  // "…the storm door they want it done…", "…it's leaking again"
  mark(/\s(?=(?:and\s+)?(?:some(?:body|one)|everybody|we all)\s+(?:also\s+)?(?:needs?|has|have|ought|should)\b)/gi, done);
  mark(/\s(?=(?:they|he|she)\s+(?:want|wants|need|needs|said|asked|told|would like)\b)/gi);
  mark(/\s(?=(?:it'?s|it is|that'?s)\s+(?:leaking|broken|peeling|cracked|loose|stuck|dripping|making|not|still|getting|been|due|about|like|too|a|an|in|on|at|behind|under|\$?\d+)\b)/gi, (b) => !telling(b) && !/\b(?:tell|let|text|remind)\s+(?:everyone|everybody|them|him|her|people|the team|the staff)(?:\s+know)?$/i.test(b) && !/\b(?:sure|when|if|because|think|since|that|once|before|after|and|or|but|while|where|how)$/i.test(b));
  // "…take out the trash and every other week mow the lawn"
  mark(new RegExp(String.raw`\s(?=(?:and\s+)?every\s+(?:other\s+|\d+\s+|two\s+|three\s+)?(?:day|week|month|year|mon|tue|wed|thu|fri|sat|sun|morning|night|evening|weekday|weekend)\w*\s+(?:(?:on|at|in|by|the)\s+[\w:]+(?:\s+[AP]M|\s+morning|\s+night)?\s+)*(?:(?:i|we)\s+(?:need|have|should|gotta|want)\b|to\s+(?:${VERB_RE})\b|(?:${VERB_RE})\b))`, "gi"),
    (b) => words(last(b)) >= 2 && !/\bremind (?:me|us)$/i.test(b));
  mark(/\s(?=(?:and\s+)?(?:it|that|they)\s+(?:was|were)\s+(?:(?:only\s+|about\s+|like\s+)?\$?\d|yesterday\b|last\b))/gi, (b) => words(last(b)) >= 3 && !/\b(?:when|if|because|so|think|says?|said|know|sure|that|who)$/i.test(b));
  mark(/\s(?=and\s+(?:an?|one|two|three|four|\d+)\s+(?:hours?|minutes?)\s+(?:for|on)\s)/gi, (b) => /\b(?:hours?|minutes?)\b/i.test(last(b)));
  // "…along the fence then rototill" (not "by then", "and then" — that one's already a connector)
  mark(/\s(?=then\s)/gi, (b) => !/\b(?:by|until|since|back|and|now|just|but)$/i.test(b));
  // "first empty the baptismal second sweep the garage" (Dec 14): counted out loud, each number starts a new thing.
  if (/\bfirst(?:ly)?\b/i.test(t)) mark(new RegExp(String.raw`\s(?=(?:and\s+)?(?:second(?:ly)?|third(?:ly)?|fourth|fifth|sixth|last(?:ly)?|finally)\s+(?:${VERB_RE})\b)`, "gi"), (b) => words(b.split(BR).pop()!) >= 2);
  // "…fix the gym door remind me to salt the walks…" (Dec 14): each of these starts a new thing.
  mark(/\s(?=(?:remember that|don'?t forget that|note to self|keep in mind)\s)/gi, (b) => words(b.split(BR).pop()!) >= 2);
  mark(/\s(?=(?:and\s+)?(?:can|could|would|will)\s+you\s+(?:please\s+)?(?:remind|put|add|make|call|text|set|check|find)\b)/gi, (b) => words(last(b)) >= 2 && !onlyWhen(last(b)));
  mark(/\s(?=(?:remind me(?: to)?|don'?t (?:let me )?forget(?: to)?|do not forget to|make sure to|oh and)\s)/gi, (b) => words(b.split(BR).pop()!) >= 2 && !/\b(?:and|to|i|we|you|please|also)$/i.test(b));
  // "…return the rental tools next stack the chairs…" (Dec 14): "next" + a verb starts a new thing ("next week" doesn't).
  mark(new RegExp(String.raw`\s(?=next\s+(?:(?:we|i)\s+(?:will|'ll|need to|have to|gotta|should)\s+)?(?:${VERB_RE})\b)`, "gi"),
    (b) => words(b.split(BR).pop()!) >= 2 && !/\b(?:the|a|my|our|this|that|is|was|be|come|comes)$/i.test(b));
  // Dec 29, how he tells his day: what he did, how he is, what's closed. Each is a thing of its own once the one before is whole.
  const told = (x: string) => /^(?:(?:and|then|also|so|but|plus|oh)\s+)*(?:i|we|i'm|we're|i've|we've|the|my|our|his|her|[A-Z][\w']*)\b/.test(x) && /\b(?:is|are|was|were|has|have|had|got|went|did|made|paid|took|sent|[a-z]{2,}ed)\b|'(?:m|re|s|ve)\b/i.test(x);
  const PASTS = "(?:finished|took care of|knocked out|wrapped up|mopped|vacuumed|swept|mowed|cleaned|fixed|called|texted|emailed|paid|sent|studied|worked|spent|went|dropped|picked|left|felt|saw|heard|found|lost|broke|started|stopped|changed|replaced|salted|shoveled|plowed|washed|talked|met|moved|ordered|bought|got|forgot|told|did|made|ran|locked|unlocked|slept|ate)";
  mark(/\s(?=(?:and\s+|but\s+)?(?:i|we)\s+(?:(?:just|already|finally|also)\s+)+(?!need|have|want|got to|should|think|told)[a-z]+)/gi, (b) => done(b) && says(last(b)));
  mark(new RegExp(String.raw`\s(?=(?:and\s+|then\s+|but\s+)?(?:i|we)\s+${PASTS}\s)`, "gi"), (b) => done(b) && told(last(b))); // never "return the tools | I borrowed"
  mark(/\s(?=(?:and\s+|but\s+)?(?:i'?m|we'?re|i am|we are)\s+(?:not\s+(?:feeling|going|able|working)|off\s+(?:today|tomorrow|on|this|next|all|(?:mon|tues|wednes|thurs|fri|satur|sun)day)|sick|on vacation|home|sore|running\s+(?:late|behind)|taking\s+(?:the|today|tomorrow)|hunting|working\s+(?:\d|until|till|from|late|on))\b)/gi, (b) => done(b) && says(last(b)) && !telling(b));
  mark(/\s(?=(?:and\s+|but\s+)?(?:i|we)\s+(?:(?:don'?t|can'?t|won'?t|haven'?t|didn'?t)\s+(?:work|have to|need to|feel|think|know|get to|want to|see)\b|haven'?t\s+(?:even\s+)?[a-z]+\s))/gi, (b) => done(b) && says(last(b)) && !telling(b));
  mark(new RegExp(String.raw`\s(?=(?:and\s+|then\s+|but\s+)?(?:i|we)\s+(?:work|get off|start work|get home)\s+(?:at|until|till|from|late|early|on|\d|${DAY_WORD})\b)`, "gi"), (b) => done(b) && says(last(b)) && !telling(b));
  mark(/\s(?=the\s+(?:office|church|building|school|store)\s+(?:is|was|will be)\s+closed\b)/gi, (b) => done(b) && says(last(b)));
  // "…tomorrow I'll go next week", "never mind I'll just text him"; not "tell TJ | I'll be there"
  mark(/\s(?=(?:i|we)'ll\s)/gi, (b) => !telling(b) && (/\b(?:never ?mind|wait|actually|scratch that)$/i.test(b) || (done(b) && says(last(b)))));
  mark(/\s(?=(?:(?:oh|actually|wait|no|but)[\s,]+)*(?:never ?mind|scratch that|forget (?:that|it))\b)/gi, (b) => words(last(b)) >= 2 && !/\b(?:oh|actually|wait|no|but)$/i.test(b));
  mark(/\s(?=(?:tell|text|call|let|ask)\s)/gi, (b) => /\b(?:late|behind)$/i.test(last(b)) && /^(?:(?:and|so)\s+)?(?:i'?m\s+(?:going to be\s+|gonna be\s+)?)?(?:running|late|\d)/i.test(last(b)));
  mark(new RegExp(String.raw`\s(?=(?:and\s+)?let'?s\s+(?:not\s+)?(?:${VERB_RE})\b)`, "gi"), (b) => done(b.replace(/\s+and$/i, "")) && says(last(b)));
  mark(new RegExp(String.raw`\s(?=(?:and\s+)?(?:don'?t|do not)\s+(?!forget|let|know|think|need|have|want|be|care|like)(?:${VERB_RE})\b)`, "gi"), (b) => done(b.replace(/\s+and$/i, "")) && says(last(b)));
  mark(/\s(?=(?:and\s+)?let\s+(?:my\s+)?[A-Z][\w']*(?:\s+[A-Z]\w+)?\s+know\b)/g, (b) => done(b.replace(/\s+and$/i, "")) && says(last(b)));
  // "…the gym door is done", "…the balance is 4560 now", "…her mom is watching the baby", "…they already paid": and + somebody + a verb
  mark(/\s(?=and\s+(?:the|my|our|his|her|their|they|he|she|it|[A-Z][\w]*(?:'s)?)\s+(?:(?!(?:and|then|to|who|that|which|so|because|if|when|is|are|was)\b)[\w'-]+\s+){0,6}?(?:is|are|was|were|has|had|says|said|wants|owes|got|expires?|runs?\s+out|closes?|opens?|should|can'?t|won'?t|already|took|goes|paid|called|needs)\b)/g, (b) => done(b) && says(last(b)) && !telling(b) && !/\bmake sure\b/i.test(last(b)) && !LOOKUP.test(last(b)) && !/'s\s+(?:name|number|phone|cell|address|email|code)\s+is\b/i.test(last(b)));
  // Verb after a finished thing: "…set up the kids room print the coloring sheets…", "…backsplash grout it monday seal it…"
  const w = t.split(/(\s+)/);
  for (let i = 2; i < w.length - 2; i += 2) {
    const word = w[i].toLowerCase(), prev = (w[i - 2] ?? "").toLowerCase().replace(/[^a-z'-]/g, ""), next = (w[i + 2] ?? "").toLowerCase();
    const ampm = /^[AP]M$/.test(w[i - 2] ?? "") && /^\d/.test(w[i - 4] ?? ""); // "…at 6:30 AM pick up milk": that AM isn't "I am"
    const afterTime = ampm || /^\d{1,2}(?::\d\d)?(?:am|pm)?$/.test((w[i - 2] ?? "").toLowerCase()); // "…at 7 bring snacks"
    const afterCode = /^\d{3,}$|^\d+x\d/i.test(w[i - 2] ?? ""); // "…the gate code is 4471 pick up milk"
    const since0 = w.slice(0, i).join("").split(BR).pop()!.trim();
    const starts = (SPLIT_VERBS.has(word) || (isVerb(word) && OBJ_START.has(next) && (!/^(?:work|plan|list|time|paint|trim|water|level|tape|glue|sand|stain|tile|frame|dump|dig|price|fill|cover|match|line|judge|state)$/.test(word) || (/^(?:the|my|our|a|out|up)$/.test(next) && words(since0) >= 3 && isVerb(stripLeads(since0).text.split(" ")[0]))))) && (word !== "head" || /^(?:to|out|over|back|home|down|up)$/.test(next)); // "a new mop head"
    if (word === "order" && /^(?:before|after|by|for|on|at|to|from|in|is|was|and|or)$/.test(next)) continue;
    if (!starts || (NO_PREV.has(prev) && !ampm && !afterCode) || (!prev && !afterTime && !afterCode) || (w[i - 2] ?? "").includes(BR)) continue;
    const since = w.slice(0, i).join("").split(BR).pop()!.trim();
    const name = /^[A-Z][a-z]/.test(w[i + 2] ?? "");
    const bare = BARE_SPLIT.has(word) && !!next && !FUNC.has(next.replace(/[^a-z']/g, "")) && words(since) >= (name ? 2 : 3);
    if (!OBJ_START.has(next) && !/^\d/.test(next) && !afterTime && !bare) continue;
    if (words(since) < 2) continue;
    if (next === "it" && /^(?:was|is|has|had|costs?|says?|came|comes)$/i.test(w[i + 4] ?? "")) continue; // "about the weird charge | it was 47 dollars"
    if (/^(?:email|text|call|phone|mail|order|book|print|paint|work|plan|schedule)$/.test(word) && /^(?:on|about|from|by|with|at|in|via)$/.test(prev) && !/^(?:and\s+)?(?:turn|put|get|switch|leave|keep|log|sign|take|bring|plug|fill)\b/i.test(since)) continue; // "caught up on email"
    if (/'(?:d|ll)$/.test(prev) || /^(?:help|helping|helped)$/.test(prev)) continue; // "I'd | put the crib together", "help | move the piano"
    if (/\b(?:help|helping|helped|let)\s+(?:my\s+|the\s+)?[\w']+(?:\s+[A-Z][\w']+)?\s*$/i.test(since)) continue; // "helping Marty move a couch"
    if (/^(?:set|cut|put|hung|done)$/.test(word) && /\b(?:wants?|needs?)\s+(?:the|my|our|his|her|their|a|an|it|them|some)\s+(?:[\w'-]+\s*){0,4}$/i.test(since)) continue; // "wants the sanctuary set up"
    if (/^(?:set|cut|put|hung|done)$/.test(word) && /\b(?:get|getting|have|having)\s+(?:the|my|our|a|an|it|them|some)\s+(?:[\w'-]+\s*){0,4}$/i.test(since)) continue; // "get the guest bed set up"
    if (onlyWhen(since)) continue; // "tomorrow at 7 AM | set up a meeting": when, for what comes next
    // "…about the leak and tomorrow at 9 | call Dave": the day goes with what comes after it.
    const at = whenTail(since);
    if (at > 0) { const all = w.slice(0, i).join(""), cut = all.length - (all.length - all.lastIndexOf(since)) + at; w[0] = all.slice(0, cut) + " " + BR + all.slice(cut).trimStart(); for (let k = 1; k < i; k++) w[k] = ""; continue; }
    // "every monday take out the trash", "tomorrow morning call…": a when, not a finished thing.
    if (/^(?:and\s+)?(?:every\s+(?:other\s+)?\w+|(?:on|this|next)\s+\w+|tomorrow|today|tonight|(?:mon|tue|wed|thu|fri|sat|sun)\w*)(?:\s+(?:morning|afternoon|evening|night|at\s+\S+))?$/i.test(since)) continue;
    w[i] = BR + w[i];
  }
  return w.join("").trim();
}

/* ---------- dictation: a spoken numbered list ---------- */
/* "Hello, these are gonna be the tasks for Tuesday number one is going to be calling Chris about the leak. Number two is
   going to be emptying. The baptismal number three…" (Nov 22, his real dump). Dictation puts periods where he pauses,
   not where things end, so a spoken list is cut at "number one / number two…" (or first / second / third) and nothing
   else, and turned into the plain list the rest of the sorter reads well:
     Tuesday:
     call Chris about the leak
     empty the baptismal …                                                                                       */
const NUM_WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, for: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
const ORD_WORDS: Record<string, number> = { first: 1, firstly: 1, second: 2, secondly: 2, third: 3, thirdly: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10 };
const NUM_MARK = /\b(?:number|no\.|item|task)\s*(one|two|three|four|for|five|six|seven|eight|nine|ten|eleven|twelve|\d{1,2})\b[.:,]?|(?:^|\s)#\s?(\d{1,2})\b/gi;
const ORD_MARK = /\b(first(?:ly)?|second(?:ly)?|third(?:ly)?|fourth|fifth|sixth|seventh|eighth|ninth|tenth|lastly|finally)\b(?:\s+(?:thing|task|one|off))?[.:,]?/gi;
const GREETING = /^\s*(?:(?:hello|hi|hey|okay|ok|alright|all right|so|um+|uh+|yeah|thanks|thank you|good (?:morning|afternoon|evening)|what a (?:day|week|night|morning)|(?<=(?:hello|hi|hey|okay|ok|alright|thanks|thank you|morning|afternoon|evening)[\s,.!]+)perch)\b[\s,.!]*)+/i;
const LIST_LEAD = /^\s*[:,.\-–]?\s*(?:(?:is|'s|will be|would be|should be|is going to be|is gonna be|gonna be|going to be|is to|to be|be|it's|that's|is that|i need to|we need to|i have to|we have to|need to|is gonna|is going)\b[\s,:]*)*/i;
/* What a list's opening says, besides when and where: "these are gonna be the tasks that are needed to be done on". */
const META_WORDS = new Set("these this here are is be gonna going to the my our tasks task things thing stuff list lists to-do to-dos todo todos that needed need needs needing done do for on of and i we have got what jobs job items item gotta get should will today's tomorrow's for's want".split(" "));
const WHEN_WORDS = /\b(today|tonight|tomorrow|this (?:morning|afternoon|evening|week|weekend)|next week|(?:mon|tues|wednes|thurs|fri|satur|sun)day)\b/gi;
const TOPIC_WORDS = /\b(work|church|home|house|handyman|school|class|yard|shop)\b/i;
const TAIL_JUNK = new Set("but and also so then plus outside oh okay ok um uh of besides except".split(" "));

/** Dictation's mid-thought periods go: "emptying. The baptismal" → "emptying the baptismal" (names keep their capitals). */
function joinPauses(t: string): string {
  const bits = t.split(/\.\s+/);
  // A last few words that only lead into the next thing ("…until Saturday. But outside") are dropped.
  if (bits.length > 1) {
    const tail = bits[bits.length - 1].toLowerCase().replace(/[^a-z\s']/g, "").split(/\s+/).filter(Boolean);
    if (tail.length <= 3 && tail.every((w) => TAIL_JUNK.has(w))) bits.pop();
  }
  return bits.map((b, i) => (i === 0 ? b : b.replace(/^(\w+)/, (w) => (COMMON.has(w.toLowerCase()) || /^(?:a|an|the|all|my|our|it)$/i.test(w) ? w.toLowerCase() : w)))).join(" ");
}
/** A list's opening → a "When topic:" header line, or the words themselves when they say something more. */
function opening(t: string): string | null {
  const plain = t.replace(GREETING, "").replace(/[.,!?:]+/g, " ").replace(/\s+/g, " ").trim();
  if (!plain) return null;
  const when = [...plain.matchAll(WHEN_WORDS)].map((m) => m[1].toLowerCase()).pop() ?? null;
  const topic = plain.match(TOPIC_WORDS)?.[1]?.toLowerCase() ?? null;
  const left = plain.replace(WHEN_WORDS, " ").replace(TOPIC_WORDS, " ").toLowerCase().split(/\s+/).filter((w) => w && !META_WORDS.has(w.replace(/[^a-z'-]/g, "")));
  if (left.length > 2) return plain; // it says something of its own: keep it as a thing
  if (!when && !topic) return null;
  return [topic, when].filter(Boolean).join(" ") + ":";
}
interface Mark { at: number; end: number; n: number }
function marksIn(text: string): Mark[] {
  const nums = [...text.matchAll(NUM_MARK)].map((m) => ({ at: m.index! + (m[0].length - m[0].trimStart().length), end: m.index! + m[0].length, n: m[1] ? (NUM_WORDS[m[1].toLowerCase()] ?? Number(m[1])) : Number(m[2]) }));
  const okNums = nums.filter((m) => m.n > 0);
  // A list counts when it starts at one and keeps going (a "number 4" in passing is just a number).
  if (okNums.length >= 2 && okNums[0].n === 1 && okNums.some((m) => m.n === 2)) return okNums;
  const ords = [...text.matchAll(ORD_MARK)].map((m) => ({ at: m.index!, end: m.index! + m[0].length, n: ORD_WORDS[m[1].toLowerCase()] ?? 99 }));
  const seq = ords.filter((m, i) => i === 0 ? m.n === 1 : m.n > ords[i - 1].n);
  if (seq.length >= 3 && seq[0].n === 1 && seq[1].n === 2 && seq[2].n === 3) return seq;
  return [];
}
/** A spoken numbered list → one thing per line under its "When:" header. Anything else comes back as it was. */
export function spokenList(text: string): string {
  const marks = marksIn(text);
  if (!marks.length) return text.replace(GREETING, "");
  const out: string[] = [];
  const head = opening(text.slice(0, marks[0].at));
  let para: string[] = head ? [head] : [];
  for (let i = 0; i < marks.length; i++) {
    let body = text.slice(marks[i].end, i + 1 < marks.length ? marks[i + 1].at : text.length);
    // The numbering starts over: the last sentence before it opens a new list ("These are gonna be my work tasks…").
    const restart = i + 1 < marks.length && marks[i + 1].n === 1 && marks[i].n >= 1;
    let next: string | null = null;
    if (restart) {
      const cut = body.search(/(?:[.!?]\s+|\s)(?=(?:these|this|here|now|and)\s+(?:are|is|for)\b|(?:for|on)\s+(?:today|tonight|tomorrow|\w+day)\b)/i);
      if (cut > 0) { next = body.slice(cut).replace(/^[.!?\s]+/, ""); body = body.slice(0, cut); }
    }
    // The last one can run on into something else ("…bathrooms. Also I need to call mom").
    let after: string | null = null;
    if (i === marks.length - 1) {
      const cut = body.search(/[.!?]\s+(?=(?:also|oh|another thing|separately|and then|i also|i need|i have|i gotta|we need|after that|then)\b)/i);
      if (cut > 0) { after = body.slice(cut).replace(/^[.!?\s]+/, ""); body = body.slice(0, cut); }
    }
    const item = unGerund(joinPauses(body.replace(LIST_LEAD, "").trim()).replace(/[\s,.;:!?-]+$/, "").replace(/\s+(?:and|but|so|then|also|or)$/i, "").trim());
    if (item) para.push(item);
    if (restart) { out.push(para.join("\n")); const h = next ? opening(next) : null; para = h ? [h] : []; }
    if (after) { out.push(para.join("\n")); para = [after]; }
  }
  out.push(para.join("\n"));
  return out.filter((p) => p.trim()).join("\n\n");
}

/* ---------- dictation: talk about the list itself ---------- */
/* Dec 11, his real dump: "We are gonna go through and make sure that all this is done this is going to be my work to do list
   so everything that I need to do today for work I need to go around and make sure all the garbage are clean … Then I believe
   that is all". What he says about the list isn't a thing to do. Its day and place ("today", "for work") cover every thing,
   so they become a "work today:" header line. Only the start and the end of a paragraph are read this way. */
const WHENS = String.raw`(?:today|tonight|tomorrow|this (?:morning|afternoon|evening|weekend|week|month)|next (?:week|month)|(?:on\s+)?(?:mon|tues|wednes|thurs|fri|satur|sun)day)`;
const SAID_PLACE = String.raw`(?:(?:for|at)\s+(?:work|church|home|the house|school|the shop|the church|the office))`;
const ABOUT = String.raw`(?:\s+(?:(?:for|on)\s+)?(?:${WHENS})|\s+${SAID_PLACE})*`; // "…list for tomorrow" (Dec 14)
const INTRO: RegExp[] = [
  /^(?:hello|hi|hey|ok(?:ay)?|so|alright|all right|well|um+|uh+|yeah|right)\b(?:[\s,]+(?:perch|nest|claude|there|buddy|man))?\b[\s,.!]*/i,
  /^(?:perch|nest|claude)\b[\s,.!]+/i, // he talks to it by name
  /^(?:let'?s see|let me see|let me think|what else|where do i start|here we go|here goes|(?:it'?s )?(?:time for (?:a|my) )?brain dump(?: time)?)\b[\s,.!:]*/i,
  // "the plan for Saturday is…", "tomorrow is crazy", "things for the job tomorrow": the day for what follows
  new RegExp(String.raw`^(?:the|my|our)\s+(?:plan|schedule|list)\s+(?:for\s+)?${WHENS}\s+(?:is|looks like)\s*(?:to\s+)?[\s,.:]*`, "i"),
  new RegExp(String.raw`^${WHENS}(?:'s|\s+is|\s+looks)\s+(?:going to be\s+|gonna be\s+)?(?:(?:pretty|super|really|kind of|so|a)\s+)*(?:crazy|busy|nuts|packed|full|insane|wild|slammed|hectic|big day|long day|busy day|crazy day|full day)\b[\s,.:]*`, "i"),
  // "the to-do list for this weekend", "three things"
  new RegExp(String.raw`^(?:(?:here'?s|this is|here are|these are)\s+)?(?:the|my|our)\s+(?:[a-z]+\s+)?(?:to[- ]?do\s+)?list${ABOUT}(?:\s+(?:is|:))?[\s,.:]+(?!is\b)`, "i"),
  new RegExp(String.raw`^(?:(?:just|okay|ok|i have|i've got|there's|there are)\s+)?(?:two|three|four|five|six|a few|a couple(?: of)?|[2-9])\s+(?:quick\s+|more\s+)?things(?:\s+(?:to do|i need to do|to get done))?${ABOUT}[\s,.:]*`, "i"),
  /^(?:oh\s+)?(?:yeah|yep|yes|right)\b[\s,.!]+/i,
  // "I've got a bunch to do this week", "there's a lot going on tomorrow"
  new RegExp(String.raw`^(?:(?:i|we)(?:'ve| have)?(?: got)?|there'?s)\s+(?:so much|a (?:bunch|lot|ton|few (?:things|errands)|couple (?:of )?(?:things|errands))|lots|tons|some (?:stuff|things|errands))(?:\s+of\s+(?:stuff|things))?\s+(?:to (?:do|get done|take care of)|going on)${ABOUT}[\s,.:]*`, "i"),
  // "okay so what do I have to do today" (Dec 29): he's asking himself; the day covers the list
  new RegExp(String.raw`^what\s+(?:all\s+|else\s+)?(?:do|all do)\s+(?:i|we)\s+(?:have|need|got|gotta)\s+(?:to\s+)?(?:do|get done|going on)?${ABOUT}[\s,.?:]*`, "i"),
  // "we are gonna go through and make sure that all this is done", "let's go over the list"
  new RegExp(String.raw`^(?:let'?s|let me|(?:we|i)(?:'re| are|'m| am|'ll| will)?\s+(?:gonna|going to|about to))\s+go\s+(?:through|over)\s+(?:(?:and|to)\s+make sure(?:\s+that)?\s+(?:all\s+(?:of\s+)?)?(?:this|that|everything|it all)(?:\s+(?:stuff|list))?(?:\s+(?:is|gets|are)\s+(?:done|finished|handled|taken care of))?|(?:my|the|our|this)\s+(?:list|tasks|to[- ]?dos?|day|stuff))${ABOUT}\b[\s,.]*`, "i"),
  // "make sure all this is done"
  /^(?:(?:and|so)\s+)?(?:make sure(?:\s+that)?\s+)?(?:all\s+(?:of\s+)?)?(?:this|that|everything|it all)\s+(?:is|gets)\s+(?:done|finished)\b[\s,.]*/i,
  // "this is going to be my work to do list", "these are my tasks for tomorrow"
  new RegExp(String.raw`^(?:(?:and|so)\s+)?(?:this|these|here|that)(?:\s+is|\s+are|'s|'re)?\s+(?:(?:going to|gonna)\s+be\s+|will be\s+)?(?:my|our|the)\s+(?:[a-z']+\s+){0,3}?(?:to[- ]?do(?:s|\s+list)?|list|tasks?|jobs?|things(?:\s+to\s+do)?|plan)${ABOUT}\b[\s,.:]*`, "i"),
  // "so everything that I need to do today for work", "here's what I have to get done tomorrow"
  new RegExp(String.raw`^(?:(?:and|so)\s+)?(?:(?:here'?s|here is|this is)\s+)?(?:everything|all the (?:stuff|things)|what|the (?:stuff|things))\s+(?:that\s+)?(?:i|we)\s+(?:need|have|gotta|got|want)\s+to\s+(?:do|get done)${ABOUT}(?:\s+(?:is|are))?\b[\s,.:]*`, "i"),
  // "tomorrow for home I need to…", "for work today, I need to…": the day and place, said before the first thing.
  new RegExp(String.raw`^(?:${WHENS}|${SAID_PLACE})${ABOUT}[\s,.:]*(?=(?:i|we)\s+(?:need|have|gotta|got|should|must|want|will|'ll)\b|(?:i|we)'(?:ve|ll)\s|(?:i'?m|i am|we'?re|we are)\s+(?:gonna|going to)\b)`, "i"),
  // "Today make the sausages. Wrap the gift. Next we will…" (Dec 14): a day said first, then a thing to do, covers the list.
  new RegExp(String.raw`^(?:${WHENS})${ABOUT}[\s,.:]+(?=(?:first\s+)?(?:${VERB_RE})\b)`, "i"),
];
const OUTRO: RegExp[] = [
  /[\s,.]*(?:(?:and|then|so|okay|ok|um+|uh+)\s+)*(?:i\s+)?(?:believe|think|guess|figure)?\s*(?:that(?:'s|\s+is|\s+should be|\s+will be|\s+was)|this(?:'s|\s+is)|it(?:'s|\s+is))\s+(?:all|it|everything|about it|the list|all of it)(?:\s+(?:i've got|i got|i have|for (?:now|today|tonight|tomorrow)))?[\s.!]*$/i,
  /[\s,.]*(?:(?:and|then|so)\s+)?(?:nothing else|end of (?:the )?list|the end|amen|done)[\s.!]*$/i,
];
const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const WHEN_RE = new RegExp(`next \\w+day|${WHENS}`, "gi");
const PLACE_RE = /\b(?:for|at)\s+(?:the\s+)?(work|church|home|house|school|shop|office)\b/i;
export function frame(text: string): string {
  return text.split(/(\n[ \t]*\n)/).map((para) => {
    if (/^\s*$/.test(para)) return para;
    let body = para.trim(), said = "";
    for (let hit = true; hit;) {
      hit = false;
      for (const re of INTRO) {
        const m = body.match(re);
        // "Tuesday I've got class at 6", said on a Tuesday: next week's. ("These are my tasks for Tuesday" is today's list.)
        const w = m?.[0].trim() && /^(?:on\s+)?(\w+day)\b/i.exec(m[0].trim());
        if (m && m[0].trim() && m[0].length < body.length) { said += " " + (w && new RegExp(`^${WEEKDAYS[new Date(C.today() + "T12:00:00Z").getUTCDay()]}$`, "i").test(w[1]) ? `next ${w[1]}` : m[0]); body = body.slice(m[0].length); hit = true; }
      }
    }
    for (let hit = true; hit;) {
      hit = false;
      for (const re of OUTRO) {
        const m = body.match(re);
        if (m && m[0].trim() && m.index! > 0) { body = body.slice(0, m.index); hit = true; }
      }
    }
    body = body.trim();
    if (!body) return para;
    const when = [...said.matchAll(WHEN_RE)].map((m) => m[0].replace(/^on\s+/i, "").toLowerCase()).pop() ?? "";
    const place = said.match(PLACE_RE)?.[1]?.toLowerCase() ?? "";
    const head = [place, when].filter(Boolean).join(" ");
    if (body === para.trim()) return para;
    return (head ? head + ":\n" : "") + body;
  }).join("");
}

const MEANS = /^(?:(?:and|so)\s+)*(?:that|which|this)\s+means\s+(?:that\s+)?/i; // "so that means start filling it Saturday"
const LEAD_DAY = /^(?:on\s+|this\s+|next\s+)?(?:mon|tues|tue|wednes|wed|thurs|thu|fri|satur|sat|sun)(?:day)?\b,?\s*|^(?:tomorrow|today|tonight|this (?:morning|afternoon|evening|weekend)|next week)\b,?\s*/i;
/* "Backyard: …", never the colon in a time: "Bible study at 6:30" was cut into "Bible study at 6" and "30" (Dec 29). */
const HEADER_COLON = /^\s*((?:[^:,.]|(?<=\d):(?=\d\d)){2,48}?)\s*(?:(?<!\d):|:(?!\d\d)|\s[-–—]\s)\s*(.*)$/;
const HEADER_FOR = /^(?:as for|for|on|with|about|re|regarding|over at)\s+(?:the\s+)?([^,]{2,40}?)\s*,\s*(.+)$/i;

/** Dictation puts a period where he pauses: "Then empty. The baptismal" → "Then empty the baptismal". */
const PAUSE = /\b([A-Za-z]+)\.\s+(The|A|An|All|My|Our|Their|His|Her|Those|These|That|This|Every|Each)\b/g;
const joinVerbPauses = (t: string) => t.replace(PAUSE, (m, w: string, d: string) => (isVerb(w) || unGerund(w) !== w ? `${w} ${d.toLowerCase()}` : m));

/* "Staff meeting Monday and Wednesday at 9" is two of them (Dec 30: it was one, called "Staff meeting and Wednesday"). The days are held
   together with DAYS while the text is cut, then each gets its own. Not "every Monday and Wednesday", and not a second day that starts
   something new: "call Dave Monday and tomorrow I need to…". */
/** A few ways he puts things, made plain before the text is cut (Dec 30). */
const saidPlain = (t: string) => t
  // "can you add X and Y to my list": the list is where all of this goes
  .replace(/\b(?:(?:hey|hi|ok(?:ay)?)\s+)?(?:(?:perch|please)\s+)?(?:(?:can|could|would|will)\s+you\s+)?(?:please\s+)?(?:add|put)\s+((?:(?!\b(?:add|put)\b)[^.;!?\n]){4,160}?)\s+(?:to|on)\s+(?:my|the)\s+(?:to-?\s?do\s+)?list\b(?!\s+(?:for|of)\b)/gi, (m, x: string) => (isVerb(x.trim().split(/\s+/)[0]) ? x : m))
  // "but for tomorrow I just need to…"
  .replace(/\b(?:and|but|then)\s+before\s+that\s*,?\s+(?=(?:i|we)\b)/gi, "and then ")
  .replace(new RegExp(String.raw`(?<!\b(?:things|stuff|list|plans?|tasks|everything|to-?\s?dos?|what|need)\s)\bfor\s+(${D1})\s+(?=(?:i|we)(?:'ll|\s+(?:just\s+|only\s+|really\s+)?(?:need|have|want|gotta|should|got|will))\b)`, "gi"), "$1 ")
  // "a meeting at 9 and another one at 11"
  .replace(/\b(?:a|an|my)\s+((?:[a-z]+\s+)?(?:meeting|appointment|class|call|estimate|interview|lesson|walkthrough|job|visit|service|practice|rehearsal))\s+(at\s+\d{1,2}(?::\d\d)?(?:\s?[ap]\.?m\.?)?(?:\s+(?:with|at|for|in)\s+[\w' ]{2,24}?)?)\s+and\s+(?:then\s+)?another(?:\s+one)?\s+(?=(?:at|with|on)\s)/gi, "a $1 $2 and a $1 ")
  // "pay the Verizon bill today and the car payment on the 3rd": one doing, two days
  .replace(new RegExp(String.raw`(^|[.;!?\n]\s*|\b(?:and|then|to|so)\s+)((?:${VERB_RE})\b)(\s+(?:(?!\b(?:and|then|to)\b)[\w'$]+\s+){1,6}?(?:on\s+|by\s+)?(?:${DAY_WORD}))\s+and\s+((?:the|my|our|his|her)\s+(?:(?!\b(?:and|then|is|are|was|needs?|has)\b)[\w']+\s+){1,4}?(?:on\s+|by\s+)(?:${DAY_WORD}))(?=\s*(?:$|[,.;!?\n]|(?:and|so|but|then)\b))`, "gi"), "$1$2$3 and $2 $4");
/** "I've got two estimates this week, one for the Garcias Thursday at 4 and one for the Millers Friday at 10": each is its own. */
const TWO_OF = /\b(?:(?:i|we)(?:'ve\s+got|\s+have(?:\s+got)?|\s+got)|there(?:'s|\s+are))\s+(?:two|three|2|3|a\s+couple(?:\s+of)?)\s+([a-z]+(?:\s+[a-z]+)?s)\b(?:\s+to\s+(?:do|write|make|get\s+to|go\s+to))?(?:\s+(?:this\s+week(?:end)?|today|tomorrow|coming\s+up))?\s*[,:]?\s+(?:and\s+)?one(?:'s|\s+is)?\s+((?:for|with|at|on|in)\s[^.;!?\n]+?)\s*,?\s+(?:and|then)\s+(?:then\s+)?(?:one|another(?:\s+one)?|the\s+other(?:\s+one)?)(?:'s|\s+is)?\s+((?:for|with|at|on|in)\s[^.;!?\n]+?)(?:\s+and\s+(?:one|another(?:\s+one)?)\s+((?:for|with|at|on|in)\s[^.;!?\n]+?))?(?=$|[.;!?\n]|\s+(?:and|so|but|then)\s+(?:i|we|i'm|i've|then|also|abby|the|my)\b)/gi;
const DAYS = "⁺";
const D1 = String.raw`(?:(?:this |next )?(?:mon|tues|wednes|thurs|fri|satur|sun)day|today|tonight|tomorrow)(?: morning| afternoon| evening| night)?`;
/** What can come after the last day of a list: the end, a joining word, or the hour and then the end. */
const DAY_END = String.raw`(?:$|[,.;!?\n]|(?:and|so|but|then|also|because|cuz|plus|or)\b)`, AT_HOUR = String.raw`(?:at|from|around|by)\s+(?:\d{1,2}(?::\d\d)?(?:\s*[ap]\.?m\.?)?|noon)(?:\s*(?:to|till|until|-|–)\s*\d{1,2}(?::\d\d)?(?:\s*[ap]\.?m\.?)?)?`;
const DAY_LIST = new RegExp(String.raw`(?<!\b(?:every|each|between|from|or|to)\s)(?<!day,?\s)(?<!day,?\sand\s)\b${D1}(?:(?:\s*,\s*(?:and\s+)?|\s+and\s+)(?:on\s+)?${D1}){1,4}\b(?!'s|\s+(?:to|through|thru)\b)(?=\s*(?:${DAY_END}|(?:this|next)\s+week\s*${DAY_END}|${AT_HOUR}\s*(?:${DAY_END}|(?:at|in|with|for|on)\s)))`, "gi");
const BOTH_DAYS = /\b(?:off|closed|work(?:ing)?|swap|switch|trade|skip|cancel)\b[^,.;\n]{0,24}$/i; // days off and skips are heard with all their days (lib/everyday.ts)
const EITHER_DAY = new RegExp(String.raw`\b(?:some ?time\s+)?(?:(?:on\s+)?(${D1})\s+or\s+(?:on\s+)?(${D1})|between\s+(${D1})\s+and\s+(${D1}))\b`, "gi");
/** "Call the plumber Monday or Tuesday": by Tuesday. A plan keeps the first, and says the other: "Lunch with Marty (or Friday)". */
const either = (m: string, a: string | undefined, b: string | undefined, c: string | undefined, d: string | undefined, at: number, all: string): string => {
  if (BOTH_DAYS.test(all.slice(0, at)) || /^\s+(?:whichever|depending|if|unless|off)\b/i.test(all.slice(at + m.length))) return m; // "I don't work Monday or Tuesday" is both
  const before = all.slice(0, at), to = before.split(/\b(?:and|then|so|to|i'll|we'll|gotta|should|also)\s+|[.,;\n]\s*/i).pop()!.trim(), [, last] = inOrder([(a ?? c)!, (b ?? d)!], C.today());
  return c || isVerb(to.split(/\s+/)[0]) ? `by ${last}` : m.replace(/\s+or\s+(?:on\s+)?(\S.*)$/i, " (or $1)");
};
const heldDays = (t: string) => t
  .replace(EITHER_DAY, either)
  .replace(DAY_LIST, (m, at: number, all: string) => (BOTH_DAYS.test(all.slice(0, at)) || new Set(m.toLowerCase().match(new RegExp(D1, "gi"))).size < m.match(new RegExp(D1, "gi"))!.length || /^\s+off\b/i.test(all.slice(at + m.length)) ? m : m.replace(/\s*,\s*(?:and\s+)?(?:on\s+)?|\s+and\s+(?:on\s+)?/gi, DAYS)));
/** One piece for each of its days. */
const eachOfDays = (x: Piece): Piece[] => {
  const m = x.header ? null : new RegExp(`^(.*?)\\b(${D1}(?:${DAYS}${D1})+)(.*)$`, "is").exec(x.text); if (!m) return [x];
  return inOrder(m[2].split(DAYS), C.today()).map((d, n) => ({ ...x, text: `${m[1]}${d}${m[3]}`, ...(n ? { linked: false, first: false, fresh: false } : {}) }));
};
/** A typed list. Its lines stand on their own, unless a line over them says what they're about: "Backyard:" (Dec 30: with dashes, the heading was lost). */
function listLines(t: string): string {
  const DASH = /^[ \t]*(?:[-•*·]|\d+[.)])\s+/, out: string[] = [], lines = t.split("\n"); let under = false;
  lines.forEach((l, n) => {
    if (DASH.test(l)) { out.push((under ? "" : "\n") + l.replace(DASH, "")); return; }
    const x = l.trim();
    if (!x) { if (under && DASH.test(lines[n + 1] ?? "") && !DASH.test(lines[n - 1] ?? "")) return; under = false; out.push(l); return; }
    under = /:$/.test(x) || (/^\S+(?:\s+\S+){0,3}$/.test(x) && !/[.!?,;]$/.test(x) && !isVerb(x.split(/\s+/)[0]) && DASH.test(lines[n + 1] ?? "")); out.push(under && !/:$/.test(x) ? `${x}:` : l);
  });
  return out.join("\n");
}
function split(text: string): Piece[] {
  // Dictation fixes first (Dec 14): "Wright first Corinthians 1013" → "Write 1 Corinthians 10:13".
  // Then his days and times, however he says them (Dec 29): "at half past six in the morning" → "at 6:30 AM" (lib/hear.ts).
  const verses = fixDictation(straight(text || "").replace(/\r/g, "").replace(/\b(?:at some point|sometime|some time)\s+(?=(?:this|next)\s+(?:week|weekend|month)|tomorrow|today|in\s|before\s|by\s)/gi, "")).replace(new RegExp(`\\b(${BOOKS} \\d{1,3}):(\\d{1,3})\\b`, "gi"), "$1" + COLON + "$2"); // a verse, never "Monday 6:30"
  let t0 = frame(spokenList(joinVerbPauses(hearAll(verses, C.today()))));
  t0 = saidPlain(t0).replace(TWO_OF, (_m, what: string, a: string, b: string, c?: string) => { const x = what.replace(/(ch|sh|ss|x)es$/i, "$1").replace(/s$/i, ""); return [a, b, c].filter(Boolean).map((y) => `${x} ${y!.trim()}`).join(" and "); });
  // "1. finish trim 2. paint 3. send invoice" — numbers only count as a list when they go 1, 2…
  if (/(?:^|\s)1[.)]\s/.test(t0) && /\s2[.)]\s/.test(t0)) t0 = t0.replace(/(^|\s)\d{1,2}[.)]\s+(?=[a-z])/gi, "\n");
  t0 = t0.replace(/\bfirst\s+thing\s+(?:tomorrow(?:\s+morning)?|in\s+the\s+morning|tmrw)\b/gi, (_m, at: number, all: string) => (/(?:day|tomorrow|every|each)\s*$/i.test(all.slice(0, at)) ? "in the morning" : "tomorrow morning"));
  const t = heldDays(listLines(t0))
    .replace(ABBR, (_m, a: string) => a + DOT)
    .replace(C.FILLER, " ")
    .replace(/[ \t]+/g, " ");
  const out: Piece[] = [];
  let sent = 0;
  const paras = t.replace(/\b(?:every|each)\s+(?:(?:sun|mon|tues|wednes|thurs|fri|satur)day,?\s+(?:and\s+)?){1,6}(?:sun|mon|tues|wednes|thurs|fri|satur)day\b/gi, (m) => m.replace(/,/g, COMMA)).split(/\n[ \t]*\n/);
  paras.forEach((para, pi) => {
    for (let sentence of para.split(/[!?;\n]+\s*|\.(?=\s|$)\s*/)) {
      sentence = sentence.trim();
      if (!sentence) continue;
      sent++;
      sentence = sentence.replace(/^(?:(?:so|and|okay|ok)\s+)*what (?:i'?m|i am|we'?re|we are) thinking (?:for|about|with|on)\s+(?:the\s+)?(.{2,30}?)\s+is\s+(?:to\s+)?/i, "for the $1, "); // "what I'm thinking for the backyard is…"
      // "Backyard: …", "Jon Wolfe - …", "Tomorrow: …"
      const hc = sentence.match(HEADER_COLON);
      if (hc && words(hc[1]) <= 6 && !isVerb(hc[1].split(/\s+/)[0])) { out.push({ text: "", header: hc[1].trim(), linked: false, para: pi, sent, first: true }); sentence = hc[2]; }
      // "For the Jon Wolfe project, …"
      const hf = sentence.match(HEADER_FOR);
      if (hf && words(hf[1]) <= 5 && !isVerb(hf[1].split(/\s+/)[0]) && !/^(?:me|you|him|her|us|them|it)$/i.test(hf[1])) { out.push({ text: "", header: hf[1].trim(), linked: false, para: pi, sent, first: true }); sentence = hf[2]; }
      if (!sentence.trim()) continue;
      let first = true;
      const CONNECT_KEEP = new RegExp("(" + CONNECT.source + ")", "i");
      const bits = breakRunOn(sentence).split(CONNECT_KEEP);
      for (let bi = 0; bi < bits.length; bi += 2) {
        const sep = (bi > 0 && bits[bi - 1] || "").trim(), sepLinked = LINK_WORD.test(sep), sepFresh = FRESH.test(sep), sepAfter = /^after that$/i.test(sep);
        for (const [ci, clause] of bits[bi].split(BR).flatMap((c, k) => splitAndPlan(k === 0 ? c : c.trim())).flatMap((c) => splitAndVerb(c).map((x, k) => (k ? JOINED + x : x))).flatMap((c) => splitAndPlan(c)).entries()) {
          // Talking runs things together with commas: split on every comma, then glue list items back on
          // ("out of milk, eggs, and diapers" stays one shopping list; "call mom, dad and grandma" stays one call).
          let cur = "", curLinked = sepLinked && ci === 0; // "then" belongs to the first thing after it, not to all that follow
          const push = () => { if (cur.trim()) { out.push({ text: cur, linked: curLinked || LINKED_START.test(cur.trim()), para: pi, sent, first, fresh: (sepFresh && ci === 0) || /^(?:oh|also|plus)\b/i.test(cur.trim()), so: /^so\b/i.test(cur.trim()), after: (sepAfter && ci === 0) || /^(?:(?:and|then)\s+)*after(?:wards?| that)\b|\b(?:after(?:wards?)?|while (?:i'm|we're) (?:there|at it|out)|on the way(?: (?:home|back|there))?)[.\s]*$/i.test(cur.trim()), joined }); first = false; } };
          const joined = clause.startsWith(JOINED);
          for (const raw of clause.replace(JOINED, "").split(/\s*,\s*/)) {
            const part = raw.trim();
            if (!part) continue;
            const item = part.replace(/^(?:and|&)\s+/i, "");
            const plain = cur && !VERB_START.test(item) && !LINKED_START.test(item) && !C.LEADS.some((l) => item.toLowerCase().startsWith(l + " "));
            const curCore = cur.replace(/^(?:and|so|also|then|plus)\s+/i, "");
            if (plain && words(item) <= 4 && isShopList(curCore) && isShop(item)) cur += ", " + item;
            else if (plain && words(item) <= 6 && VERB_START.test(curCore) && / and /i.test(" " + part + " ") && !SHOP_LEAD.test(item) && !SHOP_WORDS.test(item) && !C.MATERIAL_WORDS.test(item)) cur += ", " + part;
            else if (plain && words(item) <= 6 && /^(?:pick up|get|grab|buy|order|bring|need)\b/i.test(curCore) && /^(?:a|an|some|the|\d+|more)\b/i.test(item)) cur += ", " + part;
            else { if (cur) { push(); curLinked = false; } cur = part; }
          }
          push();
        }
      }
    }
  });
  // "vacuum the lobby tomorrow at 7 | I've got coffee with Aaron": the coffee is what's tomorrow at 7 (Dec 29).
  settleAll(out);
  for (let i = out.length - 1; i >= 0; i--) if (out[i].text.includes(DAYS)) out.splice(i, 1, ...eachOfDays(out[i]));
  // With each time where it belongs, two plans that were stuck together come apart: "…at noon and tomorrow at 6:30 I'm meeting Aaron".
  for (let i = 0; i < out.length; i++) if (!out[i].header) { const [head, ...rest] = splitAndPlan(out[i].text); if (rest.length) { out[i].text = head; out.splice(i + 1, 0, ...rest.map((text) => ({ ...out[i], text, linked: false, first: false, fresh: false }))); } }
  // A piece that's only how he started ("I'm gonna", "we will", "remind me to") belongs to what comes next (Dec 14).
  for (let i = out.length - 2; i >= 0; i--) {
    const a = out[i], b = out[i + 1];
    if (!a.header && !b.header && a.para === b.para && LEAD_ONLY.test(a.text.replace(/[,.\s]+$/, ""))) { b.text = a.text.replace(/[,.\s]+$/, "") + " " + b.text; b.first = a.first; out.splice(i, 1); }
  }
  return out.map((x) => ({ ...x, text: x.text.replace(new RegExp(COMMA, "g"), ",").replace(new RegExp(DOT, "g"), ".").replace(new RegExp(COLON, "g"), ":").replace(/^[,\s]+|[,\s]+$/g, "").replace(/(?:\s+(?:and|so|then|also|but|or|oh|plus))+$/i, "").trim() }))
    .filter((x) => x.header || (x.text.length > 1 && !/^(?:please|thanks?(?: you)?|ok(?:ay)?|yeah|yep|yes|um+|uh+|hmm+|and|also|so|then|oh)$/i.test(x.text)));
}

/* ---------- 2. leads, fillers, reasons ---------- */

/* How people actually talk: "I'm going to need to…", "I'm gonna have to…", "remind me to…". */
const GOING = new RegExp(String.raw`^(?:i'?m|i am|we'?re|we are)\s+(?:going to|gonna)\s+(?=(?:need|have|${VERB_RE})\b)`, "i");
const GOING_PLACE = /^(?:i'?m|i am|we'?re|we are)\s+(?:going to|gonna)\s+(?:go\s+to\s+|go\s+)?/i;
const EXTRA_LEADS = ["remind me to", "don't let me forget to", "need to remember to", "i should probably", "i probably need to", "i probably should",
  "i think i need to", "i think we need to", "i guess i need to", "i still have to", "i also have to", "we also need to", "i've gotta", "we gotta",
  "i have got to", "i'll have to", "we'll have to", "i'll need to", "i need to go ahead and", "go ahead and", "try to", "i want to", "we want to",
  "i need", "we need to go", "first", "and",
  // Dec 14, his words: "first we will wake up and check the meat… then we will… at some point we will need to…"
  "then we will", "then we'll", "then i will", "then i'll", "and then", "then", "next we will", "next", "after that", "at some point",
  "we will need to", "we'll need to", "i will need to", "we will", "we'll", "i will", "i'll", "we can", "i can",
  "wake up and", "get up and", "first thing in the morning", "first thing", "in the morning",
  "secondly", "second", "thirdly", "third", "fourth", "fifth", "sixth", "and lastly", "lastly", "and finally", "finally", "firstly",
  "go around and", "go through and", "go over and", "go and", "come and", "try and", "run around and", "walk around and", "head over and", "swing by and", "stop by and"];
const LEAD_RES = [...EXTRA_LEADS, ...C.LEADS].sort((a, b) => b.length - a.length)
  .map((l) => ({ l, re: new RegExp("^" + l.replace(/'/g, "'?") + "\\b(?!'t)[,]?\\s*", "i") }));

function stripLeads(p: string): { text: string; action: boolean } {
  let action = false, changed = true;
  if (GOING.test(p)) { p = p.replace(GOING, ""); action = true; }
  else if (GOING_PLACE.test(p)) { p = p.replace(GOING_PLACE, "go to "); action = true; }
  while (changed) {
    changed = false;
    for (const { l, re } of LEAD_RES) {
      // "I need milk" keeps its "need" for the shopping check below.
      if (l === "i need" && !/^i need\s+(?:to|a|an|some|more|the)\b/i.test(p)) continue;
      if (re.test(p)) { p = p.replace(re, ""); changed = true; if (!NEUTRAL.has(l)) action = true; }
    }
  }
  return { text: p.replace(/^(?:to|i)\s+/i, "").replace(/[,\s]+$/, "").trim(), action };
}

const FILL_MID = /\b(?:just|really|actually|basically|definitely|literally|kind of|sort of|you know|i mean|honestly|somehow|real quick|quickly|asap|probably|sometime|at some point|ok so|okay so)\b\s*/gi;
const PHRASES: [RegExp, string][] = [
  [/\s+to remind (?:them|him|her|everyone|people)\s+(?=about|of)\b/i, " "],
  [/\bcheck in\b/gi, "check-in"],
  [/^figure out what to do (?:about|with)\s+/i, "sort out "],
  [/^(?:get in touch with|reach out to|touch base with)\s+/i, "contact "],
  [/^make (?:an|the) appointment (?:for|with)\s+/i, "book "],
  [/^take care of\s+/i, "handle "],
  [/^get (?:a|the) hold of\s+/i, "contact "],
  [/^get (?:the|a)\s+(.+?)\s+(?:fixed|done|finished|sorted)\b/i, "finish the $1"],
  [/\s+as well as\s+/gi, " and "],
];
/* "make sure all the garbage are clean" → "Clean all the garbage"; any other "make sure that…" keeps its words, minus "that". */
const STATE_VERB: Record<string, string> = { clean: "clean", cleaned: "clean", empty: "empty", emptied: "empty", stocked: "stock", restocked: "restock",
  swept: "sweep", mopped: "mop", vacuumed: "vacuum", locked: "lock", unlocked: "unlock", "set up": "set up", "taken out": "take out", "wiped down": "wipe down",
  "picked up": "pick up", "put away": "put away", filled: "fill", refilled: "refill", charged: "charge", washed: "wash", "turned off": "turn off", "turned on": "turn on" };
const MAKE_SURE = new RegExp(String.raw`^make sure\s+(?:that\s+)?(.{2,60}?)\s+(?:is|are|gets|get|got)\s+(?:all\s+)?(${Object.keys(STATE_VERB).sort((a, b) => b.length - a.length).join("|")})$`, "i");
export function makeSure(t: string): string {
  const m = t.match(MAKE_SURE);
  if (m) return STATE_VERB[m[2].toLowerCase()] + " " + m[1];
  return t.replace(/^(make sure)\s+that\s+/i, "$1 ");
}
/* Talking to the app instead of about the task: "add a simple task for fixing the outlet" → "Fix the outlet". */
const META_TASK = /^(?:please\s+)?(?:(?:add|make|create|set|put|write)(?:\s+(?:down|up|me))?\s+(?:a|an)?\s*(?:simple|quick|new|little|small)?\s*(?:task|to-?do|reminder|note)(?:\s+item)?\s+(?:for|to|that|about|on)\s+|(?:put|write)\s+down\s+(?:that|to)\s+|note to self:?\s+|add to (?:my|the) (?:list|to-?do list)\s+(?:to\s+)?)(?:i\s+(?:need|have|gotta|got)\s+to\s+|we\s+(?:need|have)\s+to\s+)?/i;
function metaTask(t: string): string {
  if (!META_TASK.test(t)) return t;
  let rest = t.replace(META_TASK, "");
  // "fixing the outlet" → "fix the outlet"
  const m = rest.match(/^([a-z]+?)ing\b/i);
  if (m) {
    const stem = m[1].toLowerCase();
    const v = [stem, stem + "e", stem.replace(/(.)\1$/, "$1")].find((c) => VERBS.has(c));
    if (v) rest = v + rest.slice(m[0].length);
  }
  return rest.trim() ? rest : t;
}
/* Why and when-if words: they matter, but in the notes, not the title. */
const REASON = /\s+(?:because|cause|'cause|cuz|since|so that|so i can|so we can|so he can|so she can|so they can|so it can|in order to|that way|which|otherwise|just in case|in case)\b/i;
/* "Coffee with Mark to go over the deck": for a meetup, the purpose is notes. */
const MEETUP = /\b(?:coffee|lunch|breakfast|dinner|drinks|meet|meeting|starbucks|dutch bros)\b/i;
const PURPOSE = /\s+to\s+(?:go over|talk about|talk through|talk|discuss|catch up|plan|review|look at|figure out)\b/i;
/** "…after those are smoking", "…after the meat is ground" (Dec 14): when, not what. */
const AFTER_COND = /\s+after\s+(?:those|these|that|this|it|they|we|i|the\s+\w+(?:\s+\w+)?)\s+(?:are|is|'re|'s|get|gets|have|has|were|was|finish|finishes|done)\b/i;
const COND = /\s+(?:once|as soon as|whenever|if|unless|until|when)\s+(?!(?:mon|tue|wed|thu|fri|sat|sun)\w*\b|tomorrow\b|today\b|tonight\b|next\b|lunch\b|dinner\b|breakfast\b|\u0001)/i;
const BREAKS = new Set(["at", "in", "on", "for", "with", "from", "to", "about", "under", "near", "by", "so", "and", "while", "during", "over", "into", "before", "after"]);
const PARTICLES = new Set(["up", "off", "out", "down", "back", "over", "in", "away", "together", "through"]);
const PREPS = new Set(["to", "from", "at", "on", "for", "with", "in", "by", "about", "into", "under", "near", "over", "before", "after", "of"]);

/** The thing a task acts on: "Pick up the trim boards from Home Depot" → "the trim boards". */
function objectOf(title: string): string | null {
  const w = title.split(/\s+/);
  if (!isVerb(w[0])) return null;
  let i = 1;
  while (w[i]?.toLowerCase() === "and" && isVerb(w[i + 1])) i += 2;
  if (PARTICLES.has(w[i]?.toLowerCase() ?? "")) i++;
  if (/^(?:go|come)$/i.test(w[0]) && isVerb(w[i])) return objectOf(w.slice(i).join(" ")); // "go look at it"
  const obj: string[] = [];
  for (; i < w.length && !PREPS.has(w[i].toLowerCase()); i++) obj.push(w[i]);
  const o = obj.join(" ").trim().replace(/\s+(?:together|up|down|off|out|away|back|on)$/i, "");
  if (!o || /^(?:what|who|how|if|whether|where|when|why)/i.test(o) || /^(?:it|them|that|this|those|these|him|her|me|us|everything|stuff|things|first|again|now|later|today|tomorrow|too|also|early|back)$/i.test(o) || words(o) > 5 || isVerb(o.split(" ")[0])) return null;
  return o;
}

/** "Cut and install them" → "Cut and install the trim boards"; "go look at it" → "go look at the deck stain". */
function resolveIt(title: string, last: string | null): string {
  if (!last) return title;
  const some = title.match(/^(\w+)\s+(one|two|three|four|five|six|a few|a couple|some|\d+)\s+(?:more\s+)?of\s+(?:them|those|these)\b(.*)$/i); // "order two of them"
  if (some && isVerb(some[1])) { const n = last.replace(/^(?:the|my|our|a|an)\s+/i, ""); return `${some[1]} ${some[2]} ${some[2].toLowerCase() === "one" || /s$/.test(n) ? n : `${n}s`}${some[3]}`; }
  const w = title.split(/\s+/);
  if (!isVerb(w[0])) return title;
  for (let i = 1; i < w.length; i++) {
    if (!/^(?:it|them)$/i.test(w[i]) && !(/^that$/i.test(w[i]) && i === w.length - 1)) continue;
    if (/^(?:a|an|the|some|my|our)$/i.test(w[i + 1] ?? "")) return title; // "give them a price": them = people
    if (/^(?:remind|tell|ask|call|text|email|give|send|show|pay|thank|help|let|meet|invite|pick|drop)$/i.test(w[i - 1])) return title; // "remind them", "call them"
    w[i] = last;
    return w.join(" ");
  }
  return title;
}

/** Long titles stop at a natural break; the whole thing stays in the notes. */
function shorten(title: string, max = 9): { title: string; cut: boolean } {
  const w = title.split(/\s+/);
  if (w.length <= max) return { title, cut: false };
  let at = -1;
  // "to go", "to call": an infinitive belongs to the thing, it isn't a place to cut.
  for (let i = 4; i <= max && i < w.length; i++) if (BREAKS.has(w[i].toLowerCase()) && !(w[i].toLowerCase() === "to" && isVerb(w[i + 1]))) at = i;
  if (at < 0) for (let i = max + 1; i <= max + 2 && i < w.length; i++) if (BREAKS.has(w[i].toLowerCase()) && !(w[i].toLowerCase() === "to" && isVerb(w[i + 1]))) { at = i; break; }
  // Nowhere good to cut and only a little over: keep it whole rather than cut mid-thought.
  if (at < 0 && w.length <= max + 3) return { title, cut: false };
  if (w.length <= max + 2 && w.length - at <= 3) return { title, cut: false }; // "…a gate | to the fence": two words saved, the point lost
  const keep = at > 0 ? w.slice(0, at) : w.slice(0, max);
  while (keep.length > 3 && /^(?:the|a|an|and|of|my|our|to)$/i.test(keep[keep.length - 1])) keep.pop();
  return { title: keep.join(" "), cut: true };
}

/* ---------- names ---------- */

const FIRST_NAMES = new Set(`aaron abby abigail adam alex alexis alicia allison amanda amber amy andrea andrew andy angela anna anne anthony ashley austin barb barbara ben
benjamin beth bethany billy bob bobby brad bradley brandon brenda brian brittany brooke bruce bryan caleb cameron carl carla carlos carol caroline
carrie casey cathy chad charles charlie chelsea cheryl chris christian christina christine christopher cindy claire clint cody colin connor courtney
craig crystal curtis cynthia dad dale dan dana daniel danielle danny darren dave david deb debbie deborah denise dennis derek diana diane dominic
donald donna doug douglas dustin dylan eddie edward elijah elizabeth ellie emily emma eric erica erin ethan eva evan frank gabe gabriel gail gary
gavin gayle george grandma grandpa greg gregory hailey haley hannah heather helen henry hunter ian isaac isabella jackie jacob jake james jamie jane
janet jared jason jay jeff jeffrey jen jenna jennifer jenny jeremy jerry jesse jessica jill jim jimmy joanna jodi joe joel john johnny jon jonathan
jordan jose joseph josh joshua judy julia julie justin karen kate katie kathy katherine kayla keith kelly ken kendra kenny kevin kimberly kirk
kristen kristin kyle larry laura lauren leah leo linda lisa liz logan lori lucas luke lynn madison mandy marc marcus maria martha martin mary matt
matthew megan melanie melissa michael michelle mike mitch molly mom monica morgan nancy natalie nate nathan nicholas nick nicole noah olivia owen pam
patrick paul peggy pete peter phil phillip rachel randy raydeane rebecca renee richard rick rischa robert roger ron ronald ross russ ruth ryan sam
samantha samuel sandra sara sarah scott sean seth shane shannon sharon shawn sheila shelby sherry sophia stacy stephanie stephen steve steven susan
tammy tanner tara taylor ted teresa terry tiffany tim timothy tina todd tom tommy tony tracy travis trevor tyler valerie vanessa victoria vince wayne
wendy wesley william zach zachary`.split(/\s+/));
const NOT_NAMES = new Set(["the", "a", "an", "my", "our", "his", "her", "their", "him", "them", "back", "about", "up", "in", "out", "someone", "everyone",
  "people", "client", "county", "city", "bank", "office", "shop", "store", "doctor", "dentist", "plumber", "electrician", "supplier", "landlord", "boss",
  "team", "church", "school", "insurance", "all", "both", "each", "every", "some", "no", "those", "these", "around", "another", "whoever", "company", "guy", "lady", "contractor", "inspector", "you", "your", "it", "that", "this", "on", "for", "to", "with", "and"]);
/* Everyday words that never start a last name. */
const COMMON = new Set(`about above after again against all also and any are around ask back because been before being below between both but can come
could day did does doing done down during each early else ever every few first for from get gets got had has have her here hers him his home house how
into its just know last late later let like made make many may maybe might more morning afternoon evening night most much must need needs next not now
off once one only onto other our out over own please put said same say says see she should since some soon still such sure take than thank thanks that
the their them then there these they thing things this those though through today together tomorrow tonight too two under until upon very want wants was
way week weekend well went were what when where which while who why will with would yet you your yours again stuff too also maybe really happy good congratulations congrats hello hey hi sorry merry please yes no okay first last`.split(/\s+/));
const PLACES: [RegExp, string][] = [
  [/\bhome depot\b/gi, "Home Depot"], [/\blowe'?s\b/gi, "Lowe's"], [/\bcostco\b/gi, "Costco"], [/\bwinco\b/gi, "WinCo"], [/\bwalmart\b/gi, "Walmart"],
  [/\bamazon\b/gi, "Amazon"], [/\bavista\b/gi, "Avista"], [/\bkootenai electric\b/gi, "Kootenai Electric"], [/\bmenards\b/gi, "Menards"],
  [/\bace hardware\b/gi, "Ace Hardware"], [/\bsherwin[- ]williams\b/gi, "Sherwin-Williams"], [/\bfred meyer\b/gi, "Fred Meyer"], [/\bnorth 40\b/gi, "North 40"],
  [/\bharbor freight\b/gi, "Harbor Freight"], [/\bles schwab\b/gi, "Les Schwab"], [/\bcoeur d'?alene\b/gi, "Coeur d'Alene"], [/\bpost falls\b/gi, "Post Falls"],
  [/\bspokane\b/gi, "Spokane"], [/\bthe heart\b/g, "The Heart"], [/\bnetflix\b/gi, "Netflix"], [/\bgoogle\b/gi, "Google"],
  [/\bspotify\b/gi, "Spotify"], [/\byoutube\b/gi, "YouTube"], [/\bvenmo\b/gi, "Venmo"], [/\bpaypal\b/gi, "PayPal"], [/\bverizon\b/gi, "Verizon"],
  [/\bfacebook\b/gi, "Facebook"], [/\bmarketplace\b/gi, "Marketplace"], [/\bdmv\b/gi, "DMV"], [/\bups\b/g, "UPS"], [/\busps\b/gi, "USPS"],
  [/\bfedex\b/gi, "FedEx"], [/\bcanvas\b/gi, "Canvas"], [/\bnest\b/g, "Nest"],
  // Books of the Bible that can't be anything else; the rest only after "book of".
  [/\b(genesis|exodus|leviticus|deuteronomy|isaiah|jeremiah|ezekiel|romans|corinthians|galatians|ephesians|philippians|colossians|thessalonians|hebrews|revelation|psalms|proverbs|ecclesiastes)\b/gi, "$BOOK"],
];
const PEOPLE_VERB = /^(?:call|text|email|message|ask|tell|remind|thank|invite|pay|meet|visit|see|contact|ping|follow up with)\s+/i;
const WEEKDAY_WORDS = /\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday|january|february|march|april|june|july|august|september|october|november|december|thanksgiving|christmas|easter|halloween)\b/gi;

/** Capitals where they belong: names, places, days, "I". */
function caps(title: string, known: Map<string, string>): string {
  let t = title.replace(/\bi\b/g, "I").replace(/\bi'(m|ll|ve|d)\b/gi, (_m, x: string) => "I'" + x.toLowerCase());
  for (const [re, name] of PLACES) t = t.replace(re, (w) => (name === "$BOOK" ? w[0].toUpperCase() + w.slice(1).toLowerCase() : name));
  t = t.replace(/\bbook of ([a-z]+)/gi, (_m, b: string) => "book of " + b[0].toUpperCase() + b.slice(1));
  // "professor davis", "pastor mike" → both capitalized.
  t = t.replace(/\b(professor|pastor|dr|mr|mrs|ms|coach|uncle|aunt|grandma|grandpa)(\.?)\s+([a-z][a-z']+)/gi, (m, ti: string, dot: string, nm: string) =>
    NOT_NAMES.has(nm.toLowerCase()) ? m : ti[0].toUpperCase() + ti.slice(1).toLowerCase() + dot + " " + nm[0].toUpperCase() + nm.slice(1));
  t = t.replace(WEEKDAY_WORDS, (w) => w[0].toUpperCase() + w.slice(1).toLowerCase());
  t = t.replace(/\b([a-z][a-z']*)\b/g, (w, _w: string, at: number, all: string) => {
    const base = w.replace(/'s$/, "");
    if (/^(?:dad|mom|grandma|grandpa)$/.test(base) && /(?:\b(?:my|our|his|her|your|their|the)|'s)\s+$/i.test(all.slice(0, at))) return w; // "my dad", but "call Dad"
    const k = known.get(base);
    if (k) return k + w.slice(base.length);
    if (FIRST_NAMES.has(base) && !NOT_NAMES.has(base)) return base[0].toUpperCase() + base.slice(1) + w.slice(base.length);
    if (/^(?:grandmas|grandpas|moms|dads)$/.test(w) && /\b(?:the|both|all|our)\s+$/i.test(all.slice(0, at))) return w;
    // "over to jons" → "Jon's"
    if (/s$/.test(w) && (known.has(w.slice(0, -1)) || FIRST_NAMES.has(w.slice(0, -1)))) { const b = known.get(w.slice(0, -1)) ?? w[0].toUpperCase() + w.slice(1, -1); return b + "'s"; }
    if (/^(?:greek|hebrew|latin|english|spanish)$/.test(w)) return w[0].toUpperCase() + w.slice(1);
    return w;
  });
  // A last name after a first name: "Gayle bent" → "Gayle Bent", "Sarah jones" → "Sarah Jones". Not "Dave move", "Abby about".
  const gives = /^(?:get|buy|give|bring|make|order|pay|show|hand|loan|lend|send|find|cook|grab)\s/i.test(t); // "get Abby flowers": not her last name
  t = t.replace(/(?<=\S\s)([A-Z][a-z]+) ([a-z]{3,})\b/g, (m, first: string, w: string) => {
    if (gives) return m;
    if (!FIRST_NAMES.has(first.toLowerCase()) || NOT_NAMES.has(w) || COMMON.has(w) || WEEKDAY_WORDS.test(w)) { WEEKDAY_WORDS.lastIndex = 0; return m; }
    WEEKDAY_WORDS.lastIndex = 0;
    const bases = [w, w.replace(/s$/, ""), w.replace(/es$/, ""), w.replace(/ed$/, ""), w.replace(/ed$/, "e"), w.replace(/ing$/, ""), w.replace(/ing$/, "e"), w.replace(/ied$/, "y")];
    return bases.some((b) => VERBS.has(b)) ? m : first + " " + w[0].toUpperCase() + w.slice(1);
  });
  // The word after call/text/… is a person ("Call Smith"), unless it's a common word.
  t = t.replace(/^(\S+\s+)([a-z][a-z']+)\b/, (m, v: string, w: string) => (PEOPLE_VERB.test(v) && !NOT_NAMES.has(w) && w.length > 2 ? v + w[0].toUpperCase() + w.slice(1) : m));
  return t;
}

/* ---------- 3. projects and areas ---------- */

const STOP = new Set(["redo", "remodel", "project", "projects", "update", "plan", "home", "house", "with", "from", "the", "and", "for", "this", "that", "new",
  "job", "jobs", "work", "list", "buy", "materials", "stuff", "things", "misc", "task", "tasks", "get", "call", "make", "fix", "finish", "start", "order", "pick",
  "set", "put", "take", "one", "two", "all", "out", "about", "our", "your", "their", "his", "her", "its", "into", "some", "more"]);
const norm = (s: string) => s.toLowerCase().replace(/\bback\s+yard\b/g, "backyard").replace(/\bfront\s+yard\b/g, "frontyard").replace(/'s\b/g, "");
const stem = (w: string) => (w.length > 4 && w.endsWith("es") && !w.endsWith("ses") ? w.slice(0, -1) : w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w);
const tokens = (s: string) => norm(s).split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !STOP.has(w)).map(stem);

/* Words that point to one of Anthony's areas (matched by the area's name, so renamed areas still work). */
const AREA_HINTS: [RegExp, RegExp][] = [
  // The buildings he looks after: "the women's bathroom", "the lobby" are his job at the church, not a handyman client (Dec 30).
  [/\b(?:(?:men|women|ladies)(?:'?s'?)?\s+(?:bath|rest)?rooms?|sanctuary|lobby|foyer|auditorium|kids wing|welcome desk|custodial|janitorial|staff (?:retreat|meeting|lunch))\b/i, /day job|maintenance|church|ministry|faith/i],
  [/\b(quote|estimate|client|customer|invoice|bid|install|repair|drywall|tile|grout|paint|deck|faucet|outlet|wiring|hvac|handyman|trim(?!\s+(?:the\s+|my\s+)?(?:hedges?|trees?|bush|bushes|nails|beard))|baseboard|cabinet|door|window|fence|roof|gutter|siding|flooring|caulk|job ?site|permit|walkthrough|walk-through|contractor|subfloor|sheetrock|plumbing|leak)\b/i, /handyman|business/i],
  [/\b(church|ministry|kids ministry|camp|sermon|pastor|bible study|youth|worship|service|staff meeting|volunteers?|check-?in|lessons?|nursery|small group|elders?|the heart|sunday school)\b/i, /church|ministry|faith/i],
  [/\b(study|studies|greek|hebrew|theology|class|exam|midterm|final(?!\s+(?:walk|invoice|payment|bill|coat))|paper(?!\s+(?:towels?|plates?|cups?|bags?|products?|clips?))|chapter|homework|lecture|quiz|essay|reading(?!\s+(?:wrong|high|low|off|\d))|hermeneutics|exegesis|syllabus|professor|assignment|discussion post|canvas|textbook|semester|seminary|bible college)\b/i, /theolog|degree|school|study|college/i],
  [/\b(yard|backyard|garage|kitchen|laundry|dishes|dog|baby|abby|abigail|wife|date night|lawn|garden|bill|bills|rent|mortgage|insurance|utilities|electric|power bill|oil change|tires?|car|truck|bouncer|crib|daycare|pediatrician|family)\b/i, /family|home/i],
  [/\b(app|nest|code|computer|website|budget app|hunting|rifle|shed|hobby)\b/i, /personal/i],
];

const ROOM_WORDS = new Set("kitchen bathroom bath bedroom door window garage yard house room floor wall ceiling basement hallway closet laundry shower toilet sink".split(" "));
/* Words too common to mean one project (Dec 30). With "Truck bed build", "Gym door" and "Smith bathroom remodel" on his list, "wash the
   truck", "lock the door" and "clean the bathrooms" all went into them, and the rest of the sentence went along. */
const COMMON_THINGS = new Set(("door window bathroom restroom kitchen bed bedroom truck trailer car shop trip garage house home room lobby hallway foyer floor wall ceiling light lamp office church gym kid baby yard lawn water sink toilet faucet roof gutter siding paint table desk chair phone "
  + "paper book meeting day week month party christmas gift food battery ministry handyman work school class study money budget time family dog wife dad mom brother wood tool screw board gate fence deck patio porch pergola sauna greenhouse coop gazebo barn driveway sidewalk tile flooring drywall "
  + "land lot property camp job site sign printer heater furnace boiler filter light bulb camera computer laptop website photo video picture song music game app list plan card letter order quote estimate invoice bill tax insurance hunting fishing tree stump garden grass seed sod").split(" "));
/** What a project's name says it is, not what it's about: "Shed build", "Backyard redo", "Land search". */
const NAME_TAIL = new Set("build redo remodel renovation reno repair search app idea update upgrade stuff list project job plan work".split(" "));
const JOB_NEXT = /^(?:bathroom|kitchen|remodel|job|deck|fence|roof|quote|estimate|house|basement|bedroom|garage|reno|renovation|drywall|tile|floor|flooring|doors?|windows?|siding|gutters|paint|painting|repairs?|install|project|backsplash|trim|porch|patio)$/i;
/** Work on a thing, as against something that happens to be in it: "finish the drywall in the shed", not "find the cords in the shed". */
const BUILDS = /\b(?:build|finish|frame|drywall|mud|sand|prime|paint|stain|insulate|wire|roof|side|install|hang|trim|caulk|seal|demo|level|grade|pour|dig|rototill|till|seed|sod|plant|landscape|cut|measure|order|rent|haul|tear)\b/i;
/** One of the next things on the same job: "touch up the paint", "send him the invoice". */
const ON_THE_JOB = /\b(?:paint|trim|doors?|windows?|drywall|mud|caulk|grout|tiles?|cabinets?|counters?|countertops?|backsplash|vanity|sink|faucet|floor(?:s|ing)?|baseboards?|hinges?|railing|roof|gutters?|siding|outlets?|plumbing|wiring|electrical|framing|insulation|materials?|lumber|plywood|boards|studs|metal|concrete|gravel|shingles|screws|nails|estimate|quote|invoice|measure|demo|install)\b/i;
interface Home { projectId: string | null; areaId: string | null; score: number; }
interface Index {
  /** `words`: what its name is about. `rare`: the ones that can only mean it. `who`: the last name of who it's for. */
  projects: { p: Project; keys: Map<string, number>; phrase: string; people: Set<string>; words: string[]; rare: string[]; who: Set<string> }[];
  areas: Area[];
  known: Map<string, string>;
}

function buildIndex(data: HeadData): Index {
  const active = C.activeProjects(data) as Project[];
  const known = new Map<string, string>();
  const projects = active.map((p) => {
    const keys = new Map<string, number>(tokens(p.name).map((w) => [w, 1]));
    const people = new Set<string>(), who = new Set<string>();
    if (p.client?.name) for (const w of tokens(p.client.name)) { keys.set(w, 1); people.add(w); if (!FIRST_NAMES.has(w)) who.add(w); }
    // Names in the project name or client ("Jon Wolfe", "Smith bathroom remodel") get their capitals back in titles.
    const nameWords = p.name.split(/[^A-Za-z']+/).filter(Boolean);
    const plain = (w: string) => AREA_HINTS.some(([re]) => re.test(w)) || STOP.has(w.toLowerCase()) || VERBS.has(w.toLowerCase()) || COMMON.has(w.toLowerCase()) || COMMON_THINGS.has(stem(w.toLowerCase())) || ROOM_WORDS.has(w.toLowerCase());
    nameWords.forEach((raw, n) => {
      if (!/^[A-Z][a-z]+$/.test(raw)) return;
      // The first word has a capital because it's first: it's a name only right before a job ("Smith bathroom remodel", not "Kids ministry").
      const first = FIRST_NAMES.has(raw.toLowerCase()), name = first || (!plain(raw) && (n > 0 ? FIRST_NAMES.has(nameWords[n - 1].toLowerCase()) : JOB_NEXT.test(nameWords[1] ?? "")));
      if (!name && !p.client?.name?.split(/\s+/).includes(raw)) return;
      known.set(raw.toLowerCase(), raw); people.add(stem(raw.toLowerCase())); if (!first) who.add(stem(raw.toLowerCase()));
    });
    for (const raw of (p.client?.name ?? "").split(/[^A-Za-z']+/)) if (/^[A-Z][a-z]+$/.test(raw)) known.set(raw.toLowerCase(), raw);
    const all = tokens(p.name), words = all.filter((w) => !NAME_TAIL.has(w)).length ? all.filter((w) => !NAME_TAIL.has(w)) : all;
    return { p, keys, phrase: norm(p.name).replace(/\b(?:project|job)\b/g, "").replace(/\s+/g, " ").trim(), people, words, rare: words.filter((w) => !COMMON_THINGS.has(w) && !ROOM_WORDS.has(w)), who };
  });
  for (const t of data.tasks.values()) {
    const who = (t as { waiting?: { who?: string } | null }).waiting?.who;
    if (who && /^[A-Z][a-z]+/.test(who)) for (const raw of who.split(/\s+/)) if (/^[A-Z][a-z]+$/.test(raw)) known.set(raw.toLowerCase(), raw);
  }
  return { projects, areas: (C.areaList(data) as Area[]).filter((a) => !a.listMode && !a.archived), known };
}

function areaFor(text: string, ix: Index): string | null {
  const low = norm(text).replace(/\b(?:after|before)\s+(?:church|work|class|school)\b/g, " "); // when, not what it's about
  for (const a of ix.areas) {
    const name = norm(a.name).replace(/[^a-z ]/g, " ").split(/\s+/).filter((w) => w.length >= 4 && !STOP.has(w) && !/^(?:business|degree|personal|projects?)$/.test(w));
    if (name.some((w) => new RegExp("\\b" + w + "\\b").test(low))) return a.id;
  }
  for (const [words_, name] of AREA_HINTS) {
    if (!words_.test(low)) continue;
    const a = ix.areas.find((x) => name.test(x.name));
    if (a) return a.id;
  }
  return null;
}

/** The project he names. `head`: said as what the next things are about ("Shed:", "for the bathroom project"), so one word of it will do. */
function matchHome(text: string, ix: Index, head = false): Home {
  const low = norm(text), have = new Set(tokens(text)), asJob = head || /\b(?:project|job|remodel|build|redo)\b/.test(low);
  let best = null as { p: Project; score: number } | null, tie = false;
  for (const x of ix.projects) {
    const hit = x.words.filter((w) => have.has(w)), one = x.words.length === 1;
    const score = x.phrase.length > 3 && x.phrase.includes(" ") && low.includes(x.phrase) ? 6
      : [...x.who].some((w) => have.has(w)) ? 5
      : [...x.people].some((w) => have.has(w)) ? 3
      : hit.length && (one ? head || aboutIt(low, x.words[0]) : hit.length === x.words.length || (x.rare.length > 0 && x.rare.every((w) => have.has(w)))) ? 4
      : hit.length && asJob ? 2 : 0;
    if (score && score === best?.score) tie = true;
    if (score > (best?.score ?? 0)) { best = { p: x.p, score }; tie = false; }
  }
  if (best && !(tie && best.score < 5)) return { projectId: best.p.id, areaId: best.p.areaId ?? null, score: best.score };
  return { projectId: null, areaId: areaFor(text, ix), score: 0 };
}
/** One word is the whole name ("Shed build"): is this about it, or only where something is? "Get boards for the shed", not "the cords in the shed", "sweep out the shed". */
function aboutIt(low: string, w: string): boolean {
  const it = String.raw`(?:(?:the|my|our|that|this)\s+)?(?:\w+\s+)?${w}s?\b`;
  if (!new RegExp(String.raw`(?:^|\b(?:the|my|our|that|this|for|on|about|with|a)\s+(?:\w+\s+)?)${w}s?\b`).test(low)) return false;
  if (new RegExp(String.raw`\b(?:clean(?:\s+(?:out|up))?|organi[sz]e|lock(?:\s+up)?|unlock|open|close|empty|sweep(?:\s+out)?|check|mow|rake|go(?:\s+(?:out|over))?)\s+(?:to\s+)?${it}`).test(low)) return false;
  return !new RegExp(String.raw`\b(?:in|at|to|from|into|inside|behind|by|near|outside|through|around|under|off|of)\s+${it}`).test(low) || BUILDS.test(low);
}

/* ---------- 4. new projects ---------- */

const PROJECT_VERB = "build|redo|remodel|renovate|fix up|replace|install|refinish|landscape|put in|tear out|rebuild|re-?roof|reroof|resurface|convert|add on|finish off";
const INTENT = new RegExp(String.raw`^(?:(?:i|we)(?:'d| would)? (?:want|wanna|like|plan|'ve decided|have decided)|(?:i'?m|i am|we'?re|we are) (?:planning|thinking about|thinking of)|thinking about|planning to|plan to|time to|let's)\s*(?:to\s+)?(?:go\s+)?(${PROJECT_VERB})\s+(.+)$`
  // "I'm going to replace the porch light" is how he says a task (Dec 14); only the big jobs make a project that way.
  + String.raw`|^(?:i'?m|i am|we'?re|we are) (?:going to|gonna)\s+(build|remodel|renovate|redo|rebuild|refinish|landscape|re-?roof|reroof)\s+(.+)$`, "i");
const NEW_JOB = /^(?:new (?:project|job)|got a (?:new )?job|landed a (?:new )?job|starting a (?:new )?project|new client)\s*(?::|-|to|for|with)?\s*(.+)$/i;
const NOT_PROJECT = /^(?:stuff|things|misc|random|other|other stuff|also|okay|ok|so|today|errands?|groceries|shopping|home|work|church|school|personal|dinner|lunch|breakfast|notes?|ideas?|reminders?|to ?dos?|tasks?)$/i;

const cap1 = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

/* A short piece with no action that names what's coming: "backyard update", "jon wolfe kitchen backsplash", "for church sunday". */
const HEAD_LEAD = /^(?:ok(?:ay)?\s+so\s+|so\s+|alright\s+|and\s+|oh\s+)*(?:(?:as for|for|on|about|regarding|re|over at)\s+)?(?:the\s+)?/i;
const HEAD_TAIL = /\s+(?:update|updates|stuff|things|wise|list|tasks|to ?dos?|items|side)$/i;
/* "The deck stain is peeling at the Millers", "it's leaking again": what's going on, not a thing to do. Goes in the notes. */
const OBS = /^(?:(?:the|my|our|their|his|her|a|an)\s+[^,]{1,40}?\s+(?:is|are|was|were|has been|have been|keeps|kept|won't|isn't|aren't|doesn't|don't|started|stopped|broke)\b|(?:it|this|that|there)(?:'s| is| was)\b)/i;
/* "They want it done before Thanksgiving." */
const DEADLINE = /^(?:they|he|she|[a-z]+|pastor \w+|the \w+)\s+(?:want|wants|need|needs|would like)\s+(?:(?:it|this|that|everything|them|the \w+)?\s*(?:all\s+)?(?:done|finished|ready|complete|completed|installed|in)|it|this|them)\s+(?:by|before)\s+(.+)$/i;
/* "Demo is Monday", "the cabinets come Wednesday". */
const X_ON_DAY = new RegExp(String.raw`^((?:(?:the|my|our)\s+)?.{2,40}?)\s+((?:(?:is|are|was|got|has been)\s+)?(?:moved|changed|pushed|bumped|switched)\s+to|(?:is|are)\s+coming(?:\s+(?:by|out|over|back|in))?|is|are|will be|comes?|arrives?|gets? (?:here|in)|starts?|begins?)\s+((?:on\s+|this\s+|next\s+)*(?:${DAY_WORD}).*)$`, "i");
/* "…for the plumber who's coming at 7:30", "…the wedding which starts at 2": their time, not when to do it. */
const COMES_AT = /\s+(?:(?:who|that|which)(?:'s|\s+is|\s+are)?|he's|she's|they're)\s+(?:coming|starts?|starting|begins?|opens?|gets?|getting|arrives?|arriving|showing|shows?|comes?)\b.*$/i;
const DUE_IS = /^(?:(?:my|the|our|his|her|their)\s+)?(.{2,60}?)\s+(?:is|are|will be)\s+due\s+(?:back\s+)?(.{2,40})$/i;
/* "Abby wants me to…", "Jon asked me to…": who asked goes in the notes; the task is the rest. */
const ASKED = /^(?:(?:pastor|professor|dr|mr|mrs|ms|coach|uncle|aunt)\.?\s+[a-z]+|[a-z]+(?:\s+(?!asked|wants)[A-Z][a-z]+)?|my \w+|the \w+)\s+(?:also\s+)?(?:wants|asked|needs|told|reminded|would like)\s+(?:me|us)\s+to\s+|^(?:(?:[a-z]+|my \w+|the \w+)\s+)?(?:also\s+)?(?:asked|was wondering|wanted to know)\s+(?:me\s+|us\s+)?(?:if|whether)\s+(?:i|we)\s+(?:could|can|would|will|might)\s+/i;
const IDEA_END = /\s+(?:eventually|someday|some day|one day|at some point|down the road|in the future)$/i;
/* Holidays as dates the parser can read. */
function holidays(p: string): string {
  const y = Number(C.today().slice(0, 4));
  const thanks = (yr: number) => C.nthWeekdayOfMonth(yr, 10, 4, 4) ?? `${yr}-11-26`;
  const pick = (d: (yr: number) => string) => { const t = d(y); return t >= C.today() ? t : d(y + 1); };
  const fmt = (d: string) => `${C.MON_SHORT[Number(d.slice(5, 7)) - 1].toLowerCase()} ${Number(d.slice(8))}`;
  // Only when it's a when: "before Thanksgiving", not "call mom about Thanksgiving".
  const W = String.raw`\b((?:by|before|on|until|till|due|for|after|over|at)\s+)`;
  return p
    .replace(new RegExp(W + "thanksgiving\\b", "gi"), (_m, w: string) => w + fmt(pick(thanks)))
    .replace(new RegExp(W + "christmas( eve)?\\b(?!\\s+(?:gifts?|presents?|cards?|lights?|tree|decorations?|stuff|shopping|list|cookies|music|songs?|wrapping|ornaments?|sweaters?|pajamas|bonus|break|vacation|money|photos?|pictures?))(?:\\s+(?:service|party|dinner|program|play|concert))?", "gi"), (_m, w: string, eve: string) => w + fmt(pick((yr) => `${yr}-12-${eve ? 24 : 25}`)))
    .replace(new RegExp(W + "new year'?s(?: day)?\\b", "gi"), (_m, w: string) => w + fmt(pick((yr) => `${yr + 1}-01-01`)))
    .replace(new RegExp(W + "halloween\\b", "gi"), (_m, w: string) => w + fmt(pick((yr) => `${yr}-10-31`)));
}
/** "a deck for the Smiths" → "Smith deck"; "the garage floor" → "Garage floor". */
function projectName(obj: string): string {
  let o = obj.replace(/[.\s]+$/, "").replace(/^(?:a|an|the|our|my|their|his|her|some)\s+/i, "");
  let who = "";
  const m = o.match(/^(.*?)\s+(?:for|at|with)\s+(?:the\s+)?([a-z][\w']*(?:\s+[a-z][\w']*)?)$/i);
  if (m) {
    o = m[1].replace(/^(?:a|an|the|new)\s+/i, "");
    who = m[2].replace(/'s$/i, "");
    if (/s$/i.test(who) && !/ss$/i.test(who)) who = who.slice(0, -1); // the Smiths → Smith, the neighbors → neighbor
    who = who.split(/\s+/).map(cap1).join(" ");
  }
  const thing = o.split(/\s+/).slice(0, 3).join(" ");
  const name = who ? `${who} ${thing.toLowerCase()}` : cap1(thing);
  return name.split(/\s+/).slice(0, 4).join(" ");
}

/* ---------- 5. the sort ---------- */

/* "Old" ways of saying a date that the parser doesn't read. */
function dateWords(p: string): string {
  p = p.replace(/\b(?:by|before)\s+(?:the|this)\s+weekend\b/i, "by friday").replace(new RegExp(String.raw`\s+instead\s+of\s+(?:on\s+)?(?:${DAY_WORD})\b`, "i"), (m, at: number) => (dayIn(p.slice(0, at), C.today()) ? "" : m));
  return holidays(p.replace(/^(.*\S\s+\S+\s+\S+)\s+((?:new\s+year'?s(?:\s+(?:day|eve))?|christmas\s+(?:eve|day)|thanksgiving(?:\s+day)?|easter(?:\s+sunday)?|halloween|valentine'?s\s+day|(?:the\s+)?(?:4th|fourth)\s+of\s+july|memorial\s+day|labor\s+day))$/i, (m, a: string, h: string) => { const d = /\b(?:for|about|the|a|our|my|of|on|by|before|after|until|till|from|with|since|at|last|this|like|than)$/i.test(a) ? null : holidayOn(h, C.today()); return d ? `${a} ${C.MON_SHORT[Number(d.slice(5, 7)) - 1].toLowerCase()} ${Number(d.slice(8))}` : m; }))
    .replace(/\b(?:by\s+|before\s+)?(?:the\s+)?end\s+of\s+(?:the\s+)?day\b/i, "today")
    .replace(/\b(to|till|until|through)\s+noon\b/gi, "$1 12 PM").replace(/\bfrom\s+noon\b/gi, "from 12 PM").replace(/\bbetween\s+(\S+(?:\s+[AP]M)?)\s+and\s+(noon|\S+(?:\s+[AP]M)?)/gi, (_m, a: string, b: string) => `from ${a} to ${/^noon$/i.test(b) ? "12 PM" : b}`)
    .replace(new RegExp(String.raw`\bby\s+((?:this\s+|next\s+)?(?:${DAY_WORD}))\s+(?:at\s+|by\s+)?((?:1[0-2]|[1-9])(?::[0-5]\d)?(?:\s?[ap]\.?m\.?)?|noon)(?=\s|[,.]|$)`, "i"), "$1 at $2")
    .replace(/\bdue\s+(?:by|at)\s+(?:midnight|11:59(?:\s?PM)?)\s+(?:on\s+)?(?=\w)/i, "due ") // "due by midnight Sunday"
    .replace(/\b(?:due|expires?|runs? out|is up)\s+(?:sometime\s+)?in\s+(january|february|march|april|may|june|july|august|september|october|november|december)\b(?!\s+\d)/i, (_m, mo: string) => { const k = C.MON_SHORT.findIndex((x: string) => x.toLowerCase() === mo.slice(0, 3).toLowerCase()), y = Number(C.today().slice(0, 4)) + (k < Number(C.today().slice(5, 7)) - 1 ? 1 : 0); return `due ${mo.slice(0, 3)} ${new Date(Date.UTC(y, k + 1, 0)).getUTCDate()}`; }) // "due in January": by the end of it
    .replace(/\b(due\s+.{0,24}?)\s+(?:at|by)\s+(?:midnight|11:59(?:\s?PM)?)\b/i, "$1") // "due Sunday at midnight": due Sunday
    .replace(/\b(?:by|before)\s+(january|february|march|april|june|july|august|september|october|november|december)\b(?!\s+(?:\d|the\b))/i, (_m, mo: string) => `due ${mo.slice(0, 3)} 1`)
    .replace(/\bby\s+(?=(?:(?:1[0-2]|[1-9])(?::[0-5]\d)?(?:\s?[ap]\.?m\.?)?|noon|midnight)(?=\s|[,.]|$))/i, "at ") // "leave by 1:30": that's a time (it read "due 1:30")
    .replace(/\b(?:by|before)\s+(?=(?:mon|tue|wed|thu|fri|sat|sun|tomorrow|tonight|next|this|the\s+\d|(?:the\s+)?end of|\d{1,2}\/\d|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\w*)/i, "due ")
    .replace(/\b(?:(?:by|before|due)\s+)?(?:the\s+)?end of\s+(january|february|march|april|may|june|july|august|september|october|november|december)\b/i, (_m, mo: string) => { const k = C.MON_SHORT.findIndex((x: string) => x.toLowerCase() === mo.slice(0, 3).toLowerCase()), y = Number(C.today().slice(0, 4)) + (k < Number(C.today().slice(5, 7)) - 1 ? 1 : 0); return `due ${mo.slice(0, 3)} ${new Date(Date.UTC(y, k + 1, 0)).getUTCDate()}`; })
    .replace(/\bdue\s+the\s+end of\b/i, "due end of")
    .replace(/\bfirst thing(?:\s+in the morning)?\b/i, "in the morning")
    .replace(/\bthis (?:upcoming|coming)\b|\b(?:upcoming|coming)\b(?=\s+(?:mon|tue|wed|thu|fri|sat|sun))/gi, "this")
    .replace(/\b(?:sometime\s+)?(?:this|by the end of the|before the end of the)\s+month\b/i, "due end of month")
    .replace(/\b(?:sometime\s+)?this week\b/i, "due end of week")
    .replace(/\bsometime\s+(?=next|this|tomorrow)/i, "");
}

/* "give around one hour", "about 2 hours", "takes 30 minutes", "for an hour and a half" → an estimate, out of the title. */
const NUM: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, ten: 10, fifteen: 15, twenty: 20, thirty: 30, forty: 40, "forty-five": 45, ninety: 90 };
const EST = /\b(?:(?:give(?: it)?|allow|plan(?: on| for)?|budget|takes?|taking|it'?ll take|will take|should take|for)\s+)?(?:(?:around|about|roughly|maybe|like|probably|approximately)\s+)(half an?|an?|one|two|three|four|five|six|ten|fifteen|twenty|thirty|forty(?:-five)?|ninety|\d+(?:\.\d+)?)\s*(hours?|hrs?|minutes?|mins?)\b(?:\s+and a half)?(?:\s+(?:of|for)\s+[^,.]*)?|\b(?:give(?: it)?|allow|plan(?: on| for)?|budget|takes?|it'?ll take|will take|should take)\s+(half an?|an?|one|two|three|four|five|six|ten|fifteen|twenty|thirty|forty(?:-five)?|ninety|\d+(?:\.\d+)?)\s*(hours?|hrs?|minutes?|mins?)\b(?:\s+and a half)?(?:\s+(?:of|for)\s+[^,.]*)?/i;
function takeEstimate(p: string): { text: string; est: number | null } {
  const m = p.match(EST);
  if (!m) return { text: p, est: null };
  const nRaw = (m[1] ?? m[3] ?? "").toLowerCase(), unit = (m[2] ?? m[4] ?? "").toLowerCase();
  const half = /^half/.test(nRaw) ? 0.5 : 0;
  const n = half || (NUM[nRaw] ?? parseFloat(nRaw));
  if (!n || Number.isNaN(n)) return { text: p, est: null };
  const extra = /and a half/i.test(m[0]) ? 0.5 : 0;
  const mins = Math.round(unit.startsWith("h") ? (n + extra) * 60 : n);
  return { text: (p.slice(0, m.index) + " " + p.slice((m.index ?? 0) + m[0].length)).replace(/\s+/g, " ").trim(), est: mins > 0 && mins <= 12 * 60 ? mins : null };
}

/* A list talks about itself, or trails off: nothing to put away. */
const FIRST_DAYS = /^(?:the\s+)?(?:sun|mon|tues|wednes|thurs|fri|satur)day|^(?:january|february|march|april|may|june|july|august|september|october|november|december|christmas|thanksgiving|easter)\b/i;
const NOTHING = /^(?:(?:oh\s+)?(?:yeah|yep|okay|ok|right|well|anyway)|(?:i|we) (?:was|were|walked|went) .{2,40}? (?:and|when) (?:i |we )?(?:noticed|saw|found|realized)(?: that)?|brain dump|can you|could you|would you|please|remind me(?: to)?|don'?t (?:let me )?forget(?: that| to)?|i(?:'ve|'m| have| am| was thinking)?|we(?:'ve|'re| have| are)?|what do|what else|let'?s see|so that means|and that'?s|that'?s|you know|i think|i guess|and i|the thing is|but first|first|(?:one )?(?:last|more|other|next) thing|one more|another one|(?:(?:i|we) )?(?:just |also |almost |totally |completely )*(?:noticed|saw|realized|remembered|forgot|found out|heard|thought(?: of)?|know|knew|said|say|mean|see)(?: that| about| something)?|(?:i|we) (?:have|had|got|'ve got) (?:a |another |some |one )?(?:questions?|thoughts?|ideas?)(?: about .{2,30})?)$/i;
/* "The Millers want their deck stained": stain the Millers' deck. */
const WANTS = /^((?:the\s+|[Pp]astor\s+)?[A-Za-z][\w']*(?:\s+[A-Z][\w']*)?)\s+(?:wants?|needs?|would like)\s+(their|his|her|the|a|an|some)\s+(.{2,40}?)\s+([a-z]+(?:ed|one|ung|uilt)|cut|put in|set up|put up|put away|put together|cleaned up|cleaned out|taken down)\b(.*)$/i;
const PARTICIPLE: Record<string, string> = { done: "do", redone: "redo", hung: "hang", built: "build", rebuilt: "rebuild", cut: "cut", "put in": "put in", torn: "tear", "set up": "set up", "put up": "put up", "put away": "put away", "put together": "put together", "cleaned up": "clean up", "cleaned out": "clean out", "taken down": "take down" };
function doing(w: string): string | null {
  const x = w.toLowerCase(); if (PARTICIPLE[x]) return PARTICIPLE[x];
  return [x.slice(0, -2), x.slice(0, -1), x.slice(0, -2).replace(/(.)\1$/, "$1"), x.replace(/ied$/, "y")].find((v) => VERBS.has(v)) ?? null;
}
const ING: Record<string, string> = { preaching: "preach", teaching: "teach", hosting: "host", leading: "lead", speaking: "speak", serving: "serve", volunteering: "volunteer", running: "run", covering: "cover", helping: "help", leaving: "leave", driving: "drive", flying: "fly", camping: "camp", hunting: "hunting", fishing: "fishing", working: "work", babysitting: "babysit", watching: "watch", hiking: "hike", singing: "sing", playing: "play" };
const plainVerb = (w: string) => ING[w.toLowerCase()] ?? unGerund(w);
const poss = (who: string) => (/s$/i.test(who) ? `${who}'` : `${who}'s`);
/** Said about a thing to do, said as the thing to do. `who`: someone he named on the way. */
/** "Long day but good", "just thinking out loud here", "okay last thing": how he gets going, not a thing. */
const REMARKS = String.raw`(?:(?:it'?s been a\s+)?(?:long|rough|good|great|busy|crazy|full|hard)\s+(?:day|week|night|morning)(?:\s+(?:but\s+good|though|today))?|(?:just\s+)?thinking out loud(?:\s+here)?|(?:one\s+)?last thing|one more thing|let me think|let'?s see|where was i|that reminds me|good news|bad news|by the way|real quick|before i forget|oh yeah|(?:it\s+)?(?:looks|sounds|seems)\s+like)`;
const REMARK = new RegExp(`^(?:${REMARKS}[\\s,.]+)+(?=\\S)`, "i"), ONLY_REMARK = new RegExp(`^(?:${REMARKS}[\\s,.]*)+$`, "i");
function asTask(raw: string, last: string | null = null): { text: string; who: string | null } {
  // "Dave called he wants the deck stained": he is Dave.
  if (last) raw = raw.replace(/^(he|she|they)(?=\s+(?:also\s+)?(?:wants?|needs?|would like)\s+(?!me\b|us\b))/i, last.replace(/^the /, "The "));
  raw = raw.replace(REMARK, "").replace(/^(?:(?:it\s+)?turns out(?:\s+that)?|(?:i|we)\s+(?:just\s+)?(?:remembered|found out|heard|almost forgot)(?:\s+that)?|now|(?:i|we)(?:'ve|\s+have)?\s+decided\s+to(?=\s+[a-z]+\s+\S))\s+/i, "");
  // "I've got to be at Union Coffee at 6:30 to meet TJ": a meeting with TJ, there and then.
  const meet = raw.match(new RegExp(String.raw`^((?:(?:on\s+)?(?:${DAY_WORD})(?:\s+(?:morning|night|evening))?\s+)?)(?:i|we)(?:'ve got to| have to| need to| gotta|'m supposed to| am supposed to| should| must) be (at|in) (.{3,30}?) (?:at|by) (\S+(?: [AP]M)?(?: in the (?:morning|afternoon|evening))?) to meet (?:up )?(?:with )?(.{2,30})$`, "i"));
  if (meet && /^\d/.test(meet[4]) && !/\s(?:and|then|to)\s/i.test(meet[5])) raw = `${meet[1]}I have a meeting with ${meet[5]} at ${meet[4]} at ${meet[3]}`;
  raw = raw.replace(new RegExp(String.raw`^there(?:'s|\s+is)\s+(?:a|an|another)\s+(.{3,30}?)\s+((?:${DAY_WORD})\s+(?:through|thru|to|until)\s+(?:the\s+)?\S+.*)$`, "i"), (_m, a: string, b: string) => `the ${a} is ${b}`);
  raw = raw.replace(/^(?:i|we)\s+(?:think|guess|believe|figure|feel like)\s+(?:that\s+)?(?=(?:the|my|our|abby|his|her)\b)/i, "");
  let t = toDo(raw) ?? raw, who: string | null = null;
  t = t.replace(/^(?:can|could|would|will|should)\s+(?:you|we)\s+(?:(?:please|also|just)\s+)*(?=[a-z]+\s+\S)/i, "").replace(/^don'?t\s+let\s+me\s+forget\s+(?:that\s+|about\s+|to\s+)?(?:the\s+|my\s+|our\s+)?/i, "").replace(/^(?!.*\b(?:if|whether|see|ask)\b)(.*\S),?\s+instead$/i, "$1")
    .replace(/\s+and\s+(?:i|we|he|she|they|it)$/i, "").replace(/[\s,]+but(?:\s+first)?$/i, "") // "…at 11:59 PM and I | also have a paper"
    .replace(/[\s,]+(?:maybe|i guess|i think|or something(?: like that)?|or whatever|and stuff|probably|too|as well)$/i, "")
    .replace(MEANS, "")
    .replace(/^i\s+(?:was|am|'m)\s*thinking\s+(?:that\s+)?(?=(?:i|we)\b)|^i'm\s+thinking\s+(?:that\s+)?(?=(?:i|we)\b)/i, "")
    // "I think we're low on dog food", "I think I need to…": what he thinks, without the thinking
    .replace(/^(?:i|we)\s+(?:think|believe|guess|figure)\s+(?:that\s+)?(?=(?:we're|we are|i'm|i am)\s+(?:almost |all |running |nearly )?(?:out of|low on)\b|(?:i|we)\s+(?:need|have|should|gotta|better)\b|there'?s\b|my\s|our\s|the\s)/i, "")
    .replace(/^(?:i'?m|i am|we'?re|we are)\s+supposed\s+to\s+/i, "")
    .replace(/^(?:put|add)\s+(.{2,40}?)\s+(?:on|to)\s+(?:the|my|our)\s+(?:grocery\s+|shopping\s+|costco\s+|store\s+)?list\b(?=\s*$|\s+and\s)/i, "get $1")
    .replace(/^(?:i|we)\s+(?:still\s+)?owe\s+(?=(?:(?:my|the)\s+)?\S+\s+(?:\$?\d|money|for))/i, "pay ") // "I owe Marty 60 bucks"
    .replace(/^(?:i|we)\s+can(?:'t|not)\s+find\s+/i, "find ").replace(/^(?:i|we)\s+(?:keep|kept)\s+forgetting\s+to\s+/i, "").replace(/^remind\s+me\s+that\s+/i, "").replace(/^(?:i\s+)?can(?:'t|not)\s+forget\s+(?:that\s+|to\s+|about\s+)?/i, "").replace(/^(?:call\s+me\s+crazy|i\s+don'?t\s+know|not\s+sure|i\s+might\s+be\s+wrong|this\s+might\s+be\s+dumb),?\s+but\s+/i, "").replace(/^(?:i|we)\s+(?:think|guess)\s+(?=(?:i|we)\s+should\b)/i, "")
    .replace(/^(?:some(?:body|one)|everybody|we all)\s+(?:also\s+)?(?:needs?|has|have|ought|should)\s+(?:to\s+)?(?=[a-z]+\b)/i, "")
    // "I was at church today and noticed the sink is leaking": the sink
    .replace(/^(?:i|we)\s+(?:was|were|walked|went)\s+.{2,40}?\s+(?:and|when)\s+(?:i\s+|we\s+)?(?:noticed|saw|found|realized)\s+(?:that\s+)?/i, "").replace(/^(?:i|we)\s+(?:just\s+)?(?:noticed|found\s+out|realized)\s+(?:that\s+)?/i, "");
  t = t.replace(new RegExp(String.raw`^((?:every|each)\b.{2,40}?)\s+(?:i|we)\s+(?:(?:want|need|have|like|would like|should|gotta|got)(?:\s+to)?)\s+((?:${VERB_RE})\b.+)$`, "i"), "$2 $1"); // "every weekday at 6 I want to read my Bible"
  t = t.replace(new RegExp(String.raw`^(?:(?:and|then|so|also)\s+)*((?:right\s+)?(?:after|before)\s+(?:work|church|school|class|lunch|dinner|bed|service|practice))\s*,?\s+(?:(?:i|we)\s+(?:(?:have|need|want|got)\s+to|gotta|should|will|can)|(?:i|we)'ll|(?:i'?m|we'?re)\s+(?:going\s+to|gonna))\s+((?:${VERB_RE})\b.+)$`, "i"), "$2 $1"); // "after work I have to run by Home Depot"
  const not = t.match(/^(?:please\s+)?remind\s+(?:me|us)\s+(.{2,40}?)\s+not\s+to\s+(.+)$/i); // "remind me Wednesday night not to eat after midnight"
  if (not && onlyWhen(not[1])) t = `don't ${not[2].replace(/\b(after|before)\s+(midnight|noon)\b/i, "$1 \u2063$2")} ${not[1]}`;
  // "remind me every Sunday at night to put the trash out", "every 2 weeks on Thursday to do the recycling": the when goes last
  t = t.replace(new RegExp(String.raw`^(?:please\s+)?(?:remind\s+(?:me|us)\s+)?((?:every|each)\b.{2,40}?)\s+to\s+((?:${VERB_RE})\b.+)$`, "i"), "$2 $1")
    .replace(new RegExp(String.raw`^(?:please\s+)?remind\s+(?:me|us)\s+((?:on|this|next|tomorrow|tonight|at|in|by)\b.{0,30}?)\s+to\s+((?:${VERB_RE})\b.+)$`, "i"), "$2 $1")
    .replace(new RegExp(String.raw`^(?:(?:and|then)\s+)+((?:at\s+\d|${DAY_WORD}).{0,24}?)\s+to\s+((?:${VERB_RE})\b.+)$`, "i"), "$2 $1"); // "…and at 9 to switch the laundry"
  // "I told Linda I would send her the invoice today": send Linda the invoice
  t = t.replace(/^(?:let'?s\s+)?(?:do|have)\s+(?=(?:a\s+)?(?:date|family|game|movie|pizza)\s+night\b|(?:lunch|dinner|coffee|breakfast|brunch)\s+(?:with|at|on|tomorrow|\w+day)\b)/i, ""); // "let's do date night Friday"
  t = t.replace(/^put\s+(?:the\s+|my\s+)?((?:(?!(?:out|down|up|away|in|on|back|together|off|to)\b)[\w']+\s+){1,5})(?=(?:at|from)\s+\d)/i, (_m, x: string) => cap1(x)); // "put the Harper gate at 9"
  const told = t.match(new RegExp(String.raw`^(?:i|we)\s+(?:told|promised|assured)\s+((?:the\s+|my\s+)?[A-Za-z][\w']*(?:\s+[A-Z][\w']*)?)\s+(?:that\s+)?(?:i|we)(?:'d|'ll|\s+would|\s+will|\s+could|\s+can|'m going to|'m gonna)\s+((?:${VERB_RE}|be|have|get)\b.+)$`, "i"));
  if (told) { who = told[1]; t = told[2].replace(/\b(?:him|her|them)\b/i, told[1]).replace(new RegExp(String.raw`^be\s+(?:there|over|by)\s+(.{3,40}?)\s+to\s+((?:${VERB_RE})\b.+)$`, "i"), "$2 $1"); } // "I told the Lees I'd be there Friday at 10 to look at their deck"
  const pas = t.match(/^((?:the|my|our|his|her|their|all the|those|these)\s+.{2,40}?)\s+(?:still\s+|really\s+|probably\s+)?(?:needs?|has|have|ought)\s+to\s+(?:be|get)\s+([a-z]+(?:ed|one|ung|uilt)|cut|put (?:away|up|in|out)|set up|taken (?:out|down)|cleaned (?:out|up))\b(.*)$/i), pv = pas ? doing(pas[2]) ?? ({ "taken out": "take out", "put away": "put away", "put up": "put up", "put out": "put out", "put in": "put in" } as Record<string, string>)[pas[2].toLowerCase()] : null;
  if (pas && pv) t = `${pv} ${pas[1].replace(/^(The|My|Our|His|Her|Their|All|Those|These)\b/, (x) => x.toLowerCase())}${pas[3]}`; // "the radios need to be charged" → "charge the radios"
  const w = t.match(WANTS), v = w ? doing(w[4]) : null;
  if (w && v && TOWNS.test(w[1])) t = `${v} ${w[2]} ${w[3]} at ${w[1].replace(/^The /, "the ")}${w[5]}`; // "Post Falls needs the walks salted by 7"
  else if (w && v && !/^(?:i|we|he|she|they|it|you|who)$/i.test(w[1])) { who = w[1]; t = `${v} ${/^(?:their|his|her)$/i.test(w[2]) ? poss(w[1].replace(/^The /, "the ")) + " " : w[2] + " "}${w[3]}${w[5]}`; }
  return { text: t.trim() || raw, who };
}
/* Plans that are never one of a job's steps. */
const OWN_LIFE = /^(?:(?:[A-Z][\w']*'s\s+)?(?:coffee|lunch|dinner|breakfast|brunch|drinks|supper|dessert|dentist|doctor|haircut|hair appointment|check-?up|church|small group|bible study|youth group|rehearsal|date night|party|birthday|wedding|funeral|staff meeting|safety (?:team|meeting)|service|vet|pediatrician))\b/i;
/* Out and about: the next stop on the same trip. Never "then change the furnace filter". */
const ERRAND = /^(?:pick up|drop off|go|run|stop|swing|head|drive|deliver|be (?:at|there|back|home)|eat|get (?:ready|dressed|going|gas|there|back|home))\b/i;
const STATED = /^(?:(?:and|then)\s+)*(?:i'?m|i am|we'?re|we are)\s+(?!(?:out|low|almost|running)\b)/i;
/* Things made or found ahead of time, and "a babysitter for that". */
const PREP = /^(?:write|print|prep|prepare|buy|order|make|finish|study|plan|cut out|practice|pick out|find|design|type up|outline|gather|collect|put together|bake|get|wrap|pack|pick up|thaw|read|review|memorize|email|send|pull|iron|lay out|set out|write up|figure out|line up)\b/i;
const FOR_THAT = /\s+for\s+(?:that|it|them)[.\s]*$/i, BY_THEN = /\s+(?:(?:before|by)\s+(?:that|then)|before)[.\s]*$/i;
/** Who "them", "him" and "her" are: the last people he named. "Send them a quote" → "Send the Harpers a quote". */
const NAMED = /\b(?:with|[Cc]all|[Tt]ext|[Ee]mail|[Mm]essage|[Tt]ell|[Aa]sk|[Rr]emind|[Tt]hank|[Pp]ay|[Mm]eet|[Vv]isit|[Ss]ee|[Cc]ontact|[Ii]nvite|[Tt]alk to)\s+(the\s+[A-Z][a-z]+s|(?:(?:Pastor|Professor|Dr|Mr|Mrs|Ms|Coach|Uncle|Aunt)\s+)?[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?|[A-Z]{2,3})(?=\s|$|[,.:])/;
const AT_THEIRS = /\b(?:at|for)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)'s?(?=\s|$)/;
const SENT_TO = /^(?:Email|Send|Text|Give|Bring|Mail|Show|Return|Take)\b.{0,30}?\bto\s+((?:(?:Pastor|Professor|Dr|Mr|Mrs|Ms|Coach|Uncle|Aunt)\s+)?[A-Z][a-z]+|the\s+[A-Z][a-z]+s)(?=\s|$|[,.:])/;
const t0Who = (title: string) => title.match(NAMED)?.[1] ?? null;
function named(title: string, who: string | null): string {
  if (!who) return title;
  const many = /^the\s+\S+s$/i.test(who) || /\band\b/i.test(who);
  return title.replace(/^((?:give|send|call|text|email|message|tell|ask|show|pay|meet|bring|quote|invoice|remind|thank|get|let|have|contact|invite)\s+)(them|him|her)\b(?=\s+(?:come|go|look|fix|check|stop|swing|help|do|bring|take|pick|drop|sign|the|a|an|about|if|that|for|back|to|my|our|at|on|and|when|what|where|how|why|who|i|i'm|i'll|we|we're|we'll|it|it's|know|some|\d|\$|(?:sun|mon|tues|wednes|thurs|fri|satur)day|tomorrow|tonight|thanks|yes|no)\b|\s*$)/i,
    (m, v: string, pro: string) => (many === /^them$/i.test(pro) ? v + who.replace(/^The /, "the ") : m))
    .replace(/\b(to|for|with|from)\s+(them|him|her)$/i, (m, v: string, pro: string) => (many === /^them$/i.test(pro) ? `${v} ${who.replace(/^The /, "the ")}` : m));
}

/** Words he said that the row doesn't show. Two of them, and his whole sentence goes in its notes: nothing is lost. */
const SMALL_WORDS = new Set(("need needs have want gotta should going gonna that this with from about then also just really probably maybe please remind remember forget forgot tell know make sure them they their there here when what which who whom whose will would could want wants asked told said think thinking guess believe today tonight tomorrow morning afternoon evening night noon midnight early late "
  + "monday tuesday wednesday thursday friday saturday sunday january february march april june july august september october november december week month year first second third next after before every other each some more another because since until while still already back over into onto down take get got getting go went come coming put do does did done is are was were been being am and the for you your his her its our my mine we're i'm i've we've i'll we'll it's that's there's let's don't can't won't on at in by to of a an i we he she it or but so if not no yes be been supposed meeting meet appointment has had having around about like okay well time thing things stuff o'clock").split(" "));
const root = (w: string) => w.replace(/'s?$/, "").replace(/(?:ing|ed|es|s)$/, "");
function leftOut(raw: string, shown: string): boolean {
  const have = new Set(shown.toLowerCase().split(/[^a-z0-9']+/).map(root));
  const miss = raw.toLowerCase().split(/[^a-z0-9']+/).filter((w) => w.length > 2 && !SMALL_WORDS.has(w) && !/^\d+(?:st|nd|rd|th|am|pm)?$/.test(w) && !have.has(root(w)));
  return miss.length >= 2;
}
type Topic = { projectId: string | null; areaId: string | null; newKey: string | null } | null;

let n = 0;
const nid = () => `d${Date.now().toString(36)}${(n++).toString(36)}`;

/** The plan for a dump: things to put away, and any new projects to make. */
export function planDump(text: string, data: HeadData, s: HeadSettings, o: { nowMin?: number; doer?: Doer | null } = {}): DumpPlan {
  const today = C.today(), nowMin = o.nowMin ?? minutes(nowHHMM());
  const ctx = {
    weekStart: s.weekStart ?? 1, contexts: s.contexts || [],
    projects: [...data.projects.values()].filter((p) => p.status !== "done" && p.status !== "archived").map((p) => ({ id: p.id, name: p.name })),
    areas: C.areaList(data).map((a) => ({ id: a.id, name: a.name })),
  };
  const ix = buildIndex(data);
  const items: DumpItem[] = [];
  const projects: DumpProject[] = [];
  const seen = new Set<string>();
  const base = (title: string, dest: DumpDest): DumpItem => ({ id: nid(), title, dest, keep: true, when: null, due: null, time: null, tod: null, est: null, contexts: [], areaId: null, projectId: null, notes: null, newProject: null });
  const offerSaid = new Map<string, { title: string; at: number; when: string | null }>(); // a project offer's own words
  let cur = -1; // the piece being read
  const kind = (d: DumpDest) => (d === "today" || d === "date" || d === "later" ? "do" : d);
  /** Said twice is once ("call Dave… oh and call Dave tomorrow": tomorrow). Two days, or two times, are two things (Dec 29). */
  const add = (it: DumpItem) => {
    if (!it.title) return false;
    const k = `${kind(it.dest)}|${it.title.toLowerCase()}`, at = (x: DumpItem) => x.when ?? x.due;
    if (seen.has(k)) {
      const same = items.filter((x) => `${kind(x.dest)}|${x.title.toLowerCase()}` === k && (x.projectId ?? x.newProject) === (it.projectId ?? it.newProject));
      const twin = same.find((x) => !at(x) || !at(it) || (at(x) === at(it) && (!x.time || !it.time || x.time === it.time)));
      if (twin || !same.length || !(kind(it.dest) === "do" || it.dest === "event")) {
        if (twin && kind(it.dest) === "do") { if (!at(twin) && at(it)) Object.assign(twin, { when: it.when, due: it.due, dest: it.dest }); if (!twin.time && it.time && twin.when === it.when) Object.assign(twin, { time: it.time, tod: it.tod, guess: it.guess }); }
        return false;
      }
    }
    if (cur >= 0) { it.from = cur; it.said = ps[cur].text; }
    seen.add(k); items.push(it); return true;
  };

  text = text.replace(/\b(?:and\s+)?(?:somewhere in (?:there|between)|on top of (?:that|all that)|in the meantime|in the middle of (?:that|all that))\s+(?=(?:i|we)\b)/gi, "and ").replace(/\bthe\s+weekend\s+of\s+(?=(?:the\s+)?\d|(?:january|february|march|april|may|june|july|august|september|october|november|december)\b)/gi, "")
    .replace(/\b((?:(?:the|my|our)\s+|[A-Z][\w]*'s\s+)(?:[\w']+\s+){0,3}?(?:code|combo|combination|number|password))\s+(?:just\s+)?changed\s+(?:to\s+|and\s+)?(?:it'?s\s+|now\s+it'?s\s+)?(\d[\w-]*)(?:\s+now)?/gi, "$1 is $2");
  const ps = split(text);
  // How many things follow each piece in its paragraph (a new project needs a couple of steps).
  const stepsAfter = (i: number) => ps.slice(i + 1).filter((p) => !p.header && p.para === ps[i].para && !THOUGHT.test(p.text)).length;

  // "A meeting at 9 with Seth and then one at 2 with Chris tomorrow": the day at the end is for both.
  const trailDay = (i: number): string | null => {
    if (!timeIn(ps[i].text) || dayIn(ps[i].text, today)) return null;
    for (let j = i + 1; j < ps.length && ps[j].sent === ps[i].sent && !ps[j].header; j++) { const d = dayIn(ps[j].text, today); if (d) return timeIn(ps[j].text, d) ? d.day : null; }
    return null;
  };

  let para = -1, sent = -1;
  let paraTopic: Topic = null, sentTopic: Topic = null;
  let paraDate: { when: string | null; due: string | null; tod: string | null } | null = null;
  let sentDate: { when: string | null; due: string | null; tod: string | null } | null = null;
  let lastWhen: string | null = null, lastObject: string | null = null;
  let lastSent = -1, lastWd = false;
  let lastPlan: { day: string; id: string; title: string } | null = null, lastTimed = false;
  let offCtx: string | null = null; // a day off he's getting ready for
  let story = false; // he's telling his morning, one thing after the other
  let forWho: string | null = null; // "for the Hendersons": whose job the next few things are
  let lastSpot = "", dueFor: string | null = null; // "for church"; and the day a run of things has to be ready by
  let lastDay: string | null = null, lastWho: string | null = null; // the day he's talking about, and who (in this paragraph)
  let sentSoft = false, leadAt = -9; // the topic came from a passing mention, or was said in the middle of a breath
  const sameJob = (t: string, i: number) => i === leadAt + 1 || ON_THE_JOB.test(t) || /\b(?:him|her|them|their|it)\b/i.test(t);
  let prayAt = -9; // the last piece that was a prayer, or about one
  let pendingNote: string | null = null; // "the deck stain is peeling…" waits for the next thing
  let readyBy: string | null = null, snowy: string | null = null; // "it might snow Friday, so…"; "if it snows tonight I need to be there at 5" is 5 in the morning
  let paraShop = false; // under a "Groceries:" header, bare things are shopping
  const newProject = (name: string, outcome: string | null, hint: string): DumpProject => {
    const key = "new" + projects.length;
    const pr: DumpProject = { key, name, areaId: areaFor(name + " " + hint, ix), outcome, deadline: null, on: true };
    projects.push(pr);
    return pr;
  };
  const DOW = WEEKDAYS[new Date(today + "T12:00:00Z").getUTCDay()];
  /** "Tuesday", said on a Tuesday: he'd have said today. So it's next week's (his plans do the same). */
  const later7 = (day: string | null, w: string): string | null => (day === today && new RegExp(`\\b${DOW}\\b`, "i").test(w) && !/\b(?:today|tonight|this\s+(?:morning|afternoon|evening|sun|mon|tue|wed|thu|fri|sat))/i.test(w) ? C.addDays(today, 7) : day);
  const noteOn = (it: DumpItem | undefined, line: string) => { if (it) it.notes = it.notes ? `${it.notes}\n${line}` : line; };
  const prevItem = () => [...items].reverse().find((x) => x.dest !== "thought" && x.dest !== "shop" && x.dest !== "fact" && x.dest !== "do");
  const paraText = (pi: number) => ps.filter((x) => x.para === pi).map((x) => x.text).join(" ");

  /** A header (said with ":" or as a short lead-in) sets the topic or the day. Returns true when it was one. */
  const takeHeader = (rawHeader: string, i: number, scope: "para" | "sent", lead: boolean): boolean => {
    const h = rawHeader.replace(HEAD_LEAD, "").replace(HEAD_TAIL, "").replace(/\b(?:the|stuff|things|to ?dos?|list)\b/gi, " ").replace(/\s+/g, " ").trim().replace(HEAD_LEAD, "").trim();
    if (!h) return lead ? false : true;
    const parsed = C.parseQuickAdd(dateWords(h), ctx);
    const date = { when: (parsed.fields.when as string) ?? null, due: (parsed.fields.due as string) ?? null, tod: (parsed.fields.tod as string) ?? null };
    const rest = parsed.title.trim();
    if (!rest && (date.when || date.due)) { if (scope === "para") paraDate = date; else sentDate = date; return true; }
    const home = matchHome(rest || h, ix, true);
    const setTopic = (t: Topic) => { sentSoft = false; leadAt = i; if (scope === "para" && lead && t?.projectId) { sentTopic = t; sentSoft = true; } else if (scope === "para") paraTopic = t; else { sentTopic = t; paraTopic = t; } };
    if (date.when || date.due) { if (scope === "para") paraDate = date; else sentDate = date; }
    if (home.projectId) {
      setTopic({ projectId: home.projectId, areaId: home.areaId, newKey: null });
      // What's left after the project's own words is the thing being talked about: "kitchen backsplash".
      const pInfo = ix.projects.find((x) => x.p.id === home.projectId)!;
      const left = (rest || h).split(/\s+/).filter((w) => !pInfo.keys.has(stem(norm(w))) && !STOP.has(w.toLowerCase()) && !/^(?:project|job)$/i.test(w));
      if (left.length && left.length <= 4) lastObject = "the " + left.join(" ").toLowerCase();
      return true;
    }
    // "Work:", "Home stuff:", "Church:" — an area by a word of its name.
    const word = norm(rest || h);
    const byName = ix.areas.find((a) => norm(a.name).split(/[^a-z]+/).filter((w) => w.length >= 4).includes(word));
    // A job for someone ("Fence for the neighbors") or a job word ("Kitchen remodel") is a new project, not just its area.
    const jobby = /\s(?:for|at)\s|\b(?:job|project|remodel|reno|renovation|build|install|repair|deck|fence|bathroom|kitchen|basement|shed|roof|addition|patio|landscaping|flooring|siding|garage)\b/i.test(rawHeader);
    const areaId = byName?.id ?? (jobby && !lead ? null : lead && !/^(?:for|on|about|as for|regarding|re)\b/i.test(rawHeader.replace(/^(?:ok(?:ay)? so|so|and)\s+/i, "")) ? null : home.areaId);
    if (areaId) { setTopic({ projectId: null, areaId, newKey: null }); return true; }
    if (/^(?:groceries|grocery list|shopping|shopping list|store|grocery store|costco|winco|walmart)$/i.test(word)) { paraShop = true; return true; }
    if (lead) return !!(date.when || date.due) && !rest;
    if (!NOT_PROJECT.test(word) && stepsAfter(i) >= 2) {
      const pr = newProject(projectName(rawHeader.replace(HEAD_TAIL, "").replace(/\s+(?:project|job)$/i, "")), null, paraText(ps[i].para));
      setTopic({ projectId: null, areaId: pr.areaId, newKey: pr.key });
    }
    return true;
  };

  const nx1 = (i: number): string | undefined => (ps[i + 1] && !ps[i + 1].header && ps[i + 1].para === ps[i].para ? ps[i + 1].text : undefined);
  for (let i = 0; i < ps.length; i++) {
    const pc = ps[i]; cur = i;
    if (pc.para !== para) { para = pc.para; paraTopic = null; paraDate = null; lastObject = null; lastWhen = null; paraShop = false; pendingNote = null; lastDay = null; lastWho = null; forWho = null; story = false; }
    if (pc.sent !== sent) {
      sent = pc.sent; sentTopic = null; sentSoft = false; sentDate = null;
      // A new sentence about something else ends a header's topic.
      if (paraTopic && !pc.header) {
        const whole = ps.filter((x) => x.sent === sent && !x.header).map((x) => x.text).join(" ");
        const own = matchHome(whole, ix);
        if (/^(?:also|oh and|another thing|separately|unrelated|on another note|other stuff|random)\b/i.test(whole)
          || (own.projectId && own.projectId !== paraTopic.projectId)
          || (!paraTopic.projectId && own.areaId && own.areaId !== paraTopic.areaId)) paraTopic = null;
      }
    }

    /* --- headers: "Backyard:", "For the Jon Wolfe project,", "Tomorrow:" --- */
    if (pc.header) { takeHeader(pc.header, i, "para", false); continue; }

    // "…on the 6th, and Abby has the dentist the same day at 2", "…so no study that night": the day he just said.
    if (lastDay && lastDay > today && /\bthe\s+(?:day|night|morning|evening)\s+before(?:\s+(?:that|then))?[.\s]*$/i.test(pc.text)) { const b = C.addDays(lastDay, -1), p = pc.text.match(/\bthe\s+(day|night|morning|evening)\s+before/i)![1].toLowerCase(), w = b <= today ? "today" : C.longLabel(b).replace(/^\w+, /, ""); pc.text = pc.text.replace(/\bthe\s+(?:day|night|morning|evening)\s+before(?:\s+(?:that|then))?[.\s]*$/i, `${w === "today" ? w : `on ${w}`}${p === "day" ? "" : ` ${p === "morning" ? "in the morning" : "in the evening"}`}`); }
    if (lastDay && lastDay > today && /\b(?:the|that)\s+same\s+day\b|\bthat\s+(?:day|night|morning|afternoon|evening)\b(?!\s+(?:i|we|he|she|they|it)\b)/i.test(pc.text)) {
      const d = C.diffDays(today, lastDay) < 7 ? cap1(WEEKDAYS[new Date(lastDay + "T12:00:00Z").getUTCDay()]) : C.longLabel(lastDay).replace(/^\w+, /, "");
      pc.text = pc.text.replace(/\b(?:on\s+)?(?:the|that)\s+same\s+day\b/i, `on ${d}`).replace(/\b(on\s+)?that\s+(day|night|morning|afternoon|evening)\b/i, (_m, on: string | undefined, p: string, at: number, all: string) => `${on && /\b(?:turn|put|switch|keep|leave|get)\b[^,.;]*$/i.test(all.slice(0, at)) ? "on " : ""}on ${d}${/day/i.test(p) ? "" : ` ${p.toLowerCase()}`}`);
    }
    if (/^(?:(?:and|also|oh)\s+)*(?:please\s+)?(?:don'?t|do not)\s+forget\s+(?:that\s+|about\s+)?(?!to\b)(?=.+\s(?:is|are|starts?|has|we\s+have|i\s+have|it'?s)\s)/i.test(pc.text)) pc.text = pc.text.replace(/^(?:(?:and|also|oh)\s+)*(?:please\s+)?(?:don'?t|do not)\s+forget\s+(?:that\s+|about\s+)?/i, "");
    const said = asTask(pc.text.replace(CHATTER, "").replace(/^(?=(?:need to|have to|gotta|got to)\s)/i, "I "), lastWho); // "I also need to stack…": the "I" went with "also"
    let raw = said.text;
    if (said.who) lastWho = caps(said.who, ix.known);
    const asker = raw.match(ASKED)?.[0].match(/^((?:(?:Pastor|Professor|Dr|Mr|Mrs|Ms|Coach|Uncle|Aunt)\.?\s+)?[A-Z][a-z]+(?:\s+(?!asked|wants)[A-Z][a-z]+)?)/);
    if (asker && !/^(?:I|We|He|She|They|It|The|My)$/.test(asker[1])) lastWho = asker[1];
    // "I studied an hour on the Greek paper, I still need about 4 more hours and it's due January 9th": that's a study plan.
    const more4 = o.doer && raw.match(/^(?:i|we)(?:'ve|\s+still|\s+probably|\s+have|\s+need|\s+got)+\s+(?:about\s+|maybe\s+|like\s+|around\s+|another\s+)*(\w+(?: and a half)?)\s+(?:more\s+)?hours?(?:\s+left)?(?:\s+on\s+it)?$/i), was = more4 ? items[items.length - 1] : null;
    if (more4 && was?.act?.k === "studied" && was.act.what) {
      const mins = minsSaid(`${more4[1]} hours`), dueAt = nx1(i)?.match(/^(?:and\s+)?it'?s\s+due\s+(.+)$/i), d = dueAt ? dayIn(dueAt[1], today) : null;
      if (mins && d) { const t = cap1(caps(was.act.what.replace(/^(?:the|my)\s+/i, ""), ix.known)); add({ ...base(`${t}: ${mins / 60} more hours, due ${C.relLabel(d.day)}`, "do"), act: { k: "study", title: t, due: d.day, mins }, hint: "Plans study time before it's due", src: `${pc.text} ${nx1(i)}` }); i++; continue; }
    }
    if (lastWho && /^(?:and\s+)?(?:he|she|they)\s+(?:still\s+)?owes?\s+(?:me|us)\b/i.test(pc.text)) pc.text = pc.text.replace(/^(?:and\s+)?(?:he|she|they)\b/i, lastWho); // "I owe my brother 40 bucks and he owes me a tree stand"
    { const kin = pc.text.match(/\b(?:owe|pay|call|text|ask|tell|with|for|from|to|see|help)\s+(my\s+(?:brother|sister|mom|dad|wife|son|daughter|uncle|aunt|cousin|boss|neighbor|friend)(?:-in-law|\s+in\s+law)?)\b/i); if (kin) lastWho = kin[1].toLowerCase(); }
    // "First we will wake up and check the meat": getting up, with no time, is only where the list starts.
    if (/^(?:(?:first|then|and|so|okay|ok|well|i|we|i'm|we're|will|i'll|we'll|need to|have to|gonna|going to|just)\s+)*(?:wake|get)\s+up(?:\s+(?:first|in the morning|and at ?'?em))?[.\s]*$/i.test(pc.text) && nx1(i)) continue;
    if (nx1(i) && /^(?:(?:and|so|okay|ok)\s+)*(?:[A-Z][\w']*'s|my\s+[\w']+(?:'s)?|our|the)\s+(?:[\w']+\s+){0,2}?(?:birthday|anniversary|wedding|shower|party|trip|holidays?|christmas|easter)\s+(?:is|are)\s+(?:coming\s+up|almost\s+here|around\s+the\s+corner|getting\s+close)(?:\s+(?:soon|fast|quick))?[.\s]*$/i.test(pc.text)) { pendingNote = (pendingNote ? pendingNote + " " : "") + cap1(pc.text.replace(/^(?:(?:and|so|okay|ok)\s+)+/i, "").replace(/[.\s]+$/, "")) + "."; continue; }
    // "Somebody left a couch by the dumpster, so I have to figure out what to do with that": the couch
    { const left = pc.text.match(/^(?:and\s+)?(?:somebody|someone|they)\s+(?:left|dropped(?: off)?|dumped|put)\s+(?:a|an|their|some)\s+([\w']+(?:\s+(?!(?:in|on|at|by|near|under|behind|out|next)\b)[\w']+)?)\b/i); if (left && nx1(i)) { lastObject = `the ${left[1].toLowerCase()}`; pendingNote = (pendingNote ? pendingNote + " " : "") + cap1(pc.text.replace(/^and\s+/i, "").replace(/[.\s]+$/, "")) + "."; continue; } }
    // "…and somebody left the lights on in the gym": worth a note, not a thing to do by itself.
    if (/^(?:and\s+)?(?:somebody|someone)\s+(?:left|took|broke|spilled|forgot|dropped)\b/i.test(pc.text) && !MUST.test(pc.text) && prevItem()) { noteOn(prevItem(), cap1(pc.text.replace(/^and\s+/i, "").replace(/[.\s]+$/, "")) + "."); continue; }
    // "The W-2s should be coming, so watch for that"
    { const due = pc.text.match(/^(?:and\s+)?((?:the|my|our)\s+[\w'-]+(?:\s+[\w'-]+){0,2}?)\s+should\s+be\s+(?:coming|here|arriving|in|ready|delivered)\b/i); if (due && nx1(i)) { lastObject = due[1].replace(/^(The|My|Our)\b/, (w) => w.toLowerCase()); pendingNote = (pendingNote ? pendingNote + " " : "") + cap1(pc.text.replace(/^and\s+/i, "").replace(/[.\s]+$/, "")) + "."; continue; } }
    // "Pray for John. His knee is bad." / "…and his wife is pregnant": about the one he's praying for, not about the next thing.
    { const l = items[items.length - 1]; if (l && /^pray\s+(?:for|about|over)\b/i.test(l.title) && prayAt === i - 1 && ps[i - 1]?.para === pc.para && /^(?:(?:and|but|because|cuz)\s+)?(?:he|she|they|it|his|her|their)\b/i.test(pc.text) && !/\b(?:me|us)\s+to\b/i.test(pc.text) && !MUST.test(pc.text)) { noteOn(l, cap1(pc.text.replace(/^(?:and|but|because|cuz)\s+/i, "").replace(/[.\s]+$/, "")) + "."); prayAt = i; continue; } }
    if (/^(?:(?:and|also|then|i need to|let'?s|please)\s+)*pray\s+(?:for|about|over)\b/i.test(pc.text)) prayAt = i;
    // "I'm off Friday", "skip the gym today", "paid Chase": for Perch to do, not for his list (Dec 29).
    const dg: ReturnType<Doer> = o.doer && !(sentTopic ?? paraTopic)?.projectId && !(sentTopic ?? paraTopic)?.newKey ? o.doer(pc.text, { day: ((sentDate ?? paraDate) as { when: string | null } | null)?.when ?? (pc.linked ? lastWhen : null) ?? trailDay(i) ?? (pc.fresh ? null : lastDay), so: !!ps[i + 1]?.so && ps[i + 1].para === pc.para }) : null;
    if (dg === "drop") continue;
    if (dg === "back") { const l = items[items.length - 1]; if (l && ps[l.from ?? 0]?.para === pc.para) { items.pop(); seen.delete(`${kind(l.dest)}|${l.title.toLowerCase()}`); } continue; }
    if (NOTHING.test(raw.replace(/[.,\s]+$/, "")) || ONLY_REMARK.test(pc.text.replace(CHATTER, ""))) continue;
    if (dg && "fact" in dg) { add({ ...base(cap1(fixDates(dg.fact, today)), "fact"), src: pc.text }); const nm: RegExpMatchArray | null = dg.fact.match(/\bname is ([A-Z][\w']*)/); if (nm) lastWho = nm[1]; continue; }
    if (dg) {
      const all: Doing[] = Array.isArray(dg) ? dg : [dg], his = cap1(pc.text.replace(CHATTER, "").replace(LINKED_START, "").replace(/[.\s]+$/, ""));
      for (const g of all) if (!items.some((x) => x.act && JSON.stringify(x.act) === JSON.stringify(g.act))) add({ ...base(g.title ?? his, "do"), act: g.act, hint: g.hint, src: pc.text });
      // What comes next is still about that day and that person: "Wednesday I'm working 7 to 3:30, then I have to run to the
      // Garcias'", "I'm off Friday so I want to build the shed". Not "I'm off Friday and we're out of milk": that's only news.
      const a: Intent = all[0].act, day: string | null = "day" in a && typeof a.day === "string" && ["day", "shift", "skip", "keep", "move", "clearday", "wake"].includes(a.k) && !!dayIn(pc.text, today) ? a.day : null, many = a.k === "day" && !!a.to;
      const first = new RegExp(`^(?:(?:and|so|then|okay|ok|well|oh)\\s+)*(?:on\\s+|this\\s+|next\\s+)?(?:${DAY_WORD})\\b`, "i").test(pc.text);
      if (day && !many) lastDay = day; if (day && !many && (first || a.k === "wake" || ps[i + 1]?.linked || (a.k === "day" && (ps[i + 1]?.so || a.kind !== "off")))) { lastDay = day; const d: { when: string | null; due: string | null; tod: string | null } = { when: day, due: null, tod: null }; if (a.k === "day" && ps[i + 1]?.so) { paraDate = d; offCtx = a.kind === "off" ? day : null; } else if (first || a.k === "wake" || (a.k === "day" && a.kind !== "off")) sentDate = d; }
      const nmd = pc.text.match(NAMED)?.[1]; if (nmd) lastWho = nmd; if (all[0].who) lastWho = caps(all[0].who, ix.known); if (a.k === "keepdate" && a.date.who) lastWho = caps(a.date.who, ix.known); if (a.k === "waiting") lastWho = caps(a.who, ix.known);
      if (a.k === "headsup") { lastObject = a.title.replace(/\s+(?:expires?|is expiring|runs? out|opens?|closes?|renews?|is up|lapses?)\b.*$/i, "").replace(/^(?:My|Our|The)\b/, (w) => w.toLowerCase()); if (!/^(?:my|our|the)\b/i.test(lastObject)) lastObject = `my ${lastObject.charAt(0).toLowerCase()}${lastObject.slice(1)}`; if (BY_THEN.test(ps[i + 1]?.text ?? "")) lastDay = a.due; }
      lastWhen = null; continue;
    }
    { const too = items[items.length - 1]?.due && ps[i - 1] && /\bdue\b/i.test(ps[i - 1].text) ? raw.match(new RegExp(String.raw`^(?:and\s+)?((?:(?:the|my|our)\s+)?[a-z]+(?:\s+[a-z]+)?)\s+(is|are)\s+(?:on\s+)?((?:${DAY_WORD})\b.*)$`, "i")) : null; if (too) raw = `${too[1]} ${too[2]} due ${too[3]}`; } // "…is due the 3rd and insurance is the 10th"
    if (o.doer) {
      // "Marty got back to me, he can do lunch Friday at noon at Java": lunch with Marty.
      const back = raw.match(/^((?:(?:the|my)\s+)?[\w'.]+(?:\s+[A-Z][\w']+)?)\s+(?:finally\s+|just\s+)?(?:got back to me|(?:called|texted|emailed|wrote)(?:\s+me)?\s+back|replied|answered|responded)$/i);
      if (back && person(back[1])) { lastWho = caps(back[1].replace(/^(The|My)\b/, (w) => w.toLowerCase()), ix.known); pendingNote = (pendingNote ? pendingNote + " " : "") + cap1(raw) + "."; continue; }
      const can = raw.match(/^(?:he|she|they)(?:'s|'re)?\s+(?:can|could|will|is|are|wants?\s+to|would like to|good for|free for|up for)?\s*(?:do|make|meet\s+(?:me\s+)?for|get|have|grab|free for|good for|up for)?\s*(lunch|coffee|breakfast|dinner|brunch|supper|a meeting|a call)\s+(.+)$/i), cp: ReturnType<typeof planOf> = can && lastWho ? planOf(`${can[1].replace(/^a /i, "")} with ${lastWho} ${can[2]}`, today, { nowMin, day: lastDay }) : null;
      if (cp?.start) { if (add({ ...base(caps(cp.title, ix.known), "event"), when: cp.day, time: cp.start, end: cp.end, est: cp.end ? minutes(cp.end) - minutes(cp.start) : 60, place: cp.place, who: cp.who, guess: !!cp.guess, notes: pendingNote })) { pendingNote = null; lastDay = cp.day; lastWhen = null; lastPlan = { day: cp.day, id: items[items.length - 1].id, title: cp.title }; } continue; }
      // "They're due tomorrow": the thing just said.
      const theirs = raw.match(/^(?:they'?re|they are|it'?s|both are|those are)\s+due\s+(?:back\s+)?(?:by\s+|on\s+|at\s+)?(.+)$/i), td = theirs ? (/^(?:midnight|noon|\d)/i.test(theirs[1]) && !dayIn(theirs[1], today) ? today : dayIn(theirs[1], today)?.day ?? null) : null, tp = td ? prevItem() : undefined;
      if (td && tp) { if (!tp.due) tp.due = td; if (tp.dest === "later") tp.dest = "date"; continue; }
      // "They want butcher block instead of quartz", "the Wolfes changed their mind", "I want 200 for it": good to know, not to do.
      const news = !MUST.test(raw) && (/^(?:they|he|she|(?:the\s+)?[A-Z]\w+)\s+(?:changed|decided|picked|chose|turned|went with|likes?|loves?|hates?|said yes|said no|prefers?)\b/.test(raw) || (/^(?:they|he|she)\s+wants?\s+(?!to\b|me\b|us\b)/i.test(raw) && !/\b(?:[a-z]{2,}ed|done|cut|hung|built|set up|to know)\b/i.test(raw)) || /^(?:they|he|she)\s+needs?\s+the\s+\w+\s+(?:from|at|on|until|till)\s/i.test(raw) || /^(?:i|we)\s+want\s+\$?\d[\d,]*(?:\s+(?:dollars|bucks))?\s+(?:for|on)\s+(?:it|that|them)$/i.test(raw));
      if (news) { const line = cap1(raw.replace(/[.\s]+$/, "")) + ".", pv = prevItem(); if (/^(?:i|we)\s+want/i.test(raw) && pv) noteOn(pv, line); else if (nx1(i)) pendingNote = (pendingNote ? pendingNote + " " : "") + line; else if (pv) noteOn(pv, line); else add(base(line.replace(/\.$/, ""), "thought")); continue; }
      if (/^(?:i|we)\s+haven'?t\s+[a-z]+\b.*\b(?:in\s+(?:a\s+while|forever|ages|(?:a\s+few\s+|a\s+couple\s+)?(?:weeks|months|years))|lately|since\b.*)$/i.test(raw) && nx1(i)) { const kin = raw.match(/\b(my\s+\w+)\b/i); if (kin) lastWho = kin[1].toLowerCase(); pendingNote = (pendingNote ? pendingNote + " " : "") + cap1(raw) + "."; continue; }
      // "The internet bill went up, so look into that"
      const rose = raw.match(/^((?:the|my|our)\s+.{3,30}?)\s+(?:went\s+(?:up|down|bad|out)|came\s+(?:in|back)|got\s+(?:cut|shut|turned)\s+off|ran\s+out)(?:\s+again)?$/i); if (rose && nx1(i)) { lastObject = rose[1].toLowerCase(); pendingNote = (pendingNote ? pendingNote + " " : "") + cap1(raw) + "."; continue; }
      const into = lastObject ? raw.match(/^(?:so\s+)?(look|check|watch|wait|ask|deal|follow up|keep an eye)\s+(into|on|at|up on|for|out for|about|with)\s+(?:that|it|this|them|those)$/i) : null; if (into) { add({ ...base(caps(cap1(`${into[1].toLowerCase()} ${into[2].toLowerCase()} ${lastObject}`), ix.known), "later"), notes: pendingNote }); pendingNote = null; lastWhen = null; continue; }
      if (/^let'?s\s+not\b/i.test(raw) && nx1(i)) { pendingNote = (pendingNote ? pendingNote + " " : "") + cap1(raw) + "."; continue; } // "let's not do the zoo, it's too cold, so find something indoors"
      const put = raw.match(/^(?:i|we)(?:(?:'ve| have) been (?:putting off|avoiding|procrastinating on)|\s+(?:didn'?t|never|couldn'?t)\s+(?:get to|get around to|finish|do|make it to))\s+((?:the|my|our)\s+.{3,40}?)(?:\s+(?:today|yet|tonight|this week|yesterday))?$/i);
      if (put && nx1(i)) { lastObject = put[1].toLowerCase(); pendingNote = (pendingNote ? pendingNote + " " : "") + cap1(raw) + "."; continue; }
      if (/^nothing (?:till|until|else|before|after|going on)\b/i.test(raw)) { if (prevItem()) noteOn(prevItem(), cap1(raw) + "."); continue; }
      // "Tonight, after the baby goes down, sit with Abby": the when goes in the note, the thing to do comes first.
      const fr = raw.match(new RegExp(String.raw`^((?:${DAY_WORD})\s+)?((?:after|once|when|before)\s+(?:the baby|the kids|micah|abby|he|she|they|dinner|lunch|church|work|school|breakfast|supper)(?:'s|\s+is|\s+are|\s+goes|\s+gets|\s+go)?(?:\s+(?:down|asleep|in bed|to bed|to sleep|home|up|gone|off work))*)\s+(?=(?:i\s+|we\s+)?(?:${VERB_RE})\b)(.+)$`, "i"));
      if (fr) { raw = `${fr[3]}${fr[1] ? ` ${fr[1].trim()}` : ""}`; pendingNote = (pendingNote ? pendingNote + " " : "") + cap1(fr[2]) + "."; }
    }
    // How things are, not something to do (Dec 29): "I've got a lot going on this week", "the baby has a fever", "if it snows…",
    // "it might snow Friday". It goes with what he does about it, or stays a thought.
    const nx = ps[i + 1], more = !!nx && !nx.header && nx.para === pc.para && !nx.fresh;
    if (FULL_UP.test(raw) && !MUST.test(raw)) continue;
    const told = cap1(raw.replace(/^(?:and|but|so)\s+/i, "").replace(/[.\s]+$/, "")) + ".", state = !MUST.test(raw) && (HEALTH.test(raw) || SKY.test(raw) || /\s(?:is|are|'s)\s+(?:out of town|away|gone|on vacation|out|off)\s+(?:(?:all|most of)\s+)?(?:this|next)\s+(?:week|month)$/i.test(raw));
    readyBy = pc.so ? readyBy : null; const snow = /\b(?:snow|ice|icy|freez)/i.test(raw) ? dayIn(raw, today)?.day ?? null : null;
    const ifWho = raw.match(/^(?:if|when|once|unless)\s+((?:(?:Pastor|Mrs?|Ms|Dr)\.?\s+)?[A-Z][a-z]+|[A-Z]{2,3})\s/); if (ifWho && person(ifWho[1])) lastWho = ifWho[1]; // "if Dave calls, tell him…"
    if (state || (more && IF_ONLY.test(raw) && !MUST.test(raw))) { if (more && SKY.test(raw)) readyBy = dayIn(raw, today)?.day ?? null; if (more && /\b(?:snow|ice|icy|freez)/i.test(raw)) snowy = /\b(?:tonight|overnight)\b/i.test(raw) ? C.addDays(today, 1) : snow ?? ""; if (more && (nx.so || IF_ONLY.test(raw))) pendingNote = (pendingNote ? pendingNote + " " : "") + told; else if (state) add(base(C.cap4(raw.replace(/[.\s]+$/, "")), "thought")); continue; }
    // "Mrs. Harper called about the gate", "got a voicemail from Dave about the deck": call them back, unless he says next what he'll do.
    const rung = raw.match(CALLED) ?? raw.match(GOT_CALL), ring = rung && person(rung[1]) ? rung : null;
    if (ring && !(more && (nx.so || /\b(?:he|she|they|him|her|them)\b|^(?:i|we)\s+(?:need|have|should|gotta)|\bback\b/i.test(nx.text)))) {
      const who = caps(ring[1].replace(/^(The|My|Our)\b/, (w) => w.toLowerCase()), ix.known), own = matchHome(raw, ix); lastWho = who;
      add({ ...base(`Call ${who} back${ring[2] ? ` about ${caps(ring[2].replace(/[.\s]+$/, ""), ix.known)}` : ""}`, (sentDate ?? paraDate)?.when ? ((sentDate ?? paraDate)!.when! <= today ? "today" : "date") : "later"), when: (sentDate ?? paraDate)?.when ?? null, projectId: own.projectId, areaId: own.areaId, notes: pendingNote }); pendingNote = null; lastWhen = null; continue;
    }
    // "…so do that today", "put those on my list for tomorrow": when, for what he just said.
    const meta = raw.match(/^(?:so\s+)?(?:(?:i|we)\s+(?:need|have|want)\s+to\s+)?(?:do|get|handle|knock\s+out|take\s+care\s+of|put|add|write|block|mark)\s+(that|it|this|them|those|these|all\s+(?:of\s+)?(?:that|those|this))(?:\s+(?:done|finished|handled|down|on|onto|in|to|off|out))*(?:\s+(?:my|the|our)\s+(?:to-?do\s+)?(?:list|calendar|schedule|plate))?(?:\s+(?:for|on|by))?(?:\s+(.+))?$/i);
    if (meta && prevItem() && (meta[2] ? onlyWhen(meta[2]) : /\b(?:list|calendar|schedule|plate)$|\b(?:put|write|get|add|block|mark)\s+(?:that|it|this|those|them)\s+(?:down|on|in|off|out)$/i.test(raw))) {
      const md = meta[2] ? dayIn(meta[2], today) : null, many = !/^(?:that|it|this)$/i.test(meta[1]);
      if (md) for (const x of (many ? items.filter((y) => y.dest !== "shop" && y.dest !== "fact" && y.dest !== "thought" && y.dest !== "event" && y.dest !== "do") : [prevItem()!])) if (!x.when && !x.due) { x.when = md.day; x.dest = md.day <= today ? "today" : "date"; if (md.day <= today) x.when = today; }
      if (md) lastDay = md.day; continue;
    }
    // "Tomorrow is my day off so I want to…": the day for what follows, not a thing to do (Dec 29)
    const off = raw.match(/^(?:(today|tomorrow|(?:this\s+|next\s+|on\s+)?\w+day)\s+(?:is|'s)\s+(?:my|our|a|the)\s+(?:day off|off day|free day|sabbath|big day|only day (?:off|free)))\b[\s,.]*$/i) ?? raw.match(/^(?:i'?m|i am|we'?re|we are)\s+off\s+(today|tomorrow|(?:on\s+|this\s+|next\s+)?\w+day)$/i) ?? raw.match(/^((?:(?:i|we)\s+have\s+|i've got\s+)?(?:today|tomorrow|(?:on\s+|this\s+|next\s+)?\w+day))\s+off$/i);
    const offDay = off ? dayIn(off[1], today) : null;
    // "Tomorrow is my day off so I want to…", "Friday I'm off…". "I'm off Friday and we're out of milk" is only news.
    if (offDay) { if (ps[i + 1]?.so || new RegExp(`^(?:(?:and|so|then|okay|ok|well|oh)\\s+)*(?:on\\s+|this\\s+|next\\s+)?(?:${DAY_WORD})\\b`, "i").test(raw)) paraDate = { when: offDay.day, due: null, tod: null }; lastDay = offDay.day; continue; }
    // "Remember the PF filter is 20x25x4": Perch keeps it, it isn't a thing to do (Dec 26). Plain "X is Y" only when it's
    // clearly a thing to look up and he isn't in the middle of a job (then it's a detail of the job, as before).
    if (SECRET.test(raw) && rememberOf(raw)) { add(base(C.cap4(raw.replace(/[.\s]+$/, "")), "thought")); continue; } // a password is never kept as a fact, and never rides along on another task
    const kept = SECRET.test(raw) ? null : rememberOf(raw);
    if (kept && (kept.strong || (!paraTopic && !sentTopic && !pendingNote && LOOKUP.test(kept.text)))) { add({ ...base(cap1(fixDates(kept.text, today)), "fact"), src: raw }); const ob = kept.text.match(/^((?:the|my|our)\s+[\w' -]{3,30}?)\s+(?:is|are|takes?)\s/i); if (ob) lastObject = ob[1].toLowerCase(); if (!paraTopic && !sentTopic) lastWhen = null; continue; }
    // "grocery list eggs, coffee…", "from costco: …"
    const gl = raw.match(/^(?:(?:my |the |a )?(?:(?:grocery|shopping) (?:list|run|trip)|(?:store|costco|winco|walmart) (?:run|list))|groceries|from the store|at the store|(?:from|at) (?:costco|winco|walmart|fred meyer))(?:\s+for\s+(?:the|this|next)\s+week)?(?:\s+(?:is|includes|today is))?\s*:?\s+(.+)$/i);
    if (gl) { paraShop = true; raw = gl[1]; }
    // A short lead-in with no action: "backyard update", "for church sunday", "jon wolfe kitchen backsplash", "ok so tomorrow".
    const bare = raw.replace(LINKED_START, "").replace(HEAD_LEAD, "").replace(HEAD_TAIL, "");
    const forIts = raw.replace(/^(?:(?:and|then|also|but)\s+)+(?=(?:for|on)\s)/i, "");
    if (words(raw) <= 7 && !LINKED_START.test(forIts) && !isVerb(bare.split(/\s+/)[0]) && !/\b(?:i|we|need|needs|have|gotta|should|must|want|wants|is|are|has|was|called|texted|emailed|paid|said|says|asked|came|canceled|cancelled|sent|replied|moved)\b/i.test(bare) && !SHOP_LEAD.test(bare)) {
      const proj = matchHome(bare, ix).projectId;
      const leadDate = C.parseQuickAdd(dateWords(bare), ctx);
      const onlyDate = !leadDate.title.trim() && !!(leadDate.fields.when || leadDate.fields.due);
      const forLead = /^(?:ok(?:ay)?\s+so\s+|so\s+)?(?:as for|for|on|about|regarding|re)\s/i.test(forIts);
      // "Jon Wolfe kitchen backsplash", "backyard update": it starts with the thing. "Work on the shed" is something to do, and so is anything with nothing after it.
      const itsName = proj ? tokens(bare)[0] : null, names = !!itsName && ix.projects.some((x) => x.p.id === proj && x.keys.has(itsName)) && !/^work\b/i.test(bare);
      if ((names || onlyDate || forLead || (!proj && HEAD_TAIL.test(raw))) && (onlyDate || stepsAfter(i) >= 1) && takeHeader(forIts, i, pc.first ? "sent" : "para", true)) continue;
    }

    // A day said first covers the sentence: "Sunday I need to print… and set up…".
    if (pc.first) {
      const lead = C.parseQuickAdd(dateWords(raw), ctx);
      const tk = lead.tokens.find((t) => t.type === "when" || t.type === "due");
      const rp = lead.tokens.find((t) => t.type === "repeat" && t.start <= 3);
      // Only a said part of day carries over ("wednesday night"), not one guessed from a time ("at 7").
      const todWord = /\b(?:evening|night|tonight)\b/i.test(raw) ? "evening" : /\bafternoon\b/i.test(raw) ? "afternoon" : /\bmorning\b/i.test(raw) ? "morning" : null;
      if (tk && tk.start <= 3 && !rp) sentDate = { when: later7((lead.fields.when as string) ?? null, raw), due: later7((lead.fields.due as string) ?? null, raw), tod: todWord };
    }

    const itsOn = raw.match(/^(?:and\s+)?it'?s\s+(.+)$/i), itsDay = itsOn ? dayIn(itsOn[1], today) : null;
    if (itsOn && itsDay && itsDay.a <= 6 && prevItem()) { // "…a gift for the baby shower and it's on Sunday at 2", "wish him a happy birthday it's tomorrow"
      const pv = prevItem()!; if (!pv.when && !pv.due) { if (PREP.test(pv.title)) pv.due = itsDay.day; else pv.when = itsDay.day; pv.dest = !pv.due && itsDay.day <= today ? "today" : "date"; }
      if (words(itsOn[1]) > 1) noteOn(pv, cap1(raw.replace(/^and\s+/i, "").replace(/[.\s]+$/, "")) + "."); lastDay = itsDay.day; continue;
    }
    // "I've got coffee with Marty Friday at 9 at Java": a plan, with its place and its end, for his calendar (Dec 29).
    // In the middle of a job ("Smith deck: … install Thursday at 9") it stays one of the job's things to do.
    const inJob = !!((sentTopic ?? paraTopic)?.projectId || (sentTopic ?? paraTopic)?.newKey);
    if (!paraShop && !/\b(?:every|each)\b/i.test(raw)) {
      const own = raw.replace(LINKED_START, "").replace(/^(?:maybe|probably|hopefully)\s+/i, "").replace(ASKED, "").replace(/^(?:i|we)(?:\s+(?:also\s+)?(?:want|wanna|would\s+(?:like|love))|'d\s+(?:also\s+|really\s+)?(?:like|love))\s+(?:to\s+)?/i, "").replace(COMES_AT, "").replace(/\s+(?:because|since)\s+(?:i|we|it|it's|the|there|there's|he|she|they|abby|my)\b.*$/i, "");
      const days: string | null = (sentDate ?? paraDate)?.when ?? (pc.linked ? lastWhen : null) ?? trailDay(i) ?? (pc.fresh ? null : lastDay);
      const shift = /^(?:i'?m|i am|i)\s+work(?:ing)?\b/i.test(own.replace(/^(?:(?:on\s+)?\w+day|tomorrow|today|tonight)\s+/i, "")) || /\b(?:i'?m|i am) working\b/i.test(own);
      const pl0: ReturnType<typeof planOf> = /^(?:i|we)\s+(?:also\s+|still\s+|really\s+)?(?:have to|need to|gotta|got to|should|must)\s+be\s+(?:there|here|at)\b.*\b(?:when|for|because|so|while|to)\b/i.test(own) && !timeIn(own) ? null : planOf(shift ? own.replace(/\b(?:i'?m|i am|i)\s+work(?:ing)?\b/i, "I have a shift") : own, today, { nowMin, day: days });
      const pl: ReturnType<typeof planOf> = shift && pl0 ? (pl0.end && timeIn(own)?.end ? { ...pl0, title: pl0.title.replace(/^Shift\b/, "Work"), guess: undefined } : null) : pl0; // "Wednesday I'm working 7 to 3:30"
      if (pl && !pl.start && !inJob && dayIn(own, today) && (/^(?:(?:and|so|then)\s+)*(?:i|we|i'?m|we'?re|i'?ve|we'?ve|there'?s|there is|abby|my|the|our|after)\b/i.test(own) || new RegExp(String.raw`^(?:(?:on|this|next)\s+)?(?:${DAY_WORD})(?:\s+(?:morning|night|afternoon|evening))?(?:'s|\s+is)\s`, "i").test(own)) && !pc.linked) {
        if (add({ ...base(caps(pl.title + (pl.place ? ` at ${pl.place}` : ""), ix.known), pl.day <= today ? "today" : "date"), when: pl.day, areaId: matchHome(raw, ix).areaId, notes: pendingNote })) { pendingNote = null; lastDay = pl.day; lastWho = t0Who(pl.title) ?? lastWho; lastWhen = null; lastPlan = { day: pl.day, id: items[items.length - 1].id, title: pl.title }; }
        if (pc.first) sentDate = null;
        continue;
      }
      if (pl?.start && (!inJob || OWN_LIFE.test(pl.title))) {
        const mins = pl.end ? minutes(pl.end) - minutes(pl.start) : 60, t = caps(pl.title, ix.known);
        if (add({ ...base(t, "event"), when: pl.day, time: pl.start, est: mins, end: pl.end, place: pl.place, who: pl.who, guess: !!pl.guess, areaId: matchHome(raw, ix).areaId, notes: pendingNote })) { pendingNote = null; lastWhen = null; lastSent = pc.sent; lastWd = false; lastPlan = { day: pl.day, id: items[items.length - 1].id, title: t }; }
        lastDay = pl.day; lastWho = t.match(NAMED)?.[1] ?? lastWho;
        const made = items[items.length - 1]; if (made?.dest === "event" && !made.notes && leftOut(raw, `${t} ${pl.place ?? ""} ${pl.who ?? ""}`)) made.notes = cap1(raw.replace(/[.\s]+$/, "")) + ".";
        if (pc.first && timeIn(raw)) sentDate = null; // "tomorrow at 6:30 I have a meeting…": the meeting's day, not the whole list's
        continue;
      }
    }

    // "The sermon notes are due Thursday": the thing, with its due date. (It used to hide in the next thing's notes, Dec 29.)
    const di = inJob ? null : raw.replace(/^(?:(?:oh|and|also|then|so|plus)[\s,]+)+/i, "").match(DUE_IS);
    if (di && !/^(?:it|that|this|they|these|those|everything|what|which)$|\b(?:which|that|who)$/i.test(di[1]) && !(isVerb(di[1].split(" ")[0]) && words(di[1]) > 2)) {
      const when = C.parseQuickAdd(dateWords("due " + di[2]), ctx).fields.due as string | undefined;
      if (when) { const own = matchHome(raw, ix); add({ ...base(caps(C.cap4(di[1].replace(/^(?:and|also|so|oh)\s+/i, "")), ix.known), "date"), due: when, projectId: own.projectId, areaId: own.areaId }); lastWhen = null; continue; }
    }

    // "Demo is Monday", "the cabinets come Wednesday": what happens that day.
    const xd = raw.replace(/\s+(?:because|since|due to)\b.*$/i, "").match(X_ON_DAY), xday = xd && !/^(?:i|we)\s+(?:have|need|gotta|got|should|must|want|will)\b/i.test(xd[1]) && !/^(?:it|that|this|they|these|those|there|he|she|today|tomorrow|which|what|who)$/i.test(xd[1]) ? dayIn(xd[3], today) : null;
    const thru = xd?.[3].match(/^(.+?)\s+(?:through|thru|to|until|till|-)\s+(?:the\s+)?(.+)$/i), xw = thru && dayIn(thru[1], today) ? thru[1] : xd?.[3];
    if (xd && xday && onlyWhen(xw!) && !timeIn(xw!, xday)) {
      if (thru) pendingNote = (pendingNote ? pendingNote + " " : "") + cap1(raw.replace(/[.\s]+$/, "")) + ".";
      if (lastDay && xday.day < lastDay && !xday.next) xday.day = C.addDays(xday.day, 7); // one after the other: the Wednesday after that Monday
      const own = matchHome(raw, ix), topic = sentTopic ?? paraTopic, verb = /^(?:is|are|will be|'s)$|\bto$/i.test(xd[2]) ? "" : ` ${xd[2].toLowerCase().replace(/^(?:is|are)\s+(?=coming)/, "")}`;
      add({ ...base(caps(C.cap4(xd[1].replace(/^(?:the|my|our)\s+/i, "") + verb), ix.known), xday.day <= today ? "today" : "date"), when: xday.day, projectId: own.projectId ?? topic?.projectId ?? null, areaId: own.areaId ?? topic?.areaId ?? null, newProject: own.projectId ? null : topic?.newKey ?? null, notes: pendingNote }); pendingNote = null;
      lastDay = xday.day; lastWhen = inJob ? xday.day : null; lastWho = raw.match(NAMED)?.[1] ?? lastWho; continue;
    }

    const by = raw.match(/^(?:and\s+)?it\s+(?:needs? to|has to|should|must)\s+be\s+(?:(?:done|finished|ready|in|there|submitted)\s+)?((?:by|before|on)\s+.+)$/i) ?? raw.match(/^(?:and\s+)?(?:his|her|their|the)\s+(?:birthday|anniversary|party|wedding)(?:'s|\s+is)\s+(.+)$/i);
    if (by && prevItem()) {
      const d = C.parseQuickAdd(dateWords("due " + by[1].replace(/^(?:by|before|on)\s+/i, "")), ctx).fields.due as string | undefined, pv = prevItem()!;
      if (d) { if (!pv.due) pv.due = d; if (pv.dest === "later") pv.dest = "date"; if (!/^(?:and\s+)?it\b/i.test(raw)) noteOn(pv, cap1(raw.replace(/[.\s]+$/, "")) + "."); continue; }
    }
    const about = /^(?:and\s+)?(?:it'?s\s+too\s|(?:it|that|they)\s+(?:was|were)\s+(?:(?:only\s+|about\s+|like\s+)?\$?\d|yesterday\b|last\b)|(?:it|that)\s+(?:expires?|runs\s+out|ends|closes|opens|starts|costs?|comes|goes|takes)\b|(?:he|she|they)(?:\s+(?:called|texted|emailed|left|came|stopped|gave|just|can|can't|will|won't|is|are|has|have|had)|'(?:s|re|ll|ve|d))\s)/i;
    { const ex = raw.match(/^(?:and\s+)?it\s+(?:expires?|runs out|ends|closes)\s+(?:on\s+)?(.+)$/i), xd1 = ex ? dayIn(ex[1], today) : null, pv = xd1 ? prevItem() : undefined; if (pv && xd1 && !pv.due && !pv.when) { pv.due = xd1.day; if (pv.dest === "later") pv.dest = "date"; } }
    if (about.test(raw) && !MUST.test(raw) && prevItem()) { noteOn(prevItem(), cap1(raw.replace(/^and\s+/i, "").replace(/[.\s]+$/, "")) + "."); continue; }
    if (/^(?:(?:the|my)\s+)?[A-Z]?[\w']+(?:\s+[A-Z][\w']+)?\s+(?:finally\s+|just\s+|already\s+)?(?:paid|called|texted|emailed|said|sent|gave|dropped|came|canceled|cancelled|confirmed|quit|finished)\b/.test(raw) && !MUST.test(raw) && !isVerb(raw.split(" ")[0]) && !timeIn(raw)) { pendingNote = (pendingNote ? pendingNote + " " : "") + cap1(raw.replace(/[.\s]+$/, "")) + "."; lastWho = raw.match(/^((?:[Tt]he\s+)?[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)/)?.[1] ?? lastWho; continue; }
    // "Today I got the flooring done", "then the Wolfes can move back in": how things stand, not a thing to do
    if (/^(?:(?:today|yesterday|this morning|last night)\s+)?(?:i|we)\s+(?:finally\s+|already\s+|just\s+)?(?:got\s+.+\s+(?:done|finished|in|up|out)|finished|did)\b/i.test(raw) && !MUST.test(raw)) { pendingNote = (pendingNote ? pendingNote + " " : "") + cap1(raw.replace(/[.\s]+$/, "")) + "."; if (sentDate && pc.first) sentDate = null; continue; }
    if (/^(?:(?:and|then)\s+)*(?:the\s+\w+|[A-Z]\w+|they|he|she)\s+(?:can|could|will be able to)\s+/.test(raw) && prevItem()) { noteOn(prevItem(), cap1(raw.replace(/^(?:(?:and|then)\s+)+/i, "").replace(/[.\s]+$/, "")) + "."); continue; }
    if (/^(?:it'?s|they'?re)\s+(?:all\s+)?(?:ready|done|finished|paid|free|open|closed)\b/i.test(raw) && prevItem()) { noteOn(prevItem(), cap1(raw.replace(/[.\s]+$/, "")) + "."); continue; }
    // "Seth is out Sunday so I have to cover": about the next thing, and its day.
    const away = raw.match(/^(?:[A-Z]\w+|[Pp]astor \w+|my \w+|the \w+)(?:'s|\s+is|\s+will be)\s+(?:gonna be\s+|going to be\s+)?(?:out|gone|off|away|sick|on vacation|out of town)\b(.*)$/), awayDay = away ? dayIn(away[1], today) : null;
    if (away && awayDay && ps[i + 1]?.so && ps[i + 1].para === pc.para) { pendingNote = (pendingNote ? pendingNote + " " : "") + cap1(raw.replace(/[.\s]+$/, "")) + "."; lastDay = awayDay.day; sentDate = { when: awayDay.day, due: null, tod: null }; continue; }
    // "There's a ceiling tile missing in the hall": something to see to.
    const gone = raw.match(/^there(?:'s|\s+is|\s+are)\s+(?:a|an|some|two|three)\s+(.{3,60})$/i);
    if (gone && new RegExp(String.raw`\b(?:missing|broken|leaking|loose|cracked|stuck|out|burnt out|clogged|dripping|torn|peeling|hole|leak|crack|stain|smell)\b`, "i").test(gone[1])) { const own = matchHome(raw, ix); add({ ...base(caps(C.cap4(gone[1].replace(/[.\s]+$/, "")), ix.known), "later"), projectId: own.projectId, areaId: own.areaId ?? (sentTopic ?? paraTopic)?.areaId ?? null }); lastWhen = null; continue; }

    // "They want it done before Thanksgiving": a deadline for the job, not a task.
    const dl = raw.match(DEADLINE);
    if (dl) {
      const d = C.parseQuickAdd(dateWords("due " + dl[1]), ctx).fields.due as string | undefined;
      const topic = sentTopic ?? paraTopic;
      const pr = topic?.newKey ? projects.find((x) => x.key === topic.newKey) : null;
      if (pr && d) pr.deadline = d;
      else { const pv = prevItem(); if (pv && d && !pv.due) pv.due = d; noteOn(pv, cap1(raw) + "."); }
      continue;
    }
    const mine = raw.match(/^(?:i'?m|i am|we'?re|we are)\s+(?:in charge of|bringing|making|doing|responsible for|handling)\s+((?:the|a|an|some)\s+[\w' -]{2,30})$/i);
    if (mine && lastPlan && items[items.length - 1]?.id === (lastPlan as { id: string }).id) { noteOn(items[items.length - 1], cap1(raw.replace(/[.\s]+$/, "")) + "."); lastObject = mine[1].toLowerCase().replace(/^(?:a|an|some)\s/, "the "); continue; }
    const whose = raw.match(/^(?:(?:and|then|also)\s+)*for\s+((?:the\s+)?[A-Z][\w']+(?:\s+[A-Z][\w']+)?)$/) ?? raw.match(/^(?:(?:and|then|also)\s+)*for\s+((?:the|my|our)\s+.{2,30}?\s+(?:project|job))$/i) ?? raw.match(/^(?:(?:and|then|also)\s+)+(?:for|on)\s+((?:the|my|our)\s+[\w']+(?:\s+[\w']+)?)$/i);
    if (forWho && !sameJob(raw, i)) forWho = null;
    if (whose && !FIRST_DAYS.test(whose[1]) && stepsAfter(i) >= 1 && !matchHome(raw, ix).projectId) { forWho = whose[1]; leadAt = i; if (/^(?:the\s+)?[A-Z]/.test(whose[1]) && !/\s(?:project|job)$/i.test(whose[1])) lastWho = whose[1]; continue; } // "for the Hendersons I need to order the door"
    const forIt = pc.first ? raw.match(/^(?:things|stuff|supplies|tools|what (?:i|we) need|everything)\s+(?:to\s+(?:bring|get|do|pack|take)\s+)?for\s+(.+)$/i) : null;
    if (forIt && !isVerb(forIt[1].split(" ")[0]) && stepsAfter(i) >= 1) { const fd = dayIn(forIt[1], today); if (fd) { paraDate = { when: fd.day, due: null, tod: null }; lastDay = fd.day; } sentDate = null; if (!fd || fd.b - fd.a < forIt[1].trim().length - 3) pendingNote = cap1(`for ${forIt[1].replace(/[.\s]+$/, "")}.`); continue; }
    // "Got a call from a guy named Rob who needs his gutters cleaned": about the next thing ("call him back"), and that's who he is.
    const rang = raw.match(/^(?:i\s+)?(?:just\s+)?(?:got|had|have|received)\s+(?:a|an|another)\s+(?:call|text|email|message|voicemail|request)\s+from\s+(.+)$/i);
    if (rang) {
      const nm = rang[1].match(/\bnamed\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)/) ?? rang[1].match(/^((?:the\s+)?[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)/);
      if (nm) lastWho = nm[1];
      pendingNote = (pendingNote ? pendingNote + " " : "") + cap1(raw.replace(/^i\s+/i, "")).replace(/[.\s]+$/, "") + "."; continue;
    }
    // "The printer is out of ink": ink, for the printer.
    const needs = inJob ? null : raw.match(/^(?:the|my|our)\s+(.{2,30}?)\s+(?:is|are|'s)\s+(?:almost |all |running |nearly )?(?:out of|low on)\s+(.{2,30})$/i);
    if (needs && words(needs[2]) <= 4 && !NOT_BOUGHT.test(needs[2])) { for (const it of splitList(needs[2])) add({ ...base(C.cap4(it) + (/^(?:fridge|house|church|pantry|kitchen|bathrooms?)$/i.test(needs[1]) ? "" : ` for the ${needs[1].toLowerCase()}`), "shop"), when: (sentDate ?? paraDate)?.when ?? null }); lastWhen = null; continue; }
    // "The exit sign by the gym is out", with nothing after it about what to do: that's the thing to fix.
    if (WRONG_RE.test(raw) && !MUST.test(raw)) {
      const next = ps[i + 1], acts = next && !next.header && next.para === pc.para && !next.fresh && (next.so || /^(?:(?:and|so)\s+)?(?:(?:i|we|he|she|they)\s+(?:need|have to|gotta|got to|should|must|want|wants|am|are|will|can)\b|need to\b|gotta\b|(?:they|he|she)\s+wants?\b)/i.test(next.text));
      const m = raw.match(new RegExp(String.raw`^((?:(?:the|my|our|his|her)\s+|(?:Coeur d'Alene|Post Falls|CDA|PF)(?:'s)?\s+|[A-Z][a-z]+'s\s+).{2,50}?)(?:\s+(?=${TROUBLE})|(?='s\s+(?:making|acting|leaking|broken|out|dead|stuck|loose|running)))`, "i"));
      if (m && !acts && !person(m[1].replace(/^(?:the|my|our|his|her)\s+/i, (x) => x.toLowerCase())) && !/\b(?:neighbou?r|brother|sister|mom|dad|wife|boss|friend|cousin|uncle|aunt)\b/i.test(m[1]) && !/\bneeds\s+(?:a|an|some|new|more|to be)\b/i.test(raw)) {
        const spotted = raw.slice(m[0].length).match(/^\s*(?:\S+\s+){0,3}?((?:in|at|by|on|over|under|near|outside|upstairs|downstairs)\b(?!\s+(?:me|us|purpose|and|time)\b).{0,28})$/i), where = spotted && !dayIn(spotted[1], today) && !timeIn(spotted[1]) && !/\b(?:so|because|and|but|when)\b/i.test(spotted[1]) ? ` ${spotted[1].replace(/[.\s]+$/, "")}` : "";
        const thing = m[1].replace(/^(?:our)\s/i, "the ") + where, own = matchHome(raw, ix), topic = sentTopic ?? paraTopic, home: Topic = own.projectId || own.areaId ? { projectId: own.projectId, areaId: own.areaId, newKey: null } : topic;
        add({ ...base(caps(`Fix ${thing.replace(/^(The|My|His|Her)\b/, (w) => w.toLowerCase())}`, ix.known), "later"), notes: cap1(raw.replace(/[.\s]+$/, "")) + ".", projectId: home?.projectId ?? null, areaId: home?.areaId ?? null, newProject: home?.newKey ?? null });
        lastObject = thing.toLowerCase().startsWith("the ") ? thing.toLowerCase() : thing; lastWhen = null; continue;
      }
      if (m && acts) { lastObject = m[1].replace(/^(The|My|Our|His|Her)\b/, (w) => w.toLowerCase()); pendingNote = (pendingNote ? pendingNote + " " : "") + cap1(raw.replace(/[.\s]+$/, "")) + "."; const h = matchHome(raw, ix); if (!sentTopic && (h.projectId || h.areaId)) sentTopic = { projectId: h.projectId, areaId: h.areaId, newKey: null }; continue; }
    }
    // "The deck stain is peeling…" / "it's leaking again": goes in the notes of the thing it's about.
    if ((/^(?:i|we)\s+(?:(?:still\s+)?(?:haven't|hadn't|didn't|wasn't|couldn't|can't)|already|told|said)\b/i.test(raw) || /^(?:i|we)(?:'ve|\s+have)?\s+(?:already\s+)?(?:have|got)\s+(?:one|some|them|it|a few|plenty|enough|extra|two|three)\b/i.test(raw)) && prevItem()) { noteOn(prevItem(), cap1(raw.replace(/[.\s]+$/, "")) + "."); continue; } // "…and I haven't started it yet"
    if (OBS.test(raw) && !MUST.test(raw) && !THOUGHT.test(raw)) {
      const pv = prevItem();
      const subj = raw.match(/^((?:the|my|our|their|his|her)\s+[^,]{1,30}?)\s+(?:is|are|was|were|has|have|keeps|kept|won't|isn't|aren't|doesn't|don't|started|stopped|broke)\b/i);
      if (subj) lastObject = subj[1].toLowerCase().replace(/^(?:my|our)\s/, "the ");
      if (pv && pv.title && /^(?:it|this|that|there)\b/i.test(raw) && pv.id === items[items.length - 1]?.id) noteOn(pv, cap1(raw) + ".");
      else pendingNote = (pendingNote ? pendingNote + " " : "") + cap1(raw) + ".";
      const home = matchHome(raw, ix);
      if (!sentTopic && (home.projectId || home.areaId)) sentTopic = { projectId: home.projectId, areaId: home.areaId, newKey: null };
      continue;
    }

    // Feelings and observations stay together as thoughts, unless they carry a "need to".
    if (THOUGHT.test(raw) && !MUST.test(raw)) {
      add(base(C.cap4(raw.replace(/[.\s]+$/, "")), "thought"));
      const about = matchHome(raw, ix); // "I don't know where to start with the backyard." → what follows is about the backyard
      if (about.projectId) paraTopic = { projectId: about.projectId, areaId: about.areaId, newKey: null };
      continue;
    }

    /* --- "I want to build a deck for the Smiths." / "New job for the Hendersons" followed by its steps → a new project --- */
    const im0 = raw.match(INTENT);
    const im = im0 ? ([im0[0], im0[1] ?? im0[3], im0[2] ?? im0[4]] as unknown as RegExpMatchArray) : null;
    const nj = im ? null : raw.match(NEW_JOB);
    if ((im || nj) && stepsAfter(i) >= 2) {
      const obj = im ? im[2] : nj![1];
      const own = matchHome(obj, ix);
      if (own.projectId) { paraTopic = { projectId: own.projectId, areaId: own.areaId, newKey: null }; continue; }
      // "New job for the Hendersons" names only who it's for: "Henderson job".
      let name = projectName(obj);
      if (nj && !/\s(?:for|at|with)\s/i.test(obj) && words(obj.replace(/^the\s+/i, "")) <= 2) {
        const who = obj.replace(/^(?:for\s+)?the\s+/i, "").replace(/'s$/i, "").replace(/([^s])s$/i, "$1");
        name = who.split(/\s+/).map(cap1).join(" ") + " job";
      }
      const pr = newProject(name, im ? cap1(`${im[1]} ${im[2]}`.replace(/[.\s]+$/, "")) : null, paraText(pc.para));
      offerSaid.set(pr.key, { title: cap1(stripLeads(raw).text.replace(/[.\s]+$/, "")), at: items.length, when: (sentDate as { when: string | null } | null)?.when ?? (paraDate as { when: string | null } | null)?.when ?? null });
      const cl = obj.match(/(?:^|\s)(?:for|at)?\s*(the\s+[a-z]+s)\b/i) ?? obj.match(/\bfor\s+(the\s+[a-z]+s)\b/i);
      if (cl) pr.client = cl[1].replace(/^the\s+/i, "the ").replace(/\b([a-z])/g, (c, _x, at: number) => (at === 0 ? c : c.toUpperCase()));
      paraTopic = { projectId: null, areaId: pr.areaId, newKey: pr.key };
      continue;
    }

    let p = raw, idea = false;
    p = p.replace(LINKED_START, "").replace(/^(?:(?:oh|and|also|plus|so)[\s,]+)+(?=(?:maybe\s+)?(?:someday|some day|one day|eventually)\b)/i, "");
    const ideaM = p.match(IDEA);
    if (ideaM) { idea = true; p = p.slice(ideaM[0].length); }
    const before = items[items.length - 1];
    const same = pc.linked && before && kind(before.dest) === "do" ? (/^(?:lunch|dinner|breakfast)$/i.test(before.title) ? items[items.length - 2] ?? before : before).title.match(/^(mow|clean|measure|fix|paint|check|vacuum|visit|call|text|stop by|quote|estimate|look at|plow|shovel|salt)\s+(at\s+)?/i) : null, np = p.replace(LINKED_START, "").replace(/^(?:and|then)\s+/i, "");
    if (same && /^(?:at\s+)?(?:the|my|our)\s+[\w']+/i.test(np) && words(np) <= 7 && !apptHead(np) && !SHOP_LEAD.test(np) && !/\b(?:is|are|was|needs?|has|have)\b/i.test(np)) p = `${same[1].toLowerCase()} ${same[2] && /^the [A-Z]\w+s\b/.test(np) ? "at " : ""}${np}`;
    if (!idea && pc.fresh && before?.dest === "someday" && DREAM.test(p)) idea = true; // "start a podcast someday and also write a book"
    const alike = pc.fresh && before && kind(before.dest) === "do" && words(before.title) <= 7 && /^(?:the|my|our|a|an)\s+[\w'-]+(?:\s+[\w'-]+){0,2}$/i.test(p) && !apptHead(p) ? objectOf(before.title) : null;
    if (alike) p = before.title.replace(alike, p).replace(/^[A-Z]/, (c) => c.toLowerCase()); // "put the crib together and also the stroller"
    if (!idea && before?.dest === "someday" && /^(?:(?:maybe|and|also|then)\s+)*(?:a|an|another|some)\s+\S+(?:\s+\S+){0,3}$/i.test(p) && isVerb(before.title.split(" ")[0])) { idea = true; p = `${before.title.split(" ")[0].toLowerCase()} ${p.replace(/^(?:(?:maybe|and|also|then)\s+)+/i, "")}`; }
    p = p.replace(LINKED_START, "").replace(FILL_MID, "").replace(/\s+/g, " ").trim();
    if (IDEA_END.test(p)) { idea = true; p = p.replace(IDEA_END, ""); }
    const asked = p.match(ASKED);
    if (asked) p = p.slice(asked[0].length);
    const wants = p.match(/^(?:(?:and|so)\s+)*(?:i|we)\s+(?:(?:also|still|really|probably)\s+)*need\s+(?!to\b)/i);
    if (wants) p = "need " + p.slice(wants[0].length); // "I need a new flapper": something to get
    // "I'm preaching on January 10th", "we have company coming Friday": the thing, without who's talking
    const ing = p.match(/^(?:i'?m|i am|we'?re|we are)\s+(?:gonna be\s+|going to be\s+)?([a-z]+ing)\b(?!\s+to\b)(?!\s+(?:low|out|late|behind)\b)(?!\s+on\s+(?:the|my|a|our|it|that)\b(?!\s+\d))/i);
    if (ing) p = plainVerb(ing[1]) + p.slice(ing[0].length);
    const coming = p.match(/^(?:i|we)(?:'ve got|\s+have\s+got|\s+have|\s+got)\s+(?:some\s+|a\s+)?((?:[\w']+\s+){1,3}coming)\b/i);
    if (coming) p = coming[1].replace(/coming$/i, "com\u2063ing") + p.slice(coming[0].length); // (its "coming" isn't "coming Friday")
    const lead = stripLeads(p);
    p = lead.text.replace(/^(?:i'?m|we'?re)\s+(?=(?:on|at|in|off|working|serving|covering)\s)/i, ""); // "I'm on the safety team" → "On the safety team"
    p = p.replace(/^(.+?)\s+(?:needs?|has|have)\s+to\s+be\s+(?:done|finished|ready|complete|completed|submitted|turned in|in)\s+(?:by\s+|before\s+)?/i, "$1 due ");
    // "I have a paper due Friday", "the baby has a checkup Thursday at 10": the thing itself.
    p = p.replace(/^(?:have|has)\s+(?:a|an|my|our|the|his|her|their)\s+(?=\S+(?:\s+\S+){0,3}\s+(?:due|at|on|this|next|tomorrow|today|tonight|mon|tue|wed|thu|fri|sat|sun)\w*\b)/i, "")
      .replace(/^((?:the|my|our)\s+)?(\w+)\s+has\s+(?:a|an|her|his|their)\s+/i, (_m, _d: string, who: string) => who + " ");
    if (/^(?:a|an)\s+\S/i.test(p) && !isVerb(p.split(" ")[1]) && dayIn(p, today)) p = p.replace(/^(?:a|an)\s+/i, "");
    p = p.replace(/^(?:i|we)(?:'ve got|'ve|\s+have got|\s+have|\s+got)\s+(?:a|an|another|my|our|some)\s+(?=\S)/i, "");
    if (/\ball day\b/i.test(p) || dayIn(p, today)) p = p.replace(new RegExp(String.raw`^((?:(?:on|this|next)\s+)?(?:${DAY_WORD})\s+)?(?:i|we)(?:'ve\s+got|\s+have(?:\s+got)?|\s+got)\s+the\s+(?=\S+(?:\s+\S+)?\s)`, "i"), "$1");
    // "…so order a new one": a new what?
    if (lastObject && /\ba new one\b/i.test(p)) p = p.replace(/\ba new one\b/i, `a new ${lastObject.replace(/^(?:the|my|our)\s+/i, "").replace(/\s+(?:at|in|on|by|for)\s+.*$/i, "")}`);
    if (!p) continue;

    // Where this belongs: its own words first, then what the sentence or header is about.
    const own = matchHome(raw, ix);
    // A project he only mentioned holds for what's plainly the same job ("touch up the paint", "send him the invoice"), not for the rest of the breath.
    const mentioned = sentSoft ? ix.projects.find((x) => x.p.id === (sentTopic as Topic)?.projectId) : null, others = p.match(/\b(?:for|at|to|with|from)\s+(?:the\s+)?([A-Z]\w+)/);
    const topic: Topic = mentioned && (!sameJob(p, i) || (others && !mentioned.people.has(stem(others[1].toLowerCase())))) ? paraTopic : sentTopic ?? paraTopic;
    let home: Topic = null;
    if (own.projectId) home = { projectId: own.projectId, areaId: own.areaId, newKey: null };
    else if (topic) {
      const pm = p.match(PEOPLE_VERB);
      const person = pm ? stem(norm(p.slice(pm[0].length).split(/\s+/)[0] ?? "")) : null;
      const pInfo: Index["projects"][number] | null | undefined = topic.projectId ? ix.projects.find((x) => x.p.id === topic.projectId) : null;
      const stranger: boolean = !!person && FIRST_NAMES.has(person) && !(pInfo?.people.has(person));
      // Inside a project, only a message to someone else leaves it. Inside an area, another area's words win.
      const elsewhere: boolean = !!topic.projectId && !own.projectId && !!own.areaId && own.areaId !== topic.areaId && !/handyman|business/i.test(ix.areas.find((a) => a.id === own.areaId)?.name ?? "") && /^(?:mow|feed|walk|do the (?:dishes|laundry)|take out the trash|study|read|write|email professor|sweep|vacuum|pay|call (?:mom|dad))\b/i.test(p); // "work on the shed and mow the lawn"
      const leave: boolean = stranger || elsewhere || (!topic.projectId && !topic.newKey && !!own.areaId && own.areaId !== topic.areaId);
      home = leave ? { projectId: null, areaId: own.areaId, newKey: null } : topic;
    } else if (own.areaId) home = { projectId: null, areaId: own.areaId, newKey: null };
    if (own.projectId && (!sentTopic || sentSoft)) { sentTopic = home; sentSoft = true; }
    const inProject = !!(home?.projectId || home?.newKey || forWho);

    /* --- shopping: "buy milk, eggs and diapers", "out of coffee", "milk bread bananas", or anything under "Groceries:" --- */
    // "order furnace filters" for work is a task; "order more coffee" is groceries.
    // "Pick up milk tomorrow": the day comes off the item and stays with it (Dec 26: it read "Milk tomorrow", with no day).
    const whole = p; const shopped = () => { if (stop) pendingNote = null; };
    const stop = pendingNote?.match(/^When (?:I'm|I am|I get|I go|we're|we get|we go) (?:at|to|by) (?:the )?([^.]{2,24})\.$/i);
    let spot = stop && (SHOP_LEAD.test(p) || paraShop) ? ` from ${caps(stop[1], ix.known)}` : pc.fresh && lastSpot && items[items.length - 1]?.dest === "shop" && !SHOP_LEAD.test(p) ? lastSpot : "";
    if (SHOP_LEAD.test(p) || paraShop) p = p.replace(ON_THE_WAY, "").replace(SHOP_FOR, (_m, w: string) => { spot = ` for ${w.toLowerCase()}`; return ""; }).trim();
    const shopDay = SHOP_LEAD.test(p) || paraShop ? C.parseQuickAdd(dateWords(p), ctx) : null;
    const shopWhen = (shopDay?.fields.when as string | undefined) ?? null;
    if (shopWhen && shopDay!.title.trim()) p = shopDay!.title.trim().replace(/^[A-Z]/, (c) => c.toLowerCase());
    const forDay = shopWhen ?? (OUT_OF.test(whole) ? null : sentDate?.when ?? (paraDate as { when: string | null } | null)?.when ?? null); // "we're out of milk" has no day of its own
    if (paraShop) p = p.replace(/^(?:and\s+)?(?:don'?t forget|remember)\s+(?:the\s+|my\s+)?(?!to\b)/i, "");
    if (paraShop) { const wants = p.match(/^(?:abby|abigail|micah|the kids|the baby|she|he|they|my \w+)\s+(?:also\s+)?(?:wants?|needs?|asked for|likes?)\s+(?:some\s+|those\s+|the\s+|more\s+)?(.{3,40})$/i); if (wants) p = wants[1]; if (!/,/.test(p) && words(p) >= 3 && !VERB_START.test(p)) { const each = p.split(/\s+and\s+/i).flatMap(eachFood); if (each.length >= 2) p = each.join(", "); } }
    if (/^add\s+/i.test(p) && splitList(p.replace(/^add\s+/i, "")).every(isFood)) p = p.replace(/^add\s+/i, "get "); // "add bread"
    const sm0 = p.match(SHOP_LEAD);
    const sm = sm0 && /^order\s/i.test(p) && !FOOD_WORDS.test(sm0[1]) ? null : sm0;
    let list = sm ? splitList(sm[1].replace(/^(?:some\s+)?(?:groceries|grocery)[,:]?\s+(?=\w)/i, "")) : !lead.action && /,|\band\b/.test(p) ? splitList(p) : [];
    if (!list.length && !lead.action && !VERB_START.test(p)) { const bareList = splitItem(p.replace(/,/g, " ")); if ((bareList.length >= 2 && bareList.every(isShop)) || (bareList.length === 1 && words(p) <= 3 && isFood(p))) list = bareList; }
    // "Remind me at 4 to pick up diapers": one thing with a clock time is something to do then, not just an item (Dec 29).
    if (list.length === 1 && !paraShop && /\b(?:at|by|around)\s+(?:\d{1,2}(?::\d\d)?(?:\s*[ap]\.?m)?|noon)\b/i.test(whole) && timeIn(whole)) list = [];
    const groceries = list.length > 0 && list.filter(isShop).length >= Math.ceil(list.length * 0.6);
    const needed = /^(?:(?:i|we)\s+)?need\b/i.test(whole) && list.length > 1 && list.some(isFood) && list.every((x) => words(x) <= 5 && !NOT_BOUGHT.test(x) && !C.MATERIAL_WORDS.test(x));
    if (((groceries || needed) && !(inProject && !list.some(isFood))) || (paraShop && !VERB_START.test(p) && words(p) <= 4)) {
      lastSpot = spot;
      for (const it of list.length ? list : [p]) add({ ...base(C.cap4(it) + spot, "shop"), when: forDay });
      shopped(); if (!inProject && !forDay) lastWhen = null;
      continue;
    }
    if (sm && list.length && OUT_OF.test(p) && list.every((x) => words(x) <= 4 && !NOT_BOUGHT.test(x)) && !inProject) { lastSpot = spot; for (const it of list) add({ ...base(C.cap4(it) + spot, "shop"), when: forDay }); shopped(); if (!forDay) lastWhen = null; continue; } // "low on dog food", "out of propane"
    if (sm && list.length === 1 && isShop(list[0]) && !(inProject && !isFood(list[0]))) { lastSpot = spot; add({ ...base(C.cap4(list[0]) + spot, "shop"), when: forDay }); shopped(); if (!inProject && !forDay) lastWhen = null; continue; }
    p = whole; // not shopping after all: his words as they were
    // "need a tarp and ratchet straps" isn't groceries: it's a thing to get. A list reads as one: "Get 2x4s, screws and a saw blade".
    if (sm && /^(?:need|we need|i need)\b/i.test(p)) p = p.replace(/^(?:we |i )?need\s+/i, "get ");
    // A list said without commas reads better with them: "get 2x4s screws and a new blade" → "Get 2x4s, screws and new blade".
    const verb = p.match(/^(pick up|get|buy|grab|order|bring)\s+/i);
    if (verb && list.length >= 3 && !p.includes(",")) p = verb[1] + " " + list.slice(0, -1).join(", ") + " and " + list[list.length - 1];

    /* --- a task --- */
    const est = takeEstimate(p);
    p = est.text;
    // "…, should take about 2 hours" on its own: that's how long the thing before it takes.
    if (est.est && !/[a-z]{3,}/i.test(p.replace(/\b(?:it|that|this|take|takes|should|will|probably|maybe|about|around|so)\b/gi, ""))) {
      const prev = items[items.length - 1];
      if (prev && prev.dest !== "shop" && prev.dest !== "thought" && prev.est == null) prev.est = est.est;
      continue;
    }
    // "plan out next week": the week is what gets planned, not when.
    const keep: string[] = [];
    let pp = dateWords(p).replace(/^((?:plan|plan out|map out|organize|prep for|prepare for|schedule out|think through)\s+)((?:next|this|the)\s+(?:week|month|weekend)|tomorrow)\b/i,
      (_m, v: string, what: string) => { keep.push(what); return v + "\u0001" + (keep.length - 1); })
      // "text Abby about Friday", "good to go until Saturday": that day is what it's about, not when.
      .replace(/\b(about|regarding|for)\s+((?:this|next|the)\s+)?((?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+\d{1,2}(?:st|nd|rd|th)?|\d{1,2}\/\d{1,2})(?=\s+(?:details|plans?|meeting|appointment|appt|job|visit|event|hang|hangs|thing)\b)/gi,
        (_m, a: string, pre: string | undefined, d: string) => { keep.push((pre ?? "") + d); return a + " \u0001" + (keep.length - 1); })
      .replace(/\b(about|regarding|until|till|til|through|thru)\s+((?:this|next)\s+)?(monday|tuesday|wednesday|thursday|friday|saturday|sunday|tomorrow|tonight|the weekend|this weekend)\b/gi,
        (_m, a: string, pre: string | undefined, d: string) => { keep.push((pre ?? "") + d); return a + " \u0001" + (keep.length - 1); });
    if (/^(?:move|push|change|switch|reschedule|bump)\s+(?:the|my|our)\s+.+?\s+to\s+/i.test(pp)) pp = pp.replace(/\s+to\s+(.+)$/i, (_m, d: string) => { keep.push(d); return ` to \u0001${keep.length - 1}`; }); // "move the elders meeting to Thursday": Thursday is where it goes, not when to do it
    if (/^request\b.*\boff$/i.test(pp)) pp = pp.replace(/^(request\s+)(.+)(\s+off)$/i, (_m, a: string, d: string, z: string) => { keep.push(d); return `${a}\u0001${keep.length - 1}${z}`; }); // "request the 24th off"
    pp = pp.replace(/\b(sunday)(?=\s+(?:school|service|best)\b)/gi, (m) => { keep.push(m); return "\u0001" + (keep.length - 1); });
    const q = pp.match(/^(?:figure out|find out|ask\b.{0,30}?|see|check|decide|confirm|look up|think about|know)\s+(?=(?:who|what|when|where|how|if|whether|which|why)(?:'s|'re)?\b)/i);
    // "text Aaron and see if he can help Saturday": Saturday is about the help, not when to text.
    const msg = PEOPLE_VERB.test(pp) && !q ? pp.search(/\s(?:and |to )?(?:see|ask|check)\s+(?:if|whether)\b|\sif\s|\swhether\s|\s(?=(?:(?:sun|mon|tues|wednes|thurs|fri|satur)day|tomorrow|tonight)\s+(?:works?|is|isn't|won't|doesn't|would|will|might|should|sounds)\b)|\s(?:that(?=\s+(?:i|we|he|she|it|they|there|you|i'm|we're|it's|i'll|we'll|he's|she's|they're)\b|\s+(?:[\w']+\s+){1,4}(?:is|are|was|were|will|can|can't|has|have|needs?|starts?|got|moved|changed)\b)|saying|to say)\s|\sand (?:ask|tell) (?:him|her|them)\b/i) : -1;
    let tail = "";
    if (msg > 0) { tail = pp.slice(msg); pp = pp.slice(0, msg); }
    let moved = false, dueThen: string | null = null;
    // "Figure out who's covering Sunday", "ask him if he's free Friday": the day is part of the question.
    if (q) pp = q[0] + pp.slice(q[0].length).replace(new RegExp(String.raw`\b((?:on|this|next|at)\s+)?(?:${DAY_WORD}|(?:mon|tues|wednes|thurs|fri|satur|sun)day|\d{1,2}(?::\d\d)? [AP]M)\b`, "gi"), (m) => { keep.push(m); return "\u0001" + (keep.length - 1); });
    else {
      // "…my Greek quiz which is Wednesday at 11:59 PM": that's when it's due.
      const rel = pp.match(/\s+(?:which|that)(?:'s|\s+(?:is|are|will be))\s+(?:due\s+)?(?:on\s+)?(.+)$/i), rd = rel && !dayIn(pp.slice(0, rel.index), today) ? dayIn(rel[1], today) : null;
      if (rel && rd) { dueThen = rd.day; pp = pp.slice(0, rel.index); moved = true; }
      // "…before we go hunting on Saturday": done by then.
      const bef = pp.match(/\s+before\s+(?:(?:we|i|he|she|they|it|the|my|our|church|work|school|class|practice|rehearsal|small group|youth)\b.*|(?:[\w']+\s+){1,3}(?:gets?|leaves?|comes?|arrives?|starts?|opens?|closes?|goes|wakes?|is|are)\b.*)$/i), bd = bef ? dayIn(bef[0], today) : null;
      if (bef && (bd || timeIn(bef[0])) && words(pp.slice(0, bef.index)) >= 2) { dueThen = dueThen ?? bd?.day ?? null; pp = pp.slice(0, bef.index); moved = true; } // "…before staff gets there at 8": their time
      // "…because it's supposed to snow on Friday", "…who's coming at 7:30": why, not when.
      for (const re of [COMES_AT, REASON]) { const m = pp.match(re); if (m && words(pp.slice(0, m.index)) >= 2 && (m.index ?? 0) >= 6 && (dayIn(pp.slice(m.index), today) || timeIn(pp.slice(m.index)))) { pp = pp.slice(0, m.index); moved = true; } }
    }
    const parsed = parseQuick(pp, ctx); // "rehearsal tonight 6-7" → 6 PM for an hour
    const f = parsed.fields;
    const saidDay = parsed.tokens.some((t) => t.type === "when" || t.type === "due");
    // "and see if he can help Saturday" → ": can he help Saturday?"
    tail = tail.replace(/^\s*(?:and\s+|to\s+)?(?:see|ask|check)\s+(?:if|whether)\s+(he|she|they|you|we)\s+(can|could|will|would|is|are|wants? to)\s+(.+)$/i,
      (_m, who: string, v: string, rest: string) => `: ${v.replace(/s to$/, " to")} ${who} ${rest.replace(/[.?\s]+$/, "")}?`)
      .replace(/^\s*(?:that|saying|to say)\s+/i, ": ");
    tail = tail.replace(/\bdue (?=(?:mon|tue|wed|thu|fri|sat|sun|tomorrow|tonight|next|this|the)\w*\b)/gi, "by ");
    const isMsg = !!tail;
    if (/\s+at night$/i.test(parsed.title) && !f.time) { (parsed as { title: string }).title = parsed.title.replace(/\s+at night$/i, ""); f.tod = f.tod ?? "evening"; }
    let title = stripLeads(((parsed.title || pp) + tail).trim()).text.replace(FOR_THAT, "").replace(/\s+(?:while (?:i'm|we're|they're|he's|she's|you're) (?:there|at it|out)|after(?:wards?)?)$/i, "").replace(BY_THEN, (m) => (lastDay ? "" : m)).replace(/\u0001(\d+)/g, (_m, k: string) => keep[Number(k)])
      // "put a fire pit in" → "put in a fire pit"
      .replace(/^(put|tear|take|pick|drop|clean|clear)\s+(.{3,30}?)(?<!\b(?:the|my|our|a|his|her|their|in|out|on))\s+(in|out|up|off|down|back)$/i, "$1 $3 $2")
      .replace(/(?<!\b(?:is|are|isn't|aren't|stays?|turned|be|that's|back))(?:\s+(?:by|on|before|due|at|for|this|next|in|upcoming|coming|after|then|and|first thing|first|better))+$/i, (m) => (parsed.tokens.length && !(/^\s+(?:on|in|off|out)$/i.test(m) && /^(?:put|turn|keep|leave|have|let|bring|take|move)\b/i.test(parsed.title)) ? "" : /^\s+(?:on|in|off|out)$/i.test(m) ? m : "")).replace(/[.\s]+$/, "");

    // Summarize: reasons and conditions to the notes, fillers out, "it" → the thing, long ones cut.
    const r = isMsg || q || /^(?:tell|text|email|message|let|ask)\s+\S+(?:\s+\S+)?\s+(?:know\s+)?(?:when|if|whether|what|where|how|why|who)\b/i.test(title) ? null : title.match(REASON) ?? (/\?$/.test(title) ? null : title.match(COND) ?? title.match(AFTER_COND));
    if (r && r.index! >= 6 && words(title.slice(0, r.index)) >= 2) { title = title.slice(0, r.index).trim(); moved = true; } // "research which one is best" keeps its which
    const pur = !isMsg && MEETUP.test(title) ? title.match(PURPOSE) : null;
    if (pur && pur.index! >= 6) { title = title.slice(0, pur.index).trim(); moved = true; }
    title = title.replace(FILL_MID, "").replace(/\s+/g, " ").trim();
    title = metaTask(title);
    for (const [re, to] of PHRASES) title = title.replace(re, to);
    title = makeSure(title);
    // "for the Jon Wolfe project" in the title is said by the project chip already.
    if (home?.projectId) {
      const pInfo = ix.projects.find((x) => x.p.id === home!.projectId);
      if (pInfo?.phrase) { const cutName = title.replace(new RegExp(String.raw`\s+(?:for|on|at|over at)\s+(?:the\s+)?${esc(pInfo.phrase).replace(/\\? /g, "\\s+")}(?:\s+(?:project|job|place|house))?\b`, "i"), ""); if (words(cutName) >= 2) title = cutName; } // "Start on the Jon Wolfe kitchen" stays whole
    }
    title = resolveIt(title, lastObject);
    // "get them a quote" in the Henderson job → "get the Hendersons a quote"
    const client = home?.newKey ? projects.find((x) => x.key === home!.newKey)?.client : null;
    if (client) title = title.replace(/^((?:get|give|send|email|call|text|tell|ask|show|pay|invoice|quote|bill|update|meet)\s+)(them)\b/i, `$1${client}`);
    title = title.replace(/^((?:do|get|order|buy|grab|bring|pack|clean|fix|paint|replace|finish|check|wash|install|print|empty|build|load|move|need) (?:more |some |the |a |my )?(?:[\w'-]+ ){0,2}?[\w'-]+) ((?:the|some|a|more) (?:[\w'-]+ ){0,3}?[\w'-]+ and )/i, (m, a: string, b: string) => (/\b(?:in|on|at|to|for|from|with|of|the|a|by|up|out|and)$/i.test(a) || isVerb(a.split(" ")[1]) ? m : `${a}, ${b}`)); // "do the siding the roof trim and the door"
    const sh = shorten(title, /^(?:pick up|get|grab|buy|bring|order|need)\b.*\s(?:and|,)\s+(?:an?|some|the|two|three|\d+)\s/i.test(title) || /\b(?:tell|let)\s+(?:him|her|them|[A-Z]\w+)\s+(?:that\s+|know\s+)?(?:i|we)(?:'ll|'re|'m|\s)/i.test(title) ? 14 : /, /.test(title) ? 12 : /^make sure\b/i.test(title) ? 11 : q ? 12 : 9); // "make sure" says nothing yet
    if (said.who && /\btheir\b/i.test(sh.title)) sh.title = sh.title.replace(/\btheir\b/i, poss(said.who.replace(/^The /, "the "))); // "I told the Lees… their deck"
    title = named(caps(C.cap4(sh.title.replace(/\u2063/g, "")), ix.known), lastWho);
    title = title.replace(/\s+and\s+if\s+(?:i|we|he|she|they|it|that|not|anything)\b.*$/i, () => { moved = true; return ""; }).replace(new RegExp(String.raw`\s+or(?:\s+(?:on\s+)?(?:${DAY_WORD}))?\s+(?:whichever|whenever)$`, "i"), "");
    title = title.replace(/(?:[\s,]+(?:and|but|or|so|if|because|otherwise|starting|again starting|maybe|probably|instead of|before the|by the|until|till))+$/i, "");
    if (title.replace(/[^a-z]/gi, "").length < 3) continue;

    // When: said here, else the day said first in the sentence or in a "Tomorrow:" header, else the step before ("…and then").
    const timeOnly = !saidDay && !!f.time;
    let when = saidDay ? (f.when as string | undefined) ?? null : null;
    let due = (f.due as string | undefined) ?? null;
    let tod = (f.tod as string | undefined) ?? null;
    // "wednesday night … at 7" is 7 PM.
    let time = (f.time as string | undefined) ?? null, guess = false;
    if (time && Number(time.slice(0, 2)) < 12 && Number(time.slice(0, 2)) >= 5 && /\b(?:night|tonight|evening|pm|p\.m\.)\b/i.test(raw)) { time = `${Number(time.slice(0, 2)) + 12}${time.slice(2)}`; tod = "evening"; }
    // "Tonight I need to pack… and tomorrow I need to leave by 6:10": tomorrow isn't tonight.
    const ctxDay = (sentDate ?? paraDate) as { when: string | null; due: string | null; tod: string | null } | null, dayCtx = ctxDay && saidDay && when && ctxDay.when !== when ? { ...ctxDay, tod: null } : ctxDay;
    // "Unlock the building at 6 on Sunday": in the morning. "Call Dave at 8", said at noon: tonight. (Dec 29)
    if (time && !/\b(?:night|evening|afternoon|morning)\b/i.test(dayCtx?.tod ?? "")) {
      const g: Parameters<typeof settleClock>[2] = { time, tod, when: when ?? (timeOnly && !dayCtx?.when ? today : null), repeat: f.repeat as unknown }, h = settleClock(pp, title, g, today, nowMin, saidDay || !!dayCtx?.when || !!dayCtx?.due || (!!lastDay && !pc.fresh));
      time = g.time ?? null; tod = g.tod ?? null; guess = h.guess; if (timeOnly && !dayCtx?.when && !dayCtx?.due && g.when && g.when !== today) when = g.when;
    }
    // "Post Falls needs the walks salted by 7", said at noon: tomorrow morning's 7.
    if (time && time >= "15:00" && guess && !saidDay && (!when || when === today) && /\b(?:by|before)\s+\d/i.test(pc.text) && /\b(?:salt|plow|shovel|unlock)\b/i.test(title)) { time = `${String(Number(time.slice(0, 2)) - 12).padStart(2, "0")}${time.slice(2)}`; tod = "morning"; when = C.addDays(today, 1); }
    // "Tonight I need to fold the laundry… and get the baby to bed by 7": this evening's 7.
    if (time && time >= "01:00" && time < "12:00" && !/\b\d{1,2}(?::\d\d)?\s?am\b|\bmorning\b/i.test(pc.text) && (dayCtx?.tod === "evening" || (dayCtx?.tod === "afternoon" && time < "07:00"))) { time = `${Number(time.slice(0, 2)) + 12}${time.slice(2)}`; tod = dayCtx.tod; }
    // "…and at 9 to switch the laundry", said at noon about today: 9 this morning is gone, so it's tonight.
    if (time && time < "12:00" && (when ?? dayCtx?.when ?? lastDay ?? today) === today && minutes(time) <= nowMin && minutes(time) + 720 > nowMin && minutes(time) <= 600 && !/\b\d{1,2}(?::\d\d)?\s?am\b|\bmorning\b/i.test(pc.text)) { time = `${Number(time.slice(0, 2)) + 12}${time.slice(2)}`; tod = time < "17:00" ? "afternoon" : "evening"; guess = true; }
    { const pt = items[items.length - 1]; if (time && pc.linked && pt?.time && time < "12:00" && time < pt.time && (when ?? lastDay ?? today) === (pt.when ?? today) && !/\b\d{1,2}(?::\d\d)?\s?am\b|\bmorning\b/i.test(pc.text)) { const h2 = Number(time.slice(0, 2)) + 12; if (h2 < 24) { time = `${h2}${time.slice(2)}`; tod = h2 < 17 ? "afternoon" : "evening"; } } }
    if (dueThen && !due) { due = dueThen; if (when === dueThen) when = null; }
    if (snowy != null) { if (time && time >= "15:00" && time <= "19:59" && !/\d\s?(?:am|pm)\b|\b(?:tonight|evening|afternoon)\b/i.test(pc.text)) { time = `${String(Number(time.slice(0, 2)) - 12).padStart(2, "0")}${time.slice(2)}`; tod = "morning"; guess = true; if (!saidDay) when = snowy || (when ?? null); } snowy = null; }
    if (readyBy && !when && !due && !time && !idea) due = readyBy;
    readyBy = null;
    // "Write the lesson for kids church this Sunday", "print the handouts for Friday": ready by then.
    if (when && !due && !time && PREP.test(title) && new RegExp(String.raw`\bfor\s+(?:(?:the|my|our)\s+)?(?:[\w']+\s+){0,6}?(?:on\s+|this\s+|next\s+)?(?:${DAY_WORD})\b`, "i").test(pp)) { due = when; when = null; dueFor = later7(due, raw); if (dayCtx?.when && dayCtx.when < due) { when = dayCtx.when; tod = tod ?? dayCtx.tod; } }
    else if (!when && !due && !time && !idea && dueFor && pc.joined && PREP.test(title)) due = dueFor; // "…for kids church this Sunday and cut out the crafts and print the pages"
    else if (pc.linked || pc.fresh || pc.so || saidDay || (!pc.joined && lead.action && !dueFor)) dueFor = null;
    const plan = lastPlan as { day: string; id: string; title: string } | null, prev = items[items.length - 1], justAfter = !!plan && prev?.id === plan.id;
    if (/^(?:get up|wake up)\b/i.test(items[items.length - 1]?.title ?? "") && items[items.length - 1]?.when) story = true; else if (pc.fresh) story = false;
    const sameTrip = justAfter || (!!prev?.when && prev.when === lastDay && ((!!prev.time && /^(?:lunch|dinner|breakfast|coffee)$/i.test(title)) || ERRAND.test(prev.title) || /^(?:get up|wake up|leave|meet|visit)\b/i.test(prev.title)));
    if (!when && !due && !idea && BY_THEN.test(raw) && lastDay) due = lastDay;
    // "…our anniversary on the 14th, so I need to order flowers, book a sitter…": ready by then, the whole run of them.
    if (!when && !due && !time && !idea && !dayCtx && pc.so && lastDay && prev && (prev.when === lastDay || prev.due === lastDay)) { due = lastDay; dueFor = due; }
    else if (!when && !due && !time && !idea && !dayCtx && dueFor && !pc.linked && !pc.fresh && (pc.joined || !lead.action)) due = dueFor;
    if (!when && !due && !idea) {
      // "…on Saturday, so I need to be there at noon", "then at 3 I have to pick up the trailer": the day he's talking about.
      if (timeOnly && lastDay && !pc.fresh && (pc.so || !dayCtx)) when = lastDay;
      else if (pc.after && lastDay && (!dayCtx || justAfter)) when = lastDay;
      else if (dayCtx && offCtx && dayCtx.when === offCtx && !time && (PREP.test(title) || /^(?:check|ask|call|text|invite|pack)\b/i.test(title))) due = offCtx;
      else if (dayCtx) { when = dayCtx.when; due = dayCtx.due; tod = tod ?? dayCtx.tod; }
      else if (pc.linked && lastWhen && !lastTimed) when = lastWhen; // "call Dave tomorrow at 9 then mow": nine o'clock was Dave's
      else if (pc.linked && !pc.fresh && lastDay && STATED.test(raw)) when = lastDay; // "…Sunday, and then I'm on the safety team for both services"
      else if (story && !pc.fresh && lastDay && (pc.joined || pc.linked)) when = lastDay; // "get up at 5:30 tomorrow and work out and then do my devotions"
      else if (!pc.fresh && lastDay && (!lead.action || (pc.linked && justAfter)) && (ERRAND.test(title) || /^(?:lunch|dinner|breakfast|coffee|church|nap)$/i.test(title)) && sameTrip && (pc.joined || pc.linked)) when = lastDay; // "dentist Tuesday at 10 then pick up the prescription", "get up at 5 tomorrow and go to the gym"
      else if (justAfter && !pc.linked && !pc.fresh) {
        // "I have a meeting tomorrow at 9 and I need to bring the projector": that day. "…so we need to clean the house": ready by then.
        if (/^(?:bring|pack|wear|unlock|leave|be there|show up|arrive)\b/i.test(title)) when = plan!.day;
        else if (pc.so || FOR_THAT.test(raw) || /^(?:print|prep|prepare|get ready|have)\b/i.test(title)) due = plan!.day;
      }
    }
    if (!when && timeOnly) when = today;
    if ((saidDay || dueThen) && !f.repeat) { when = later7(when, raw); due = later7(due, raw); }
    if (f.repeat) { when = (f.when as string | undefined) ?? when; due = null; if (lastDay && lastDay > today && /\bthat\s+(?:whole\s+)?week\b/i.test(raw)) { when = lastDay; title = title.replace(/\s+that\s+(?:whole\s+)?week$/i, ""); } }
    // "demo monday, install wednesday, set the countertops friday": that's the Friday after Wednesday.
    const wdTok = parsed.tokens.find((t) => t.type === "when" && /^(?:on\s+)?(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*$/i.test(t.raw.trim()));
    if (when && wdTok && lastWd && lastWhen && when < lastWhen && pc.sent === lastSent && inProject) when = C.addDays(when, 7); // one job's days go in order; separate chores don't (Dec 29)
    if (when && due && when > due) when = null;
    if (idea && (f.repeat || time)) { idea = false; if (!when && f.repeat) when = (f.when as string | undefined) ?? today; }
    if (idea && (saidDay || time) && (when || due) && !/\b(?:some ?day|one day|eventually|down the road|i wish|what if|ideas?)\b/i.test(raw)) idea = false; // "I'd like to finish the deck this week"
    // "I went to the store and got everything but forgot the diapers, so…": how it went, not something to do (Dec 29).
    if (o.doer && !idea && !MUST.test(raw) && !due && !(when && when > today) && ((PASTISH.test(title) && /^(?:(?:i|we)\s+(?:(?:just|already|finally|also)\s+)*)?[a-z]+\b/i.test(raw)) || /^(?:i|we)\s+(?:(?:just|already|finally|also)\s+)*(?!need|feed|weed|seed)[a-z]{2,}ed\s/i.test(raw)) || (o.doer && !MUST.test(raw) && EARLIER.test(raw))) {
      const ob = raw.match(/\b(?:dropped|took|left|sent|bought|got|picked|loaned|lent|borrowed)\s+((?:the|my|our)\s+[\w-]+)/i); if (ob) lastObject = ob[1].toLowerCase();
      const line = cap1(raw.replace(/[.\s]+$/, "")); if (nx1(i)) pendingNote = (pendingNote ? pendingNote + " " : "") + line + "."; else add(base(line, "thought")); lastWhen = null; continue;
    }
    const dest: DumpDest = idea ? "someday" : when && when <= today ? "today" : when || due ? "date" : "later";

    const why = [asked ? cap1(raw.replace(/[.\s]+$/, "")) + "." : null, moved || (sh.cut && !asked) || leftOut(raw, `${title} ${C.areaList(data).find((a) => a.id === home?.areaId)?.name ?? ""} ${home?.projectId ? ix.projects.find((x) => x.p.id === home!.projectId)?.p.name ?? "" : ""} ${asked ? asked[0] : ""} ${f.repeat ? raw : ""}`) ? cap1(raw.replace(/[.\s]+$/, "")) + "." : null, pendingNote, forWho && !new RegExp(esc(forWho), "i").test(title) ? `For ${forWho}.` : null]
      .filter((x, k, a): x is string => !!x && a.indexOf(x) === k);
    pendingNote = null;
    const it: DumpItem = {
      ...base(title, dest),
      when: dest === "today" ? today : dest === "someday" ? null : when, due: dest === "someday" ? null : due,
      time, tod, est: (f.est as number | undefined) ?? est.est, ...(guess ? { guess } : {}),
      contexts: (f.contexts as string[] | undefined) ?? [],
      projectId: (f.projectId as string | undefined) ?? home?.projectId ?? null,
      areaId: (f.areaId as string | undefined) ?? home?.areaId ?? null,
      newProject: f.projectId || f.areaId ? null : home?.newKey ?? null,
      notes: why.length ? why.join("\n") : null,
    };
    if (f.repeat) it.repeat = f.repeat as RepeatRule;
    if (add(it)) {
      if (when && (saidDay || timeOnly)) lastDay = when;
      lastWho = title.match(NAMED)?.[1] ?? title.match(SENT_TO)?.[1] ?? title.match(AT_THEIRS)?.[1] ?? raw.match(NAMED)?.[1] ?? lastWho;
      if (when) { lastWhen = when; lastSent = pc.sent; lastWd = !!wdTok; lastTimed = !!time; } else if (!inProject && !/^(?:get|bring|pack|load|grab)\b/i.test(title)) lastWhen = null; // a tarp to get for it doesn't end the day
      // What "it" will mean next. Things you go get (a tarp, straps) aren't what you then haul or install.
      const filled = title.match(/^(?:get|have)\s+(the\s+.{2,30}?)\s+([a-z]+)$/i);
      const o = filled && doing(filled[2]) ? filled[1] : /^(?:get|buy|grab|order|bring|borrow|rent)\b/i.test(title) ? null : objectOf(title);
      if (o) { const ob = o.replace(/^(?:a|an|\d+|two|three|four|five|six|some)\s+(?=[a-z])/i, "the "); lastObject = ob[0].toLowerCase() + ob.slice(1); }
    }
  }
  if (pendingNote) { if (prevItem()) noteOn(prevItem(), pendingNote); else add(base(pendingNote.replace(/\.$/, ""), "thought")); } // never dropped

  // A project offer needs at least two steps; otherwise its one step is just a task, and what he said is a task too (Dec 14).
  for (const pr of [...projects]) {
    const steps = items.filter((it) => it.newProject === pr.key);
    if (steps.length < 2) {
      steps.forEach((it) => { it.newProject = null; });
      projects.splice(projects.indexOf(pr), 1);
      const said = offerSaid.get(pr.key);
      if (said?.title && !items.some((x) => x.title.toLowerCase() === said.title.toLowerCase())) {
        const it = base(said.title, said.when ? "date" : "later");
        if (said.when) it.when = said.when;
        items.splice(Math.min(said.at, items.length), 0, it);
      }
    }
  }
  for (const it of items) prays(it);
  // "Pray for Seth's mom, surgery Friday at 8": hers, so it's a note on the prayer, not a plan of his.
  for (let n = items.length - 1; n > 0; n--) {
    const it = items[n], p = items[n - 1];
    if (p.dest !== "pray" || (it.from ?? 0) - (p.from ?? 0) > 1 || !/^(?:the |his |her |their )?(?:surgery|operation|chemo|treatment|funeral|service|scan|biopsy|test|tests|results|test results|procedure|court date|interview|due date|doctor'?s? (?:visit|appointment)|appointment)$/i.test(it.title)) continue;
    const day = it.when ?? it.due, on = [it.title, day ? C.longLabel(day) : "", it.time ? C.fmtTime(it.time) : ""].filter(Boolean).join(", ") + ".";
    p.notes = [p.notes, on].filter(Boolean).join(" "); items.splice(n, 1);
  }
  haveIt(items, data, nowMin, o.doer?.have);
  return { items, projects };
}

const clock = (t: string) => { const [h, m] = t.split(":").map(Number); return `${((h + 11) % 12) + 1}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "AM" : "PM"}`; };
const SHOP_HEAD = /^(?:buy|get|pick up|grab)\s+/i;
/** What he has already isn't added twice (one tap keeps it anyway). Said again with something new, the one he has gets it (Dec 30:
    "call Dave tomorrow at 2" was left out because "Call Dave" was on the list, with no day). */
export function haveIt(items: DumpItem[], data: HeadData, nowMin: number, has?: Have): void {
  const today = C.today(), open = [...data.tasks.values()].filter((t) => t.status === "open");
  const on = (d: string | null | undefined) => (!d ? "" : d === today ? " for today" : d < today ? "" : ` for ${(C.relLabel(d) as string).replace(/^Tomorrow$/, "tomorrow")}`);
  for (const it of items) {
    if (it.newProject || it.dest === "thought" || it.dest === "do" || it.dest === "fact") continue;
    if (it.dest === "event") {
      const day = has?.plans.filter((p) => p.day === it.when) ?? [], twin = day.find((p) => p.start === it.time && samePlan(p.title, it.title, true));
      if (twin) { it.keep = false; it.have = "On your calendar"; continue; }
      const other = it.time ? day.find((p) => p.start && samePlan(p.title, it.title)) : undefined; if (other) it.have = `Also at ${clock(other.start!)}`;
      continue;
    }
    if (it.dest === "pray") {
      const p = has?.prayers.find((x) => normTitle(x.text) === normTitle(it.title)), news = !!it.notes && !(p?.notes ?? "").toLowerCase().includes(it.notes.toLowerCase());
      if (p) { it.keep = news; it.have = news ? "On your prayer list. Adds the note" : "On your prayer list"; }
      continue;
    }
    if (it.dest === "shop") { // with the grocery list put away in Settings, his "Buy milk" tasks are the list
      const twin = open.find((t) => (t.grocery || SHOP_HEAD.test(t.title)) && normTitle(t.grocery ? t.title : t.title.replace(SHOP_HEAD, "")) === normTitle(it.title));
      if (twin) { it.dupOf = twin.id; it.adds = !twin.grocery && !!it.when && it.when !== twin.when; it.keep = it.adds; it.have = it.adds ? "On your list. Moves it" : "On your list"; }
      continue;
    }
    const twin = twinTask(it.title, it.projectId, open); if (!twin) continue;
    const a = againOf(twin, said(it, today), today, nowMin), p = a.kind === "news" ? a.patch : null;
    if (a.kind === "also") { it.have = twin.repeat ? `Also ${C.describeRule(twin.repeat).toLowerCase()}` : `Also${on(twin.when).replace(" for", "")}${twin.time ? ` at ${clock(twin.time)}` : ""}`; continue; }
    it.dupOf = twin.id; it.adds = !!p; it.keep = !!p;
    it.have = p ? `On your list. ${p.when || p.time || p.due ? "Moves it" : "Adds to it"}` : `On your list${on(twin.when)}`;
  }
}
/** What a row says about a task, for lib/same's whatsNew. */
export const said = (it: DumpItem, today: string) => ({ when: it.dest === "today" ? today : it.when, due: it.due, time: it.time, tod: (it.tod ?? null) as never, est: it.est, repeat: it.repeat ?? null, notes: it.notes });

/* A row that reads like half a thought: "I've got staff meeting…", "Is the fall cleanup", "Return", "Print the". */
const ODD_START = /^(?:i|i've|i'm|i'd|it|it's|is|are|was|that|that's|this|there|there's|he|she|they|we|you|due|and|but|so|because|if|when|of|to|for|with|not|then|also|like|at|on|in|by|from|who|which|where|how|why)\b/i;
/* "Went to the store", "Told Seth yes", "Worked 2 extra hours": something that happened, not something to do. */
/** "Yesterday I dropped the mower off at the shop": what happened, whatever day it says after. */
const EARLIER = /^(?:i|we)\s+(?:(?:just|already|finally|also)\s+)*(?!need|feed|weed)(?:[a-z]{2,}ed|forgot|left|went|had|got|did|saw|ran|made|took|met|told|said|put|cut|hit|slept|ate|felt|lost|found|broke|bought|sold|spent|worked)\b(?!.*\b(?:need|have to|gotta|should)\b).*\b(?:yesterday|last (?:night|week|month)|earlier(?: today)?|this morning|the other day)\b|^(?:yesterday|last (?:night|week)|this morning|earlier(?: today)?|the other day)[,\s]+(?:i|we|the|my)\b(?!.*\b(?:need|have to|gotta|should)\b)/i;
const PASTISH = /^(?:went|told|worked|changed|ran|got|had|was|were|did|made|took|gave|came|saw|said|left|talked|met|thought|knew|felt|heard|found|lost|bought|drove|ate|slept|woke|wrote|sent|sold|built|broke|spoke|taught|swept|hung|threw|picked|dropped|weighed|planned|decided|walked|called|texted|emailed|finished|started|stopped)\b(?! (?:up|with) (?:the|a)\b)/i;
/** Would he read this row twice? Then it's worth a second look (lib/ai-sort.ts). */
export function unsure(it: DumpItem): boolean {
  if (it.dest === "fact" || it.dest === "thought" || it.dest === "pray" || it.dest === "do") return false;
  const t = it.title.trim(), n = words(t);
  if (PASTISH.test(t)) return true;
  if (ODD_START.test(t) || /\b(?:the|a|an|and|of|to|my|our|or|is|are|so|that|which|about|because|for|with|from|by|than|as|if|when)$/i.test(t)) return true;
  if (it.dest === "shop") return n > 5;
  if (n > 11 || (n === 1 && isVerb(t) && !/^(?:salt|plow|shovel|mow|sweep|vacuum|mop|study|pack|shop|cook|pray|nap|rest|shower|workout|hunt|fish|stretch|run)$/i.test(t))) return true;
  return it.dest !== "event" && words(it.said ?? "") > 18;
}

/** "Pray for Thomas, he's having surgery Thursday" belongs on his prayer list, not among his tasks. With a time or a repeat it's something to do. */
function prays(it: DumpItem): void {
  if (it.time || it.repeat || it.projectId || it.newProject || !["today", "date", "later"].includes(it.dest)) return;
  // The title may have been cut short, with all of it in the note: read the longer one.
  const all = it.notes && /^(?:pray|add|put)\b/i.test(it.notes) ? it.notes.split("\n")[0] : null, p = (all && prayerOf(all)) || prayerOf(it.title); if (!p) return;
  const day = it.when ?? it.due, on = day && day > C.today() ? `For ${C.longLabel(day)}.` : "", dot = (t: string) => (/[.!?]$/.test(t) ? t : `${t}.`), rest = it.notes && it.notes.split("\n").filter((x) => x !== all).join("\n");
  Object.assign(it, moveItem(it, "pray"), { title: cap1(p.text), notes: datedNote([p.notes ? dot(p.notes) : "", rest, p.notes && dayIn(p.notes, C.today()) ? "" : on].filter(Boolean).join(" "), C.today()) || null });
}

/** Just the things (the old shape). */
export function sortDump(text: string, data: HeadData, s: HeadSettings, doer?: Doer | null): DumpItem[] {
  return planDump(text, data, s, { doer }).items;
}

/** Move an item somewhere else; dates follow the destination. */
export function moveItem(from: DumpItem, dest: DumpDest, date?: string | null): DumpItem {
  const today = C.today(), { act: _a, hint: _h, ...bare } = from; // his now, not Perch's to do
  const it: DumpItem = ["today", "date", "later", "someday"].includes(dest) && bare.adds ? bare : bare.have && bare.adds ? { ...bare, dupOf: null, adds: false, have: undefined } : bare;
  if (dest === "event") return { ...it, dest, when: it.when ?? today, time: it.time ?? "09:00" };
  if (dest === "fact" || dest === "pray") return { ...it, dest, when: null, due: null, time: null, tod: null, est: null, repeat: null, projectId: null, newProject: null };
  if (dest === "today") return { ...it, dest, when: today };
  if (dest === "date") return { ...it, dest, when: date ?? C.addDays(today, 1) };
  return { ...it, dest, when: null, ...(dest === "someday" || dest === "shop" || dest === "thought" ? { due: null, time: null } : {}) };
}
/** One plain sentence said to Talk: what it is, or null when it isn't clear (then Talk asks, or passes it on). */
export function saidItems(text: string, data: HeadData, s: HeadSettings, nowMin: number): DumpItem[] | null {
  const p = planDump(text, data, s, { nowMin });
  return p.items.length >= 1 && p.items.length <= 3 && !p.projects.length && p.items.every((x) => !["thought", "someday"].includes(x.dest) && !unsure(x) && !(x.dest === "event" && !x.time)) ? p.items : null;
}
