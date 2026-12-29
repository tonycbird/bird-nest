import { describe, it, expect } from "vitest";
import { calendarRows, calDays, feedCalendar, ruleDates, zonedMs } from "../worker/ical";

const ME = "anthony@theheart.online";
const feed = (events: string) => [
  "BEGIN:VCALENDAR", "PRODID:-//Google Inc//Google Calendar 70.9054//EN", "VERSION:2.0", "X-WR-CALNAME:anthony@theheart.online", "X-WR-TIMEZONE:America/Los_Angeles",
  "BEGIN:VTIMEZONE", "TZID:America/Los_Angeles", "BEGIN:STANDARD", "TZOFFSETFROM:-0700", "TZOFFSETTO:-0800", "DTSTART:19701101T020000", "END:STANDARD", "END:VTIMEZONE",
  events, "END:VCALENDAR", "",
].join("\r\n");
const ev = (...lines: string[]) => ["BEGIN:VEVENT", ...lines, "END:VEVENT"].join("\r\n");

const STAFF = ev(
  "DTSTART;TZID=America/Los_Angeles:20250902T090000", "DTEND;TZID=America/Los_Angeles:20250902T100000",
  "RRULE:FREQ=WEEKLY;BYDAY=TU,TH", "EXDATE;TZID=America/Los_Angeles:20261217T090000",
  "UID:staff123@google.com", "SUMMARY:Staff meeting", "LOCATION:Post Falls campus\\, room 2",
  "LAST-MODIFIED:20250801T120000Z", "ORGANIZER;CN=Pastor:mailto:pastor@theheart.online",
  "ATTENDEE;CUTYPE=INDIVIDUAL;ROLE=REQ-PARTICIPANT;PARTSTAT=ACCEPTED;CN=anthony@theheart.on", " line:mailto:anthony@theheart.online",
  "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:This is an event reminder", "TRIGGER:-P0DT0H10M0S", "END:VALARM",
);
const MOVED = ev( // one Tuesday moved to 2 PM
  "DTSTART;TZID=America/Los_Angeles:20261215T140000", "DTEND;TZID=America/Los_Angeles:20261215T150000",
  "RECURRENCE-ID;TZID=America/Los_Angeles:20261215T090000", "UID:staff123@google.com", "SUMMARY:Staff meeting (moved)",
  "LAST-MODIFIED:20261212T200000Z",
);
const LUNCH = ev("DTSTART:20261216T200000Z", "DTEND:20261216T210000Z", "UID:lunch1@google.com", "SUMMARY:Youth Pastor lunch",
  "ATTENDEE;PARTSTAT=NEEDS-ACTION:mailto:anthony@theheart.online", "LAST-MODIFIED:20261212T180000Z");
const NOPE = ev("DTSTART:20261216T170000Z", "DTEND:20261216T180000Z", "UID:nope@google.com", "SUMMARY:Declined thing",
  "ATTENDEE;PARTSTAT=DECLINED:mailto:anthony@theheart.online");
const RETREAT = ev("DTSTART;VALUE=DATE:20261218", "DTEND;VALUE=DATE:20261221", "UID:retreat@google.com", "SUMMARY:Staff retreat");
const BOARD = ev("DTSTART;TZID=America/Los_Angeles:20260113T190000", "DTEND;TZID=America/Los_Angeles:20260113T200000",
  "RRULE:FREQ=MONTHLY;BYDAY=2TU", "UID:board@google.com", "SUMMARY:Board meeting");
const GONE = ev("DTSTART;TZID=America/Los_Angeles:20261214T080000", "DTEND;TZID=America/Los_Angeles:20261214T083000",
  "RRULE:FREQ=DAILY;COUNT=3", "UID:standup@google.com", "SUMMARY:Standup");
const GONE_ONE = ev("DTSTART;TZID=America/Los_Angeles:20261215T080000", "RECURRENCE-ID;TZID=America/Los_Angeles:20261215T080000",
  "UID:standup@google.com", "STATUS:CANCELLED", "SUMMARY:Standup");
