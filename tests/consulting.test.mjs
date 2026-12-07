import assert from "node:assert/strict";
import { test } from "node:test";
import { freeSlots, localDate, wallTime } from "../src/consulting/slots.ts";

const rules = {
  timeZone: "Europe/Rome",
  durationMinutes: 30,
  stepMinutes: 30,
  bufferMinutes: 15,
  minNoticeHours: 12,
  daysAhead: 3,
  week: { 1: [["18:00", "19:30"]], 2: [["18:00", "19:30"]], 3: [["18:00", "19:30"]] },
};
const iso = (slots) => slots.map((slot) => new Date(slot).toISOString());

test("wall time follows the zone through the clock change", () => {
  assert.equal(new Date(wallTime("2027-01-11", "18:00", "Europe/Rome")).toISOString(), "2027-01-11T17:00:00.000Z");
  assert.equal(new Date(wallTime("2027-07-12", "18:00", "Europe/Rome")).toISOString(), "2027-07-12T16:00:00.000Z");
  // The night the clocks go forward: 03:30 exists, one hour ahead of winter time.
  assert.equal(new Date(wallTime("2027-03-28", "03:30", "Europe/Rome")).toISOString(), "2027-03-28T01:30:00.000Z");
  assert.equal(localDate(Date.parse("2027-01-11T23:30:00Z"), "Europe/Rome"), "2027-01-12");
});

test("slots come from the weekly hours", () => {
  // Monday 11 January 2027, 08:00 in Rome. Monday evening is inside the notice, Tuesday and Wednesday are open.
  const now = Date.parse("2027-01-11T07:00:00Z");
  assert.deepEqual(iso(freeSlots({ ...rules, minNoticeHours: 0 }, [], now)).slice(0, 3), [
    "2027-01-11T17:00:00.000Z",
    "2027-01-11T17:30:00.000Z",
    "2027-01-11T18:00:00.000Z",
  ]);
  assert.equal(freeSlots(rules, [], now).length, 6);
  assert.equal(iso(freeSlots(rules, [], now))[0], "2027-01-12T17:00:00.000Z");
});

test("calendar events and the time around them are not offered", () => {
  const now = Date.parse("2027-01-11T07:00:00Z");
  // Tuesday 18:20–18:40 in Rome: with a 15 minute buffer it blocks 18:00 and 18:30, 19:00 stays free.
  const busy = [{ start: Date.parse("2027-01-12T17:20:00Z"), end: Date.parse("2027-01-12T17:40:00Z") }];
  const tuesday = iso(freeSlots(rules, busy, now)).filter((slot) => slot.startsWith("2027-01-12"));
  assert.deepEqual(tuesday, ["2027-01-12T18:00:00.000Z"]);
});

test("a call never runs past the end of a window", () => {
  const now = Date.parse("2027-01-11T07:00:00Z");
  const slots = iso(freeSlots({ ...rules, durationMinutes: 45 }, [], now)).filter((slot) => slot.startsWith("2027-01-12"));
  assert.deepEqual(slots, ["2027-01-12T17:00:00.000Z", "2027-01-12T17:30:00.000Z"]);
});

// ---- Calendar files, as iCloud sends them

const { busyInFile } = await import("../src/consulting/icloud.ts");
const file = (...events) => ["BEGIN:VCALENDAR", "VERSION:2.0", ...events.flat(), "END:VCALENDAR"].join("\r\n");
const event = (...lines) => ["BEGIN:VEVENT", "DTSTAMP:20270101T000000Z", ...lines, "END:VEVENT"];
const range = [Date.parse("2027-01-11T00:00:00Z"), Date.parse("2027-01-25T00:00:00Z")];
const spans = (busy) => busy.map((span) => new Date(span.start).toISOString() + "/" + new Date(span.end).toISOString()).sort();

test("a calendar file gives its events as instants, whatever zone they are written in", () => {
  const text = file(
    event("UID:a", "DTSTART;TZID=Europe/Rome:20270112T100000", "DTEND;TZID=Europe/Rome:20270112T110000"),
    event("UID:b", "DTSTART:20270113T140000Z", "DTEND:20270113T150000Z"),
    event("UID:c", "DTSTART;TZID=America/New_York:20270114T090000", "DTEND;TZID=America/New_York:20270114T093000"),
  );
  assert.deepEqual(spans(busyInFile(text, ...range)), [
    "2027-01-12T09:00:00.000Z/2027-01-12T10:00:00.000Z",
    "2027-01-13T14:00:00.000Z/2027-01-13T15:00:00.000Z",
    "2027-01-14T14:00:00.000Z/2027-01-14T14:30:00.000Z",
  ]);
});

test("free, cancelled and out-of-range events do not take time", () => {
  const text = file(
    event("UID:a", "DTSTART;VALUE=DATE:20270112", "DTEND;VALUE=DATE:20270113", "TRANSP:TRANSPARENT"),
    event("UID:b", "DTSTART:20270113T140000Z", "DTEND:20270113T150000Z", "STATUS:CANCELLED"),
    event("UID:c", "DTSTART:20270301T140000Z", "DTEND:20270301T150000Z"),
    event("UID:d", "DTSTART;VALUE=DATE:20270115", "DTEND;VALUE=DATE:20270116"),
  );
  // Only the whole day without a "free" mark is left, from midnight to midnight in Rome.
  assert.deepEqual(spans(busyInFile(text, ...range)), ["2027-01-14T23:00:00.000Z/2027-01-15T23:00:00.000Z"]);
});

