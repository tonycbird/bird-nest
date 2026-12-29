/* What's coming up, live (Dec 29). The rules and the words are in headsup.ts; this reads the phone. */
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "./db";
import { dateStore } from "./dates";
import { dueBills } from "./budget";
import { focusNow, useFocus } from "./focus";
import { calendarNames, dayPrefs, pickedCalendars } from "./autofill";
import { aheadList, speaking, upStore, type Ahead, type AheadFacts } from "./headsup";
import { minutes, nowHHMM, today as todayKey } from "./time";
import { setSetting } from "./settings";

export async function factsNow(today = todayKey(), span = 30): Promise<AheadFacts> {
  const [tasks, projects, dates, marks, cal] = await Promise.all([
    db.tasks.where("status").equals("open").toArray(), db.projects.toArray(), dateStore.all(), upStore.all(), db.calendar.toArray()]);
  const bills = focusNow().bills ? await dueBills(today, span, 0).catch(() => []) : [];
  const picked = pickedCalendars(await dayPrefs(), calendarNames(cal));
  return { today, tasks: tasks.filter((t) => !!t.due), projects, dates, marks, bills, events: cal.filter((e) => e.day >= today && (!e.calendar || picked.has(e.calendar))), nowMin: minutes(nowHHMM()) };
}
/** Everything on its way (undefined while it loads). */
export function useAhead(today: string, span = 30): AheadFacts | undefined {
  const f = useFocus();
  return useLiveQuery(() => factsNow(today, span), [today, span, f.bills], undefined);
}
/** What speaks up today: past due, due, or at one of its steps. Bills and birthdays have their own lines. */
export const speakingNow = async (today = todayKey()): Promise<Ahead[]> => { const f = await factsNow(today, 0); return speaking(aheadList({ ...f, bills: [], events: [], dates: [] })); };

/* ---------- dates worth having (offered once; nothing is added that he doesn't tick) ----------
   Checked Dec 28 and 29, 2026: Idaho's five application periods (IDAPA 13.01.08.258), the IRS's estimated tax days,
   Montana's 2026 nonresident deadline (fwp.mt.gov) and Utah's 2026 one (onX). The last two are last year's: they say so. */
export interface FirstDate { key: string; title: string; opens?: string; due: string; why?: string; notes: string }
export const FIRST_DATES: FirstDate[] = [
  { key: "tax-q4", title: "Pay estimated tax for the fall", due: "2027-01-15", notes: "For handyman money made September to December 2026. irs.gov/payments" },
  { key: "id-bear", title: "Idaho spring bear application", opens: "2027-01-15", due: "2027-02-15", notes: "Controlled hunt draw. gooutdoorsidaho.com" },
  { key: "mt-elk", title: "Montana elk and deer application", due: "2027-04-01", why: "2026's date. Check 2027", notes: "April 1 was the 2026 deadline for nonresident combo licenses. Check the 2027 date at fwp.mt.gov." },
  { key: "ut-big", title: "Utah big game application", due: "2027-04-23", why: "2026's date. Check 2027", notes: "April 23 was the 2026 deadline. Check the 2027 date at wildlife.utah.gov." },
  { key: "id-moose", title: "Idaho moose, sheep or goat application", opens: "2027-04-01", due: "2027-04-30", notes: "Controlled hunt draw. gooutdoorsidaho.com" },
  { key: "id-elk", title: "Idaho deer and elk application", opens: "2027-05-01", due: "2027-06-05", notes: "Controlled hunts for deer, elk, pronghorn and fall bear. gooutdoorsidaho.com" },
];
export const FIRST_KEY = "firstdates";
export const firstDone = () => setSetting(FIRST_KEY, "done");