const ENDED = ev("DTSTART;TZID=America/Los_Angeles:20261101T100000", "DTEND;TZID=America/Los_Angeles:20261101T110000",
  "RRULE:FREQ=WEEKLY;UNTIL=20261208T075959Z", "UID:ended@google.com", "SUMMARY:Old class");
const OUTLOOK = ev("DTSTART;TZID=Pacific Standard Time:20261219T100000", "DTEND;TZID=Pacific Standard Time:20261219T110000",
  "UID:040000008200E00074C5B7101A82E0080000000", "SUMMARY:Vendor walkthrough");

describe("live calendar: reading his private iCal address", () => {
  const { name, rows } = calendarRows(feed([STAFF, MOVED, LUNCH, NOPE, RETREAT, BOARD, GONE, GONE_ONE, ENDED, OUTLOOK].join("\r\n")), ME, "2026-12-13", "2026-12-19");
  const find = (id: string) => rows.filter((r) => r.google_id === id);

  it("reads the calendar name", () => expect(name).toBe("anthony@theheart.online"));
  it("a moved meeting shows at its new time under that day's instance id; a skipped one is gone", () => {
    expect(find("staff123_20261215T170000Z")).toEqual([expect.objectContaining({ day: "2026-12-15", start: "14:00", end: "15:00", title: "Staff meeting (moved)", updated: "2026-12-12T20:00:00Z" })]);
    expect(find("staff123_20261217T170000Z")).toEqual([]); // EXDATE
    expect(rows.filter((x) => x.title === "Staff meeting")).toEqual([]);
  });
  it("a one-off in UTC comes out in Pacific time; needs-action kept", () => {
    expect(find("lunch1")).toEqual([{ google_id: "lunch1", day: "2026-12-16", start: "12:00", end: "13:00", title: "Youth Pastor lunch", all_day: false, rsvp: "needsAction", updated: "2026-12-12T18:00:00Z", location: undefined }]);
  });
  it("declined ones stay out", () => expect(find("nope")).toEqual([]));
  it("all-day across days: one row per day in the window", () => {
    expect(find("retreat").map((r) => r.day)).toEqual(["2026-12-18", "2026-12-19"]);
    expect(find("retreat")[0]).toMatchObject({ all_day: true, start: null, end: null });
  });
  it("monthly on the second Tuesday: none this week", () => {
    expect(rows.filter((r) => r.title === "Board meeting")).toEqual([]);
    const { rows: jan } = calendarRows(feed(BOARD), ME, "2027-01-10", "2027-01-16");
    expect(jan.map((r) => [r.google_id, r.day, r.start])).toEqual([["board_20270113T030000Z", "2027-01-12", "19:00"]]);
  });
  it("COUNT and a cancelled instance", () => {
    expect(rows.filter((r) => r.title === "Standup").map((r) => r.day)).toEqual(["2026-12-14", "2026-12-16"]);
  });
  it("UNTIL in the past: nothing", () => expect(rows.filter((r) => r.title === "Old class")).toEqual([]));
  it("an Outlook invite's Windows zone name", () => {
    expect(rows.find((r) => r.title === "Vendor walkthrough")).toMatchObject({ google_id: "040000008200E00074C5B7101A82E0080000000", day: "2026-12-19", start: "10:00", end: "11:00" });
  });
  it("in time order", () => {
    const keys = rows.map((r) => r.day + (r.start ?? ""));
    expect([...keys].sort()).toEqual(keys);
  });
});