test("a repeating event takes every occurrence, minus the skipped and with the moved ones", () => {
  const text = file(
    event("UID:w", "DTSTART;TZID=Europe/Rome:20261201T180000", "DTEND;TZID=Europe/Rome:20261201T190000", "RRULE:FREQ=WEEKLY;BYDAY=TU,TH", "EXDATE;TZID=Europe/Rome:20270114T180000"),
    event("UID:w", "RECURRENCE-ID;TZID=Europe/Rome:20270119T180000", "DTSTART;TZID=Europe/Rome:20270119T160000", "DTEND;TZID=Europe/Rome:20270119T163000"),
  );
  assert.deepEqual(spans(busyInFile(text, ...range)), [
    "2027-01-12T17:00:00.000Z/2027-01-12T18:00:00.000Z",
    "2027-01-19T15:00:00.000Z/2027-01-19T15:30:00.000Z",
    "2027-01-21T17:00:00.000Z/2027-01-21T18:00:00.000Z",
  ]);
});

test("public holidays are closed, Easter Monday included", async () => {
  const { italianHoliday } = await import("../src/consulting/slots.ts");
  for (const date of ["2026-12-08", "2027-01-01", "2027-03-29", "2026-04-06", "2027-10-04"]) assert.equal(italianHoliday(date), true, date);
  for (const date of ["2026-12-09", "2027-03-28", "2027-03-30"]) assert.equal(italianHoliday(date), false, date);
  // Tuesday 8 December 2026 is a holiday: nothing that day, Wednesday is open.
  const now = Date.parse("2026-12-07T07:00:00Z");
  const open = iso(freeSlots({ ...rules, minNoticeHours: 0, closed: italianHoliday }, [], now)).map((slot) => slot.slice(0, 10));
  assert.deepEqual([...new Set(open)], ["2026-12-07", "2026-12-09"]);
});

// ---- Emails

const { confirmation, notice, invitation, googleLink } = await import("../src/consulting/mail.ts");
const booked = {
  start: Date.parse("2026-12-07T08:00:00Z"),
  end: Date.parse("2026-12-07T08:30:00Z"),
  name: "Anna <b>Rossi</b>",
  email: "anna@example.com",
  phone: "+39 333 123 4567",
  company: "Studio & Partner, Roma",
  team: "2–10",
  topics: ["Preventivi e offerte", "Report e numeri"],
  note: "Ricopiamo i preventivi\na mano <script>",
  channel: "phone",
  uid: "abc123@google.com",
};

test("the confirmation says when, how and what the visitor wrote, with what they typed escaped", () => {
  const message = confirmation(booked);
  assert.equal(message.to, "anna@example.com");
  assert.equal(message.replyTo, "info@fedeinfe.ai");
  assert.equal(message.subject, "Call confermata: lunedì 7 dicembre alle 9:00");
  assert.match(message.html, /Lunedì 7 dicembre 2026, 9:00–9:30/);
  assert.match(message.html, /Ti chiamo io al \+39 333 123 4567<br><span[^>]*>dal \+39 392 591 0822/);
  assert.match(message.html, /Studio &#38; Partner, Roma/);
  assert.match(message.html, /Ricopiamo i preventivi<br>a mano &#60;script&#62;/);
  assert.doesNotMatch(message.html, /<script>|<b>Rossi/);
  assert.match(message.text, /Cosa vorresti automatizzare: Preventivi e offerte, Report e numeri/);
  assert.equal(message.attachments[0].filename, "invito.ics");
});

test("a video call's confirmation leads with the Meet link", () => {
  const message = confirmation({ ...booked, channel: "video", phone: "", videoUrl: "https://meet.google.com/abc-defg-hij" });
  assert.match(message.html, /href="https:\/\/meet.google.com\/abc-defg-hij"[^>]*>Entra nella call/);
  assert.doesNotMatch(message.html, /Ti chiamo io/);
});

test("the notice to Federico answers to the visitor", () => {
  const message = notice({ ...booked, link: "https://www.google.com/calendar/event?eid=x" }, "me@example.com");
  assert.equal(message.to, "me@example.com");
  assert.equal(message.replyTo, "anna@example.com");
  assert.equal(message.subject, "Nuova call: Studio & Partner, Roma · lun 7 dic, 9:00");
  assert.match(message.html, /href="tel:\+393331234567"/);
  assert.match(message.html, /Apri nel calendario/);
});

test("the calendar file is valid: escaped text, folded lines, times in UTC", () => {
  const text = invitation(booked);
  const lines = text.split("\r\n");
  assert.ok(lines.every((line) => Buffer.byteLength(line) <= 75));
  assert.ok(lines.includes("DTSTART:20261207T080000Z"));
  assert.ok(lines.includes("UID:abc123@google.com"));
  assert.match(text.replace(/\r\n /g, ""), /DESCRIPTION:Call conoscitiva di 30 minuti sull’automazione dei processi di Studio & Partner\\, Roma\.\\nTi chiamo io/);
  assert.match(googleLink(booked), /dates=20261207T080000Z%2F20261207T083000Z/);
});
