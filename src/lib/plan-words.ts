/* Plans, the words (Dec 11; rewritten Dec 29). "I would love to be a calendar person but I am not": a plan he says goes on
   his calendar by itself. Said any way round, with the "hey" and the "I have a" and the "at Union Coffee" in any order:
     "Hey tomorrow I have a meeting at 6:30 in the morning with TJ at Union coffee"
        → Meeting with TJ · Wednesday 6:30–7:30 AM · Union Coffee
   How it reads one: hear.ts makes the words plain; the day, the time and the length come out (when.ts); then where and who;
   what's left is the thing itself, with how he brought it up taken off the front.
   A plan is an appointment word, a person ("with TJ"), or something he says is happening ("we're having people over"),
   with a day. A thing to do stays a task, even with a time ("call Dave tomorrow at 3"). Pure: no database. */
import { bareOf, hear } from "./hear";
import { clockMins, cutAt, dayIn, lengthIn, timeIn, type Clock, type Part } from "./when";
import { addDays } from "./time";
import { isChore, isKind, TAKES, unGerund } from "./verbs";

export interface Plan {
  title: string;
  day: string;
  start: string | null; // "15:30"; null when he didn't say a time yet
  end: string | null;
  place: string | null;
  who: string | null;   // the person it's with ("Marty"), for "confirm with Marty?" the day before
  guess?: boolean;      // he didn't say morning or night, and it could be either
  allDay?: boolean;     // "all day", said to "what time?"
  moved?: boolean;      // "the safety meeting got moved to Thursday": one he has already, at a new time
  known?: boolean;      // "my meeting with TJ is at 7": he may have it already
  dayless?: boolean;    // no day was said
}