describe("live calendar: repeats and daylight saving", () => {
  it("a weekly 9:00 stays 9:00 across the March change, ids follow UTC", () => {
    const { rows } = calendarRows(feed(STAFF), ME, "2027-03-09", "2027-03-18");
    expect(rows.map((r) => [r.day, r.start, r.google_id, r.location, r.rsvp])).toEqual([
      ["2027-03-09", "09:00", "staff123_20270309T170000Z", "Post Falls campus, room 2", "accepted"],
      ["2027-03-11", "09:00", "staff123_20270311T170000Z", "Post Falls campus, room 2", "accepted"],
      ["2027-03-16", "09:00", "staff123_20270316T160000Z", "Post Falls campus, room 2", "accepted"],
      ["2027-03-18", "09:00", "staff123_20270318T160000Z", "Post Falls campus, room 2", "accepted"],
    ]);
  });
  it("rule dates: every other week, last Friday, yearly, BYSETPOS", () => {
    const yes = () => true;
    expect(ruleDates("2026-12-01", { FREQ: "WEEKLY", INTERVAL: "2", BYDAY: "TU" }, "2026-12-31", yes)).toEqual(["2026-12-01", "2026-12-15", "2026-12-29"]);
    expect(ruleDates("2026-10-30", { FREQ: "MONTHLY", BYDAY: "-1FR" }, "2027-01-31", yes)).toEqual(["2026-10-30", "2026-11-27", "2026-12-25", "2027-01-29"]);
    expect(ruleDates("2024-12-24", { FREQ: "YEARLY" }, "2026-12-31", yes)).toEqual(["2024-12-24", "2025-12-24", "2026-12-24"]);
    expect(ruleDates("2026-12-31", { FREQ: "MONTHLY", BYDAY: "MO,TU,WE,TH,FR", BYSETPOS: "-1" }, "2027-02-28", yes)).toEqual(["2026-12-31", "2027-01-29", "2027-02-26"]);
    expect(ruleDates("2026-01-31", { FREQ: "MONTHLY" }, "2026-05-31", yes)).toEqual(["2026-01-31", "2026-03-31", "2026-05-31"]);
    expect(ruleDates("2026-12-13", { FREQ: "DAILY", BYDAY: "MO,WE" }, "2026-12-20", yes)).toEqual(["2026-12-14", "2026-12-16"]);
  });
  it("wall time to instant", () => {
    expect(new Date(zonedMs("2026-12-15", "09:00:00", "America/Los_Angeles")).toISOString()).toBe("2026-12-15T17:00:00.000Z");
    expect(new Date(zonedMs("2027-07-01", "09:00:00", "America/Los_Angeles")).toISOString()).toBe("2027-07-01T16:00:00.000Z");
  });
});

describe("live calendar: the address and the days", () => {
  it("only a Google private address", () => {
    expect(feedCalendar("https://calendar.google.com/calendar/ical/anthony%40theheart.online/private-0a1b2c3d4e5f/basic.ics")).toBe("anthony@theheart.online");
    expect(feedCalendar("https://calendar.google.com/calendar/ical/anthony%40theheart.online/public/basic.ics")).toBeNull();
    expect(feedCalendar("http://calendar.google.com/calendar/ical/a%40b.c/private-0a1b/basic.ics")).toBeNull();
    expect(feedCalendar("https://evil.example/calendar/ical/a%40b.c/private-0a1b/basic.ics")).toBeNull();
    expect(feedCalendar("not a url")).toBeNull();
  });
  it("today through six days on, in Pacific time", () => {
    expect(calDays(Date.parse("2026-12-13T07:30:00Z"))).toEqual({ from: "2026-12-12", to: "2027-01-15" });
    expect(calDays(Date.parse("2026-12-13T08:30:00Z"))).toEqual({ from: "2026-12-13", to: "2027-01-16" });
  });
});

import { looksPrivate, readAgo, whyNot } from "../src/lib/livecal";
describe("live calendar: the Settings card's words", () => {
  it("checks the address before sending it", () => {
    expect(looksPrivate(" https://calendar.google.com/calendar/ical/anthony%40theheart.online/private-0a1b2c/basic.ics ")).toBe(true);
    expect(looksPrivate("https://calendar.google.com/calendar/embed?src=anthony%40theheart.online")).toBe(false);
  });
  it("says when it last read, and why not", () => {
    expect(readAgo(null)).toBe("Not read yet");
    expect(readAgo(1_000_000, 1_000_000 + 20_000)).toBe("Read just now");
    expect(readAgo(0 + 1, 1 + 14 * 60_000)).toBe("Read 14 min ago");
    expect(whyNot({ ok: false, status: 0, data: null })).toMatch(/offline/);
    expect(whyNot({ ok: false, status: 400, data: { why: "NOT_PRIVATE_ADDRESS" } })).toMatch(/basic\.ics/);
    expect(whyNot({ ok: false, status: 200, data: { linked: true, err: "Google says the address is gone (reset?)" } })).toBe("Google says the address is gone (reset?).");
  });
});
