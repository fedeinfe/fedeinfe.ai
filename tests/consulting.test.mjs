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