/* Words that make it a plan with a time, not a to-do. */
export const APPT = /\b(appointments?|appts?|dentist|doctor|dr|orthodontist|optometrist|chiropractor|eye doctor|pediatrician|vet|check ?up|physical|ultrasound|surgery|haircut|meetings?|mtg|huddle|one[ -]on[ -]one|1[ -]on[ -]1|coffee|java|lunch|breakfast|brunch|dinner|supper|drinks|dessert|hangs?|hang ?out|date night|rehearsal|practice|game night|movie night|part(?:y|ies)|class|lecture|interview|walkthrough|walk-through|consult(?:ation)?|estimate|showing|tour|recital|concert|wedding|funeral|baptism|graduation|ceremony|shower|bible study|small group|home group|life group|youth group|youth night|prayer meeting|prayer night|worship night|counseling|conference|retreat|workshop|training|orientation|game|match|tournament|scrimmage|cookout|barbecue|bbq|potluck|bonfire|open house|flight|reservations?|service|chapel|play ?date|tee time|inspection|court|hearing|closing|get[- ]together|celebration|reunion|banquet|fundraiser|gathering|course|seminar|oil change|tire rotation|alignment|check[- ]in with|(?:phone|video|zoom|conference|teams) call|call with|zoom|webinar|audition|try ?outs?|sleepover|picnic|field trip|tour|tasting|massage|therapy|session|visit|exam|date|trip|babysitter|sitter)\b|^(?:church|sunday school|kids church|sunday service)$/i;
const EXPLICIT = /\s*\b(?:on|to|in(?:to)?|onto)\s+(?:my|the|our)\s+(?:google\s+)?calendar\b|^calendar[:,]?\s+/i;
/* Things to do, even with a time ("call Dave tomorrow at 3", "remind me to…"). */
const TODO = /^(?:remind me|reminder|remember to|don'?t (?:let me )?forget to|make sure|call(?!\s+with\b)|text|email|e-mail|message|phone(?!\s+call)|pay|buy|pick up|grab the|order|send|submit|finish|fix|clean|mow|print|sign|renew|cancel|return|move|push|shift|bump|reschedule|skip|drop|get the|take out|turn in|write|read|check|wash|ask|tell|find|look|install|replace|repair|paint|haul|shovel|salt|plow|unlock|lock|set out|bring|build|measure|quote|invoice|bill|mail|ship|review|update|study|work on|start|open|close|load|unload|empty|fill|sweep|mop|vacuum|wake me|wake up|get up|leave|head out|stop by|swing by|run|charge|water|feed|walk|change|switch)\b/i;
const VERBY = /^(?:be|go|do|make|get|have|take|give|put|set|let|keep|help|try|use|work|study|read|practice|prep|prepare|pray|exercise|lift|sleep|nap|rest|eat|cook|smoke|grill|bake|dig|hang|cut|sand|stain|prime|caulk|grout|tile|weld|wire|plumb|sort|pack|unpack|organize|declutter|pick|return|plan|devotions?|gym|workout|laundry|dishes|trash|groceries|homework|greek|hebrew|family time|quiet time|wind ?down)\b/i;
const NIGHT = /\b(dinner|supper|party|date night|rehearsal|game night|movie night|concert|drinks|tonight|evening|wedding|recital)\b/i;
const LONG = /\b(dinner|supper|party|wedding|concert|game|tournament|(?<!teacher |teacher's )conference(?! call)|retreat|training|recital|funeral|date night|movie)\b/i;

const hhmm = (min: number) => `${String(Math.floor(min / 60) % 24).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
/* "…at 9 and I need to bring the projector": that's two things, and the dump's to separate. */
const TWO = /\b(?:and|but|so|then|also|plus)\s+(?:then\s+|also\s+)?(?:i|we|he|she|they|abby)(?:'(?:m|re|ve|ll|s|d))?\s+(?:also\s+|just\s+|still\s+)?(?:need|needs|have|has|should|gotta|got|must|want|wants|gonna|going|will|can|bring|call|text|email|pick|buy|get)\b|\band\s+(?:then\s+)?(?:call|text|email|buy|pick\s+up|remind|clean|fix|order|finish|write|send|bring|take\s+out|drop\s+off)\b/i;
const cap1 = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The thing itself is an appointment: "staff meeting", "dinner with the Harpers". Not "breakfast sausages", "coffee filters", "meeting notes". */
const APPT_END = new RegExp(`(?:${APPT.source.replace(/^\\b\(/, "\\b(").split("|^(?:church")[0]})$|^(?:church|sunday school|kids church|sunday service)$`, "i");
export function apptHead(s: string): boolean {
  const np = s.replace(/[.,!?]+$/, "").split(/\s+(?:with|at|in|on|for|about|regarding|to|from|and|over|by|near|of|after|before|between|w\/)\s+|,\s*/i)[0].trim();
  return APPT_END.test(np) || /\b(?:call|check[- ]in)\s+with\b/i.test(s) || /^(?:one[ -]on[ -]one|1[ -]on[ -]1)\b/i.test(s) || TAKES.test(s);
}

/* ---------- names and places ---------- */
/* People who aren't a name: "with the elders", "with my dad". */
const PLAIN_WHO = new Set("guys guy team family kids kid boys girls youth elders elder staff neighbors neighbor crew group ladies men women board band couple parents parent pastors leaders leader dad mom father mother wife husband brother brothers sister sisters brother-in-law sister-in-law in-laws son daughter baby boss client clients customer plumber electrician contractor inspector doctor dentist landlord supplier rep insurance bank church office people everyone somebody someone friends friend buddy cousin cousins uncle aunt grandma grandpa grandparents volunteers students teacher teachers professor security trustees deacons interns greeters ushers guests tenants renters painters plumbers movers roofers installers adults teens toddlers missionaries drivers cleaners builders buyers sellers owners residents players coaches members others safety maintenance the a an my our his her their and or of from at".split(" "));
const TITLES = /^(?:pastor|dr|doctor|mr|mrs|ms|miss|coach|uncle|aunt|grandma|grandpa|professor|officer|brother|sister)\.?$/i;
/** "marty" → "Marty", "pastor mike" → "Pastor Mike", "my dad" stays, "dad" → "Dad". */
function personCase(s: string): string {
  const w = s.split(" "), bare = w.length === 1;
  return w.map((x, i) => {
    if (/[A-Z]/.test(x)) return i > 0 || !/^(?:The|My|Our|His|Her|Their)$/.test(x) ? x : x.toLowerCase();
    if (bare && /^(?:dad|mom|grandma|grandpa)$/i.test(x)) return cap1(x);
    if (TITLES.test(x) && w[i + 1] && !PLAIN_WHO.has(w[i + 1].toLowerCase())) return cap1(x);
    if (i > 0 && /^(?:the|my|our|his|her|their|a|an)$/i.test(w[0]) && !(/s$/.test(x) && i === 1 && /^the$/i.test(w[0]))) return x; // "the district", "my buddy from work"; "the harpers" are a family
    return PLAIN_WHO.has(x.toLowerCase().replace(/'s$/, "")) ? x : cap1(x);
  }).join(" ");
}
const PLAIN_PLACE = new Set("house home church work office shop gym park school store lobby building campus place apartment room conference classroom kitchen garage barn field farm lake river beach pool library hospital clinic bank airport station restaurant cafe hall center centre auditorium sanctuary chapel basement upstairs downstairs parking lot yard backyard parents parents' folks in-laws jobsite site property warehouse downtown main north south east west new old big small little front back side upper lower green blue red white black brown yellow gray grey youth kids kid's kids' nursery fellowship staff break meeting multipurpose multi-purpose training board community weight locker laundry living dining rec game media storage prayer worship choir coffee-shop the a an my our his her their your of and at in on for by to".split(" "));
const KNOWN: [RegExp, string][] = [[/\bpost falls\b/gi, "Post Falls"], [/\bcoeur d'? ?alene\b/gi, "Coeur d'Alene"], [/\bspokane valley\b/gi, "Spokane Valley"], [/\bspokane\b/gi, "Spokane"], [/\bhayden\b/gi, "Hayden"], [/\brathdrum\b/gi, "Rathdrum"], [/\bcda\b/gi, "CdA"], [/\bpf\b/gi, "PF"], [/\bzoom\b/gi, "Zoom"], [/\bmc ?donald'?s\b/gi, "McDonald's"]];
const SMALL = /^(?:the|of|and|at|in|on|for|a|an|by|to|&)$/i;
/** "Union coffee" → "Union Coffee", "the church" stays, "java" → "Java", "thomas's house" → "Thomas's house". */
export function placeCase(s: string): string {
  let w = s.trim().split(/\s+/);
  // "the food bank", "my buddy's shop", said small: they stay small ("the garnet" is a name).
  if (/^(?:the|my|our|his|her|their|a|an)$/i.test(w[0]) && w.length > 1 && !/[A-Z]/.test(w.slice(1).join("")) && PLAIN_PLACE.has(w[w.length - 1].toLowerCase().replace(/[.,]+$/, ""))) return known(w.join(" ").replace(/^\w/, (c) => c.toLowerCase()));
  const named = w.some((x) => !PLAIN_PLACE.has(x.toLowerCase().replace(/[.,]+$/, "").replace(/'s$/, "")) || (/^[A-Z]/.test(x) && !SMALL.test(x) && w.length > 1 && !/^(?:The|My|Our)$/.test(x)));
  const mine = /^(?:the|my|our|his|her|their)$/i.test(w[0]) || /'s?$/.test(w[0]);
  w = w.map((x, i) => {
    if (i === 0 && /^(?:the|my|our|his|her|their|a|an)$/i.test(x)) return x.toLowerCase();
    if (/[A-Z]/.test(x.slice(1)) || /\d/.test(x)) return x; // "CdA", "McDonald's", "Room 204"
    if (SMALL.test(x)) return x.toLowerCase();
    const plain = PLAIN_PLACE.has(x.toLowerCase().replace(/'s$/, ""));
    if (!named) return x.toLowerCase();
    return plain && mine ? x : cap1(x);
  });
  return known(w.join(" "));
}
const known = (t: string) => { for (const [re, n] of KNOWN) t = t.replace(re, n); return t; };

/* ---------- how he brings it up ---------- */
const ART = "(?:(?:a|an|another|my|our|the|some|this|that|one|a\\s+quick|a\\s+short|a\\s+little|a\\s+big|quick)\\s+)?";
const ME = "(?:i|we)";
const AM = "(?:i'?m|i\\s+am|we'?re|we\\s+are|i'?ll\\s+be|we'?ll\\s+be|i\\s+will\\s+be|we\\s+will\\s+be|gonna\\s+be|going\\s+to\\s+be)";
const ALSO = "(?:(?:also|just|actually|still|already|probably|kind\\s+of|supposedly|now|then)\\s+)*";
/* Whether it's something happening (a plan) or something to do ("I have to call Dave"). */
const LEADS: [RegExp, string, ("have" | "doing" | "put")?][] = [
  [/^(?:please\s+)?(?:remind\s+me|don'?t\s+let\s+me\s+forget|remember|make\s+sure\s+i\s+(?:remember|know))(?:\s+that)?\s+(?=(?:i|we)(?:\s+have|\s+got|'ve|'m|'re|\s+am|\s+are)\b(?!\s+to\b)|there'?s\b|there\s+is\b)/i, ""],
  [/^(?:please\s+)?remind\s+me\s+(?:about|of)\s+(?=(?:my|the|our)\s+)/i, ""],
  [new RegExp(`^${ME}\\s+${ALSO}(?:told|promised|agreed\\s+with)\\s+([\\w' ]+?)\\s+(?:that\\s+)?(?:i|we)(?:'d|'ll|\\s+would|\\s+will|\\s+could|\\s+can)\\s+(?:meet|see)\\s*(?:up\\s+)?(?:with\\s+)?(?:him|her|them)?\\s*`, "i"), "meeting with $1 ", "doing"],
  // "I just got off the phone with Marty and we're gonna meet": the meeting is the plan.
  [new RegExp(`^(?:i\\s+|we\\s+)?${ALSO}(?:got\\s+off\\s+the\\s+phone|talked|spoke|chatted|texted|met|ran\\s+into|heard\\s+(?:back\\s+)?from|called|emailed)\\s+(?:(?:with|to)\\s+)?([\\w'. ]+?)(?:,\\s*|\\s+)(?:and\\s+|so\\s+)?(?:we(?:'re|\\s+are|'ll|\\s+will)?|he(?:'s|\\s+is)?|she(?:'s|\\s+is)?|i(?:'m|\\s+am|'ll)?)\\s+${ALSO}(?:gonna\\s+|going\\s+to\\s+|can\\s+|will\\s+|wants\\s+to\\s+|want\\s+to\\s+|agreed\\s+to\\s+|planning\\s+(?:to|on)\\s+)?(?:meet(?:ing)?(?:\\s+up)?|get(?:ting)?\\s+together|talk(?:ing)?)(?:\\s+with\\s+(?:me|him|her|them|us))?\\s*`, "i"), "meeting with $1 ", "doing"],
  [new RegExp(`^([A-Za-z][\\w'.]*(?:\\s+[A-Z][\\w'.]*)?)\\s+(?:said|says|told\\s+me|texted(?:\\s+me)?|emailed(?:\\s+me)?|called|asked(?:\\s+me)?|just\\s+said|confirmed|agreed)\\s+(?:that\\s+|if\\s+|to\\s+)?(?:(?:he|she|they|we|i)(?:'s|'d|'ll|'re|\\s+is|\\s+are)?\\s+)?(?:can\\s+|could\\s+|will\\s+|wants?\\s+to\\s+|would\\s+like\\s+to\\s+|like\\s+to\\s+|is\\s+free\\s+to\\s+|free\\s+to\\s+)*meet(?:ing)?(?:\\s+(?:up|me|us))?(?:\\s+with\\s+(?:me|us))?\\s*`, "i"), "meeting with $1 ", "doing"],
  [/^([A-Za-z][\w'.]*(?:\s+[A-Z][\w'.]*)?)\s+(?:can|could|will|is\s+able\s+to|agreed\s+to|wants\s+to|would\s+like\s+to)\s+(?:meet(?:\s+(?:up|me|us))?(?:\s+with\s+(?:me|us))?|get\s+together)\s*(?=$|(?:at|in|for|about)\b)/i, "meeting with $1 ", "doing"],
  // "We moved the safety meeting to Thursday"
  [new RegExp(`^(?:${ME}|they|he|she)(?:'ve|\\s+have|\\s+had\\s+to)?\\s+${ALSO}(?:moved?|changed?|switched?|pushed?|rescheduled?|bumped?)\\s+(?:my|the|our)\\s+(.+?)(?:\\s+(?:back|up|out))?(?:\\s+to)?\\s*$`, "i"), "$1 is moved to", "doing"],
  [new RegExp(`^${ME}\\s+${ALSO}(?:told|promised)\\s+([\\w' ]+?)\\s+(?:that\\s+)?(?:i|we)(?:'d|'ll|\\s+would|\\s+will)\\s+(?:do|get|grab|have)\\s+(coffee|lunch|dinner|breakfast|drinks)(?:\\s+with\\s+(?:him|her|them))?\\s*`, "i"), "$2 with $1 ", "doing"],
  [new RegExp(`^(?:me\\s+and\\s+([\\w']+)|([\\w']+)\\s+and\\s+(?:i|me)|([\\w']+)\\s+(?:wants|would\\s+like|asked)\\s+to)\\s+${ALSO}(?:(?:are|will\\s+be|were)\\s+)?(?:going\\s+to\\s+|gonna\\s+|planning\\s+(?:to|on)\\s+)?(?:(?:get(?:ting)?|grab(?:bing)?|hav(?:e|ing)|do(?:ing)?|go(?:ing)?\\s+(?:out\\s+)?(?:to|for)|meet(?:ing)?\\s+(?:up\\s+)?for)\\s+${ART})(?=\\w)`, "i"), "\u0001$1$2$3\u0001", "doing"],
  [new RegExp(`^(?:me\\s+and\\s+([\\w']+)|([\\w']+)\\s+and\\s+(?:i|me)|([\\w']+)\\s+(?:wants|would\\s+like|asked)\\s+to)\\s+${ALSO}(?:(?:are|will\\s+be)\\s+)?(?:going\\s+to\\s+|gonna\\s+)?meet(?:ing)?(?:\\s+up)?(?:\\s+with\\s+(?:me|us))?\\s*`, "i"), "meeting with $1$2$3 ", "doing"],
  [new RegExp(`^${ME}\\s+${ALSO}(?:need|have|want|'ve\\s+got|got|gotta|am\\s+supposed|are\\s+supposed)\\s+(?:to\\s+)?(?=meet\\b|be\\b|attend|preach|speak|teach|lead\\b|have\\s+)`, "i"), "", "doing"],
  [/^(?:i|we)\s+(?:also\s+)?(?:start|begin)\s+(?:my\s+|our\s+|the\s+)?(?=[a-z])/i, "", "have"],
  [new RegExp(`^${AM}\\s+${ALSO}(?=on\\s+(?:call|duty|shift)\\b)`, "i"), "", "have"],
  [new RegExp(`^${ME}\\s+${ALSO}(?:told|promised)\\s+([\\w' ]+?)\\s+(?:that\\s+)?(?:i|we)(?:'d|'ll|\\s+would|\\s+will|\\s+could|\\s+can)\\s+help\\s+(?:him|her|them)\\b\\s*(?:out\\s+)?`, "i"), "help $1 ", "doing"],
  [new RegExp(`^${ME}\\s+${ALSO}(?:said|promised|agreed|volunteered|offered|signed\\s+up|committed|told\\s+[\\w']+(?:\\s+[A-Z][\\w']*)?)\\s+(?:that\\s+)?(?:(?:i|we)(?:'d|'ll|\\s+would|\\s+will|\\s+could|\\s+can)|to)\\s+(?=\\w)(?!be\\s+(?:home|there|back)\\b)`, "i"), "", "doing"],
  [new RegExp(`^${AM}\\s+${ALSO}supposed\\s+to\\s+(?=meet|be|have|go|attend|preach|speak|teach|lead|help|do)`, "i"), "", "doing"],
  [new RegExp(`^${ME}\\s+${ALSO}(?:'ve\\s+|have\\s+)?${ALSO}(?:schedule|scheduled|booked|set\\s+up|made|planned|got\\s+(?:scheduled|booked))\\s+${ART}(?=\\w)`, "i"), "", "have"],
  [new RegExp(`^${ME}\\s+${ALSO}(?:have|'ve|got)(?:\\s+got)?\\s+(?:the|my|our)\\s+(baby|kids|boys|girls|dog|nieces?|nephews?|grandkids)\\b|^${ME}'ve\\s+got\\s+(?:the|my|our)\\s+(baby|kids|boys|girls|dog|nieces?|nephews?|grandkids)\\b`, "i"), "\u0002$1$2", "have"],
  [new RegExp(`^${ME}(?:'ve|\\s+${ALSO}(?:have|will\\s+have|got|had)|'ll\\s+have|'d)\\s+${ALSO}(?:(?:have|got|gotten)\\s+)?(?:(?:also|just)\\s+)?${ART}(?!(?:to|got|have|been)\\s)(?=\\w)`, "i"), "", "have"],
  [new RegExp(`^${AM}\\s+${ALSO}(?:having|doing|getting|grabbing|going\\s+(?:out\\s+)?(?:to|for)\\s+(?=(?:get\\s+|grab\\s+|have\\s+|do\\s+)?(?:a\\s+|some\\s+)?(?:coffee|lunch|dinner|breakfast|brunch|drinks|supper|dessert|a\\s+movie))(?:get\\s+|grab\\s+|have\\s+|do\\s+)?|gonna\\s+(?:get|grab|have|do)|hosting|attending)\\s+${ART}(?=\\w)`, "i"), "", "doing"],
  [new RegExp(`^(?:there'?s|there\\s+is|there\\s+are|there'?ll\\s+be|there\\s+will\\s+be|it'?s|got|have)\\s+${ALSO}(?:going\\s+to\\s+be\\s+|gonna\\s+be\\s+)?${ART}(?!to\\s)(?=\\w)`, "i"), "", "have"],
  [new RegExp(`^${AM}\\s+${ALSO}(?:going\\s+to|gonna)\\s+(?=be\\b|go\\b|meet|help|preach|speak|teach|lead|play|watch|see|visit)`, "i"), "", "doing"],
  [new RegExp(`^${AM}\\s+${ALSO}going\\s+to\\s+`, "i"), "go to ", "doing"],
  [new RegExp(`^${AM}\\s+${ALSO}(?=[a-z]+ing\\b)`, "i"), "", "doing"],
  [/^(?:please\s+)?(?:add|put|schedule|book|set\s+up|create|make|calendar|pencil\s+in|plan|plan\s+for|let'?s\s+(?:do|plan|get|grab|have))(?:\s+(?:down|in|me|us))?[:,]?\s+(?:(?:a|an|my|our|the|another|some|in)\s+)?(?=\w)/i, "", "put"],
];
/* "Abby has a dentist appointment", "the baby's got a checkup" */
const THEIRS = /^((?:the\s+|my\s+|our\s+)?[a-z][\w'-]*(?:\s+[A-Z][\w'-]*)?)\s+(?:has|has\s+got|'s\s+got|got|is\s+having)\s+(?:(?:a|an|her|his|their|another|the(?=\s+(?:dentist|doctor|vet|orthodontist|eye doctor|pediatrician|chiropractor)\b))\s+)(?=\w)/i;
/* "the plumber is coming", "Dave's coming by to look at the deck", "my parents are coming over" */
const COMING = /^((?:the\s+|my\s+|our\s+|some\s+)?[a-z][\w'-]*(?:\s+(?!is\b|are\b|will\b)[a-z][\w'-]*){0,4}?)(?:\s+(?:is|are|will\s+be|might\s+be)|'s|'re)?\s+(?:gonna\s+be\s+|going\s+to\s+be\s+)?(coming|stopping|swinging|dropping|heading|flying|getting|arriving|visiting)(?:\s+(by|over|in|out|up|to\s+town|here))?(?=\s|$)/i;
/* "my dentist appointment is at 2", "the meeting got moved to Friday at 3", "church starts at 9" */
const COPULA = /\s+(?:is\s+(?:scheduled|set|planned|booked|happening|supposed\s+to\s+be|going\s+to\s+be|gonna\s+be|on|at|now)|will\s+be|starts|begins|kicks\s+off|(?:got|was|has\s+been|is\s+getting|is\s+now|is|gets)\s+(?:moved|changed|pushed|switched|rescheduled|bumped)(?:\s+(?:back|up|out))?(?:\s+to)?|(?:moved|rescheduled|pushed|switched)(?:\s+(?:back|up|out))?(?:\s+to)?|is|are|'s|goes)(?:\s+(?:for|at|on|to))?\s*$/i;

const MEAL = "(coffee|java|lunch|dinner|breakfast|brunch|drinks|supper|dessert|ice\\s+cream|a\\s+bite|food|a\\s+movie|a\\s+game)";
/** What's left, said the way it would be written on a calendar. */
function eventCase(s: string): string {
  let t = s.replace(/^[\s,.:-]+|[\s,.:-]+$/g, "");
  t = t.replace(/^(?:a|an|the|my|our|some|another)\s+(?=\S)/i, "");
  // "meeting TJ", "meet up with TJ", "meet with TJ for coffee"
  let m = new RegExp(`^meet(?:ing)?(?:\\s+up)?(?:\\s+with)?\\s+(.+?)\\s+for\\s+${MEAL}\\b(.*)$`, "i").exec(t);
  if (m) t = `${m[2].replace(/^a\s+/i, "")} with ${m[1]}${m[3]}`;
  t = t.replace(/^(?:meet|meeting)(?:\s+up)?\s+(?:with\s+)?(?=\S)(?!(?:at|on|in|for|about|regarding|and|room|notes|agenda|prep)\b)/i, "meeting with ").replace(/^meet(?:\s+up)?$/i, "meeting");
  t = t.replace(new RegExp(`^(?:get(?:ting)?|grab(?:bing)?|hav(?:e|ing)|do(?:ing)?|go(?:ing)?\\s+(?:out\\s+)?(?:to|for)|out\\s+(?:to|for))\\s+(?:a\\s+|some\\s+|an\\s+)?${MEAL}\\b`, "i"), "$1");
  t = t.replace(/^go(?:ing)?\s+to\s+(?:the\s+|a\s+|an\s+|my\s+|our\s+)?(dentist|doctor|vet|eye\s+doctor|chiropractor|orthodontist|pediatrician|gym|church|wedding|funeral|concert|party|game|movies?|bible\s+study|youth\s+group|small\s+group)\b/i, "$1");
  t = t.replace(/^dr\.?\s+(?=(?:appointment|appt|visit)\b)/i, "doctor ").replace(/\b(doctor|dentist|dr|eye|vet)'?s\s+(appointment|appt|visit|office)\b/gi, "$1 $2").replace(/\bappt\b/gi, "appointment");
  t = t.replace(/^(?:go(?:ing)?|head(?:ing)?\s+out)\s+(?=[a-z]+ing\b)/i, "");
  m = new RegExp(`^tak(?:e|ing)\\s+(.+?)\\s+(?:out\\s+)?(?:to|for)\\s+(?:a\\s+|an\\s+|the\\s+|some\\s+)?(dinner|lunch|breakfast|brunch|coffee|ice\\s+cream|dessert|drinks|supper)\\b(.*)$`, "i").exec(t);
  if (m) t = `${m[2]} with ${m[1]}${m[3]}`;
  // "helping Aaron move" → "help Aaron move", "preaching" → "preach"
  t = t.replace(/^(help|preach|teach|speak|lead|play|watch|visit|see|attend|work|host|serv|tak|driv|leav|mov|picking|bring|celebrat|hik)(?:t)?ing\b(?=\s+\S)/i, (_m, v: string) => ({ serv: "serve", tak: "take", driv: "drive", leav: "leave", mov: "move", celebrat: "celebrate", hik: "hike" } as Record<string, string>)[v.toLowerCase()] ?? v);
  // "be at the church for setup": the setup
  m = /^be\s+(?:(?:there|here|back)\s+)?(?:for|to)\s+(.+)$/i.exec(t); if (m) t = m[1].replace(/^(?:a|an|the)\s+/i, "");
  return cap1(t.replace(/\s+/g, " ").trim());
}

const WITH = /\b(?:with|w\/)\s+(?!me\b|you\b|it\b|that\b|this\b|them\b|him\b|her\b|us\b)(.+?)(?=\s+(?:at|in|on|for|about|regarding|to|from|over|because|so|and\s+(?:then|i|we)|then|around|by|near)\b|[,.;]|$)/i;
/** Who it's with: the words for the title, and the first person, to text the day before. */
function withWho(t: string): { a: number; b: number; said: string; who: string | null } | null {
  const m = WITH.exec(t); if (!m) return null;
  const said = personCase(m[1].trim()); if (!said || said.split(" ").length > 6) return null;
  const first = said.split(/\s*(?:,|\band\b|&)\s*/i)[0].trim(), mine = /^(?:my|our)\s+(dad|mom|wife|brother|sister|grandma|grandpa|uncle|aunt|boss|father|mother|cousin|brother-in-law|sister-in-law)$/i.exec(first);
  let who: string | null = null;
  if (mine) who = cap1(mine[1]);
  else if (!/^(?:the|a|an|my|our|some|his|her|their)\b/i.test(first)) { const n = first.split(" ").slice(0, TITLES.test(first.split(" ")[0]) ? 2 : 3).filter((x) => /^[A-Z]/.test(x)); who = n.length && !PLAIN_WHO.has(n.join(" ").toLowerCase().replace(/^(?:dad|mom)$/, "")) ? n.join(" ") : null; }
  if (who && /^(?:abby|abigail|wife)$/i.test(who)) who = null; // nobody texts his wife to confirm dinner
  return { a: m.index, b: m.index + m[0].length, said, who: who?.replace(/'s$/, "") ?? null };
}
const ROOM = "(?:(?:the|my|our|his|her|their)\\s+(?:[\\w']+\\s+){0,3}?(?:room|office|lobby|gym|building|auditorium|kitchen|sanctuary|chapel|basement|shop|garage|lot|classroom|cafe|hall|center|centre|foyer|campus|library|backyard|yard|fellowship\\s+hall)|room\\s+\\w+|(?:Post\\s+Falls|Coeur\\s+d'?\\s?Alene|CdA|Spokane(?:\\s+Valley)?|Hayden|Rathdrum|Sandpoint|Liberty\\s+Lake|Moscow|Lewiston|Kellogg|Athol|Seattle|Boise|Missoula|[A-Z][a-z]+ville))";
/** Where: "at Union Coffee", "over at my house", "in the lobby", "in Post Falls", "on Zoom". */
function whereIn(t: string): { a: number; b: number; place: string } | null {
  let m = /(?<!\b(?:look|looks|looked|looking|glance|peek|good|better|yell|laugh|mad|working|work)\s)\b(?:(?:over|down|out|up|back|here|right)\s+)?(?:at|@)\s+(?!\d+\s*(?:$|[,.]))(.+?)(?=\s+(?:with|about|regarding|for|on|because|so|and\s+(?:then|i|we)|then|from|to)\b|[,;]|\.(?:\s|$)|$)/i.exec(t);
  if (m && m[1].trim() && m[1].split(" ").length <= 9) return { a: m.index, b: m.index + m[0].length, place: placeCase(m[1].replace(/[.,]+$/, "")) };
  m = new RegExp(`\\b(?:over\\s+|down\\s+|up\\s+|out\\s+)?in\\s+(${ROOM})(?=\\s|[,.]|$)`, "i").exec(t);
  if (m) return { a: m.index, b: m.index + m[0].length, place: placeCase(m[1]) };
  m = /\b(?:on|over|via)\s+(zoom|teams|google\s+meet|facetime|the\s+phone)\b/i.exec(t);
  if (m) return { a: m.index, b: m.index + m[0].length, place: /^the/i.test(m[1]) ? "By phone" : cap1(m[1]) };
  return null;
}

/** Is this a plan for his calendar? The plan, or null (then it's a task, a question, or something else).
    `day`: the day a list is for ("Tomorrow: …"), when this one doesn't say its own. */
export function planOf(raw: string, today: string, o: { nowMin?: number; day?: string | null } = {}): Plan | null {
  let said = hear(raw, today).replace(/[.!]+$/, "").trim();
  if (!said || /\?$/.test(said)) return null;
  // A plan is one breath. A long one is a list or a story (Dec 14: "…breakfast sausages… tomorrow" was taken for a plan).
  if (said.split(/\s+/).length > 30 || (said.match(/[.;!]\s+\S/g) || []).length >= 2) return null;
  // "Saturday is men's breakfast at 8": men's breakfast, Saturday at 8.
  said = said.replace(new RegExp(`^((?:on\\s+|this\\s+|next\\s+)?(?:tomorrow|today|tonight|(?:sun|mon|tues|wednes|thurs|fri|satur)day|the\\s+\\d{1,2}(?:st|nd|rd|th)|[A-Z][a-z]+\\s+\\d{1,2})(?:\\s+(?:at\\s+)?(?:morning|night|afternoon|evening))?)(?:'s|\\s+is)\\s+(?!(?:my|our)\\s+(?:day\\s+off|birthday|anniversary)|the\\s+day|when|a\\s+(?:good|bad|busy|long)|not|good|fine|better|out|off|too|gonna|going)(.+)$`, "i"), "$2 $1");
  const explicit = EXPLICIT.test(said);
  if (explicit) said = said.replace(EXPLICIT, " ").replace(/\s+/g, " ").trim();
  // "I have a 6:30 AM meeting": the time comes out from between, and the words close up.
  const d0 = dayIn(said, today), d = d0 && d0.a === d0.b && (o.day || d0.day < today) ? null : d0, t = timeIn(said, d), len = lengthIn(said); // "the Christmas party", with Saturday already said
  if (!t && /^(?:please\s+)?(?:remind|don'?t\s+let\s+me|remember|make\s+sure)\b/i.test(said)) return null; // a reminder, not a plan
  if (!d && !o.day && !(t && (t.start.ap || APPT.test(said) || COMING.test(said)))) return null;
  // Cut from the back so the places stay right.
  let rest = said;
  const cuts = [d && { a: d.a, b: d.b }, t && { a: t.a, b: t.b }, len && !(t && len.a < t.b && len.b > t.a) && { a: len.a, b: len.b }].filter((x): x is { a: number; b: number } => !!x).sort((x, y) => y.a - x.a);
  // "a job at the Hendersons Saturday from 9 to 3 replacing their door": the place stops where the day was. What comes after it is about the plan.
  const gap = cuts.length ? Math.min(...cuts.map((c) => c.a)) : -1, tail = cuts.length ? rest.slice(Math.max(...cuts.map((c) => c.b))).trim() : "";
  let doing = "";
  if (gap > 0 && /^[a-z]+ing\s+\S/i.test(tail) && /\b(?:at|@)\s+\S[^,]*$/i.test(rest.slice(0, gap))) { doing = unGerund(tail); rest = rest.slice(0, rest.length - tail.length).trimEnd(); }
  for (const c of cuts) rest = cutAt(rest, c.a, c.b);
  rest = rest.replace(/\s+(?:at|on|from|by|around|for|starting|until)(?=\s*(?:$|,))/i, "").replace(/^(?:on|at|from|by|for)\s+(?=\S)/i, (m) => (/^at/i.test(m) ? m : "")).replace(/\s+/g, " ").trim();
  // "Saturday at 7 can you put a meeting…": with the day off the front, how he asks is first again.
  rest = bareOf(bareOf(rest).replace(/^i\s+(?:just\s+|almost\s+|totally\s+)?(?:forgot|remembered)\s+(?:about\s+|that\s+)?(?=\S)/i, ""));
  // "Lunch is at noon tomorrow": "Lunch is" → "Lunch"; "the meeting is … at Java" keeps its place.
  // Another time in what's left ("one at 9 with Seth and one at 2 with Chris"): two plans, not one.
  if (t && timeIn(rest, null)) return null;
  // "We got invited to the Johnsons": at the Johnsons'; "invited to a wedding": the wedding.
  const inv = /^(?:we|i)(?:'re|'ve\s+been|\s+are|\s+were|\s+was|\s+am|\s+got|\s+have\s+been)?\s+invited\s+(?:over\s+)?to\s+(.+)$/i.exec(rest);
  if (inv) rest = /^(?:the\s+)?[A-Z][\w']*s'?(?:\s+(?:house|place))?$/.test(inv[1]) ? `we're going to ${inv[1]} for dinner` : `I have ${inv[1]}`;
  rest = rest.replace(/^(?:right\s+)?after\s+(?:church|work|school|service|class)\s+(?=(?:i|we|i'm|we're|i've|we've)\b)/i, ""); // "after church we're going to…"
  // "We're going to Aaron's for lunch": lunch, at Aaron's.
  const out = new RegExp(`^(?:${AM}\\s+${ALSO})?(?:going|go|heading|head)\\s+(?:over\\s+)?to\\s+((?:the\\s+)?[A-Z][\\w']*(?:\\s+[A-Z][\\w']*){0,3}|my\\s+[\\w']+(?:'s)?(?:\\s+(?:house|place))?|[\\w]+'s(?:\\s+(?:house|place))?)\\s+for\\s+${MEAL}\\b(.*)$`).exec(rest.replace(/^(?:And|Then)\s+/i, ""));
  if (out && !/^(?:I|We)$/.test(out[1])) rest = `we're having ${out[2]} at ${out[1]}${out[3]}`;
  let at0 = whereIn(rest);
  if (at0) rest = cutAt(rest, at0.a, at0.b);
  let kind: "have" | "doing" | "put" | "" = "";
  const before = rest;

  for (let i = 0; i < 3; i++) {
    const hit = LEADS.find(([re]) => re.test(rest)); if (!hit) break;
    const next = rest.replace(hit[0], hit[1]).trim();
    if (!next || next === rest) break;
    rest = next; if (hit[2]) { kind = hit[2]; if (hit[2] !== "put") { if (hit[1].includes("\u0001")) break; if (hit[2] === "have" || !/^(?:meet|be|have|get|grab)/i.test(rest)) break; } }
  }
  // "TJ and I are getting coffee" → "coffee with TJ"
  if (TWO.test(rest)) return null;
  const pair = /^\u0001(.+?)\u0001(.*)$/.exec(rest); if (pair) rest = `${pair[2].trim()} with ${personCase(pair[1])}`.trim();
  if (!kind && !explicit) { const th = THEIRS.exec(rest); if (th && !/^(?:he|she|it|they|who|what|this|that)$/i.test(th[1])) { const name = th[1].replace(/^(?:the|my|our)\s+/i, ""); rest = `${personCase(name)}'s ${rest.slice(th[0].length)}`; kind = "have"; } }
  const com = kind ? null : COMING.exec(rest);
  if (com && !/^(?:i|we|he|she|it|they|that|this|what|who)$/i.test(com[1])) { rest = `${personCase(com[1].replace(/^(?:the|our|some)\s+/i, "").replace(/'s$/, ""))} ${com[2]}${com[3] ? ` ${com[3]}` : ""}${/^\s+(?:to|for|with)\b/i.test(rest.slice(com[0].length)) ? rest.slice(com[0].length) : ""}`; kind = "have"; }
  rest = rest.replace(/\s+(?:is|are|will\s+be)\s+(?=with\b)/i, " "); // "Lunch is with Dad"
  const cop = COPULA.exec(rest) ?? (at0 ? null : /\s+(?:is|are|starts|begins|will be)$/i.exec(rest));
  const known = !!cop && cop.index > 0 && /^(?:my|the|our)\s/i.test(before) || !!cop && /\b(?:starts|begins)\b/i.test(cop[0]);
  const moved = !!cop && cop.index > 0 && /\b(?:moved|changed|pushed|switched|rescheduled)\b/i.test(cop[0]);
  if (cop && cop.index > 0) { rest = rest.slice(0, cop.index); kind = kind || "have"; }
  if (t && (/^(?:i|we)(?:'ve|\s+have)(?:\s+got)?(?:\s+an?)?$/i.test(rest.trim()) || (kind === "have" && /^(?:an?|another|one)?$/i.test(rest.trim())))) { rest = "meeting"; kind = "have"; } // "I have a 9 AM tomorrow"
  if (!rest.trim()) return null;
  if (!explicit && kind !== "have" && TODO.test(rest) && !isKind(rest) && !/^(?:meeting|coffee|lunch|dinner|breakfast)\b/i.test(rest)) return null;
  // "Set up chairs with the youth", "make cookies with Abby": the doing is his, not a meeting.
  if (kind === "put" && !explicit && !apptHead(rest)) return null;
  // "I have to be at work at 6": being there is the whole of it. "I've got the baby from 8 to noon".
  if (/^be(?:\s+(?:there|here|back|over\s+there))?$/i.test(rest.trim())) { if (!at0) return null; rest = `Be at ${at0.place.replace(/^By phone$/, "home")}`; at0 = null; }
  rest = rest.replace(/^\u0002(.*?)(?:\s+all day)?$/, "With the $1");
  if (!explicit && /^(?:i|we|he|she|it|they|you|who|what|that|this)(?:'\w+)?\s+\S/i.test(rest)) return null; // a sentence, not a thing: "we're gonna reset the coffee", "I have to call Dave"
  const said0 = rest;
  let title = eventCase(rest);
  if (!title || title.replace(/[^a-z]/gi, "").length < 2) return null;
  if (/^(?:two|three|four|five|a\s+(?:couple|few|bunch|lot)|several|some|\d+)\s+\w+s\b/i.test(title)) return null; // "two meetings tomorrow": which ones?
  const w = withWho(title);
  if (w) title = `${title.slice(0, w.a)}with ${w.said}${title.slice(w.b)}`.replace(/\s+/g, " ").trim();
  if (/^with\s/i.test(title) && !/^with the (?:baby|kids|boys|girls|dog|nieces?|nephews?|grandkids)$/i.test(title)) title = kind === "have" ? `Meeting ${title.charAt(0).toLowerCase()}${title.slice(1)}` : cap1(title.replace(/^with\s+/i, ""));
  // "I'm going to print the coloring sheets at 3", "make the breakfast sausages at 3": to do, whatever words are in it.
  const compound = /^[a-z]+ing\s+(?!(?:the|a|an|my|our|some|his|her|their|up|out|off)\b)/i.test(said0) && apptHead(said0) && !/^(?:mak|cook|gett|buy|pack|order|pick|grabb|eat|hav|skipp|cancel|mov|reschedul|confirm)ing\b/i.test(said0); // "building inspection", "planning meeting"
  if (!explicit && !com && ((!compound && isChore(title)) || /\s+to\s+(?:do|finish|get\s+done|clean|fix|write|grade)\b/i.test(said0)) && !/^(?:get|grab)\s+(?:some\s+|a\s+)?(?:coffee|lunch|dinner|breakfast|brunch|drinks|dessert|food|a\s+bite)\s+with\b/i.test(said0)) return null;
  const happening = (kind === "have" || kind === "doing") && !!t && !/^(?:to|been|been to|a lot|lots|no|nothing|time|work|off|go to|laundry|homework|dishes|errands|chores)\b/i.test(title);
  const chore = (TODO.test(title) && !isKind(title)) || VERBY.test(title); // "study 6 to 8", "drop the truck off at Les Schwab at 8"
  const placed = !!t && !chore && !kind && (!!t.end || !!at0) && !!(d || o.day);
  if (!explicit && !apptHead(title) && !w && !happening && !placed) return null;
  if (!explicit && /^(?:work|working|off|home)$/i.test(title)) return null; // his shift: the day's own words handle it
  title = title.replace(/\b(abby|abigail|marty)\b/gi, (m) => cap1(m.toLowerCase())).replace(/\s+(?:on|at|for|to|in|and|with)$/i, "").replace(/[,.]+$/, "").trim();
  if (!title) return null;
  title = cap1(title.replace(/^about\s+(?=\d)/i, "").replace(/\s+to\s+(?:talk\s+(?:about|through|over)|discuss|go\s+over|chat\s+about|plan\s+out)\s+(?=\S)/i, " about "));
  if (doing && /^(?:job|work|project|appointment)$/i.test(title)) title = cap1(doing); // "a job at the Hendersons Saturday 9 to 3 replacing their back door"
  const night: Part | null = d?.part ?? null;
  let start: number | null = null, end: number | null = null, guess = false;
  if (t) {
    const s = clockMins(t.start, `${title} ${said}`, night), e = t.end ? clockMins(t.end, title, night) : null;
    start = s.min; guess = s.guess;
    if (e && t.end) {
      // One "PM" at the end covers both, when that works: "6 to 8 PM", but "11 to 1 PM" starts in the morning.
      if (!t.start.ap && t.end.ap) { const same = clockMins({ ...t.start, ap: t.end.ap }, title).min; start = same < e.min ? same : clockMins({ ...t.start, ap: t.end.ap === "pm" ? "am" : "pm" }, title).min; guess = false; end = e.min; }
      else end = t.end.ap ? e.min : clockMins(t.end, title, null, start + 60).min;
      while (end <= start && end + 720 <= 1440) end += 720;
      if (end <= start) end = start + 60;
    }
    if (end == null) end = start + (len?.mins ?? (LONG.test(title) ? 120 : 60));
    end = Math.min(end, 24 * 60 - 1);
    if (start >= 23 * 60 + 30 && !w && !explicit) return null; // "the quiz is Wednesday at 11:59": that's when it's due
  }
  let day = d?.day ?? null;
  // "Dentist Tuesday", said on a Tuesday: he'd have said "today". (hear.ts leaves dates and "this Tuesday" as they are.)
  if (d && day === today && !d.next && /^(?:on\s+|for\s+)?(?:sun|mon|tue|wed|thu|fri|sat)[a-z]*/i.test(said.slice(d.a, d.b)) && !/^this\b/i.test(said.slice(d.a, d.b))) day = addDays(today, 7);
  if (!day && o.day) day = o.day; // the day he said for the whole list
  if (!day) { day = today; if (o.nowMin != null && start != null && start <= o.nowMin) day = addDays(today, 1); } // "meeting at 3": today, unless 3 has gone by
  // "today at 9", said at noon: tonight.
  if (guess && start != null && o.nowMin != null && day === today && start < o.nowMin && start + 720 < 1440) { start += 720; end = end == null ? null : Math.min(end + 720, 1439); }
  return { title, day, start: start == null ? null : hhmm(start), end: end == null ? null : hhmm(end), place: at0?.place ?? null, who: w?.who ?? null, ...(guess ? { guess } : {}), ...(moved ? { moved } : known ? { known } : {}), ...(d || o.day ? {} : { dayless: true }) };
}

/** A plan he said without a time: "What time?" A bare time answers it ("3:30", "noon", "7pm", "seven in the morning"). */
export function withTime(p: Plan, said: string, today = p.day): Plan | null {
  if (/^(?:it'?s\s+)?(?:an?\s+)?all[- ]day(?:\s+(?:thing|long|event))?[.!]?$/i.test(said.trim())) return { ...p, start: null, end: null, allDay: true };
  const s = hear(said, today).replace(/^(?:it'?s|its|at|around|about|let'?s\s+(?:say|do)|make\s+it|probably|maybe|i\s+think)\s+/i, "").replace(/[.!]+$/, "").trim(), t = timeIn(/^\d/.test(s) || /^(?:from|noon|midnight)/i.test(s) ? "at " + s : s);
  if (!t || cutAt(/^\d/.test(s) || /^(?:from|noon|midnight)/i.test(s) ? "at " + s : s, t.a, t.b).replace(/\b(?:at|around|about|is|it'?s|its|sharp)\b/gi, "").trim()) return null;
  const a = clockMins(t.start, p.title), end = t.end ? clockMins(t.end, p.title, null, a.min + 60).min : null;
  return { ...p, start: hhmm(a.min), end: hhmm(Math.min(end && end > a.min ? end : a.min + (LONG.test(p.title) ? 120 : 60), 1439)), ...(a.guess ? { guess: true } : { guess: undefined }) };
}

/** A dump item that is a plan: a day, a time, and an appointment word or a person. */
export function isPlanTitle(title: string): boolean { return !(TODO.test(title) && !isKind(title)) && !isChore(title) && (apptHead(title) || WITH.test(title)); }
/** Who a plan is with ("Coffee with Marty" → "Marty"). */
export function whoOf(title: string): string | null { return withWho(title)?.who ?? null; }
export type { Clock };
export { NIGHT };
