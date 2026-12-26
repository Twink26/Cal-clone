// Tests for findSlots: which meeting times are open.
// The host is in New York; dates are in 2027 so they're always in the future.
const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { fromZonedTime } = require("date-fns-tz");
const { findSlots } = require("../src/slots");
const { createFakeDb, WEEKDAYS_9_TO_5 } = require("./fakeDb");

const NY = "America/New_York";
const MONDAY = "2027-01-04";
const FAR_PAST = new Date("2020-01-01T00:00:00Z"); // "now" for most tests

let fake;
let host;
let schedule;

beforeEach(() => {
  fake = createFakeDb();
  host = fake.addUser({ timezone: NY });
  schedule = fake.addSchedule(host, WEEKDAYS_9_TO_5);
});

// The whole of one calendar day in a timezone
function day(date, timezone = NY) {
  const next = new Date(Date.parse(`${date}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);
  return [fromZonedTime(`${date}T00:00:00`, timezone), fromZonedTime(`${next}T00:00:00`, timezone)];
}

async function slotsOn(eventType, date, options = {}) {
  const [from, to] = day(date, options.timezone);
  const user = { ...host };
  const slots = await findSlots(fake.client, { ...eventType, user }, from, to, {
    now: FAR_PAST,
    ...options,
  });
  return slots.map((s) => s.start.toISOString());
}

test("offers back-to-back slots across the host's working hours", async () => {
  const call = fake.addEventType(host, { duration: 30 });
  const slots = await slotsOn(call, MONDAY);
  assert.equal(slots.length, 16); // 9:00 to 16:30
  assert.equal(slots[0], "2027-01-04T14:00:00.000Z"); // 9:00 in New York (UTC-5)
  assert.equal(slots.at(-1), "2027-01-04T21:30:00.000Z"); // 16:30
});

test("offers nothing on a day without working hours", async () => {
  const call = fake.addEventType(host);
  assert.deepEqual(await slotsOn(call, "2027-01-03"), []); // Sunday
});

test("only offers slots that end by the end of working hours", async () => {
  const call = fake.addEventType(host, { duration: 45 });
  const slots = await slotsOn(call, MONDAY);
  assert.equal(slots.length, 10);
  assert.equal(slots.at(-1), "2027-01-04T20:45:00.000Z"); // 15:45, ends 16:30
});

test("a guest's day in another timezone can span two of the host's days", async () => {
  const call = fake.addEventType(host);
  // Tuesday in India runs from Monday 18:30 to Tuesday 18:30 UTC
  const slots = await slotsOn(call, "2027-01-05", { timezone: "Asia/Kolkata" });
  assert.equal(slots[0], "2027-01-04T18:30:00.000Z"); // Monday 13:30 in New York
  assert.ok(slots.includes("2027-01-05T14:00:00.000Z")); // Tuesday 9:00 in New York
  assert.equal(slots.length, 16);
});

test("keeps working hours in local time across a daylight saving change", async () => {
  const call = fake.addEventType(host);
  const before = await slotsOn(call, "2027-03-08"); // Monday, New York on UTC-5
  const after = await slotsOn(call, "2027-03-15"); // Monday, New York on UTC-4
  assert.equal(before[0], "2027-03-08T14:00:00.000Z");
  assert.equal(after[0], "2027-03-15T13:00:00.000Z");
});

test("supports several time ranges on one day", async () => {
  fake.reset();
  host = fake.addUser({ timezone: NY });
  fake.addSchedule(host, { 1: [["09:00", "12:00"], ["14:00", "17:00"]] });
  const call = fake.addEventType(host);
  const slots = await slotsOn(call, MONDAY);
  assert.equal(slots.length, 12);
  assert.ok(slots.includes("2027-01-04T16:30:00.000Z")); // 11:30
  assert.ok(!slots.includes("2027-01-04T17:00:00.000Z")); // 12:00 is a break
  assert.ok(slots.includes("2027-01-04T19:00:00.000Z")); // 14:00
});

test("uses the default schedule when there are several", async () => {
  fake.reset();
  host = fake.addUser({ timezone: NY });
  fake.addSchedule(host, { 1: [["09:00", "10:00"]] }, { isDefault: false });
  fake.addSchedule(host, { 1: [["15:00", "16:00"]] }, { isDefault: true });
  const call = fake.addEventType(host);
  assert.deepEqual(await slotsOn(call, MONDAY), [
    "2027-01-04T20:00:00.000Z",
    "2027-01-04T20:30:00.000Z",
  ]);
});

test("a blocked date override removes the whole day", async () => {
  fake.addOverride(schedule, MONDAY, { isBlocked: true });
  const call = fake.addEventType(host);
  assert.deepEqual(await slotsOn(call, MONDAY), []);
});

test("a date override with its own hours replaces the weekly hours", async () => {
  fake.addOverride(schedule, MONDAY, { startTime: "10:00", endTime: "11:00" });
  const call = fake.addEventType(host);
  assert.deepEqual(await slotsOn(call, MONDAY), [
    "2027-01-04T15:00:00.000Z",
    "2027-01-04T15:30:00.000Z",
  ]);
});

test("a booking on any of the host's event types takes that time", async () => {
  const call = fake.addEventType(host);
  const other = fake.addEventType(host);
  fake.addBooking(other, "2027-01-04T15:00:00Z", "2027-01-04T15:30:00Z");
  const slots = await slotsOn(call, MONDAY);
  assert.ok(!slots.includes("2027-01-04T15:00:00.000Z"));
  assert.ok(slots.includes("2027-01-04T15:30:00.000Z"));
});

test("cancelled bookings don't take time", async () => {
  const call = fake.addEventType(host);
  fake.addBooking(call, "2027-01-04T15:00:00Z", "2027-01-04T15:30:00Z", { status: "CANCELLED" });
  assert.ok((await slotsOn(call, MONDAY)).includes("2027-01-04T15:00:00.000Z"));
});

test("another host's bookings don't take time", async () => {
  const call = fake.addEventType(host);
  const otherHost = fake.addUser({ email: "other@example.com" });
  const theirs = fake.addEventType(otherHost);
  fake.addBooking(theirs, "2027-01-04T15:00:00Z", "2027-01-04T15:30:00Z");
  assert.ok((await slotsOn(call, MONDAY)).includes("2027-01-04T15:00:00.000Z"));
});

test("a booking's buffer after it blocks the next slot", async () => {
  const buffered = fake.addEventType(host, { afterBuffer: 15 });
  const call = fake.addEventType(host);
  fake.addBooking(buffered, "2027-01-04T15:00:00Z", "2027-01-04T15:30:00Z");
  const slots = await slotsOn(call, MONDAY);
  assert.ok(!slots.includes("2027-01-04T15:30:00.000Z")); // inside the 15 minutes
  assert.ok(slots.includes("2027-01-04T16:00:00.000Z"));
});

test("a booking's buffer before it blocks the slot just before", async () => {
  const buffered = fake.addEventType(host, { beforeBuffer: 15 });
  const call = fake.addEventType(host);
  fake.addBooking(buffered, "2027-01-04T15:00:00Z", "2027-01-04T15:30:00Z");
  const slots = await slotsOn(call, MONDAY);
  assert.ok(!slots.includes("2027-01-04T14:30:00.000Z")); // ends inside the 15 minutes
  assert.ok(slots.includes("2027-01-04T14:00:00.000Z"));
});

test("a new meeting's own buffer after it can't overlap a booking", async () => {
  const other = fake.addEventType(host);
  const call = fake.addEventType(host, { afterBuffer: 15 });
  fake.addBooking(other, "2027-01-04T15:00:00Z", "2027-01-04T15:30:00Z");
  const slots = await slotsOn(call, MONDAY);
  assert.ok(!slots.includes("2027-01-04T14:30:00.000Z")); // its buffer runs to 15:15
  assert.ok(slots.includes("2027-01-04T14:00:00.000Z"));
});

test("a new meeting's own buffer before it can't overlap a booking", async () => {
  const other = fake.addEventType(host);
  const call = fake.addEventType(host, { beforeBuffer: 15 });
  fake.addBooking(other, "2027-01-04T15:00:00Z", "2027-01-04T15:30:00Z");
  const slots = await slotsOn(call, MONDAY);
  assert.ok(!slots.includes("2027-01-04T15:30:00.000Z")); // its buffer starts 15:15
  assert.ok(slots.includes("2027-01-04T16:00:00.000Z"));
});

test("never offers times that have already passed", async () => {
  const call = fake.addEventType(host);
  const slots = await slotsOn(call, MONDAY, { now: new Date("2027-01-04T18:00:00Z") });
  assert.equal(slots[0], "2027-01-04T18:00:00.000Z");
});

test("respects the minimum notice", async () => {
  const call = fake.addEventType(host, { minimumNotice: 60 });
  const slots = await slotsOn(call, MONDAY, { now: new Date("2027-01-04T14:10:00Z") });
  assert.equal(slots[0], "2027-01-04T15:30:00.000Z"); // first start after 15:10
});

test("when rescheduling, the booking being moved doesn't block its own time", async () => {
  const call = fake.addEventType(host, { afterBuffer: 15 });
  const booking = fake.addBooking(call, "2027-01-04T15:00:00Z", "2027-01-04T15:30:00Z");
  const normal = await slotsOn(call, MONDAY);
  const moving = await slotsOn(call, MONDAY, { ignoreBookingId: booking.id });
  assert.ok(!normal.includes("2027-01-04T15:00:00.000Z"));
  assert.ok(moving.includes("2027-01-04T15:00:00.000Z"));
  assert.ok(moving.includes("2027-01-04T15:30:00.000Z")); // its buffer is free too
});

test("returns slots in time order without repeats", async () => {
  fake.reset();
  host = fake.addUser({ timezone: NY });
  // Two ranges that touch: 9-12 and 12-13
  fake.addSchedule(host, { 1: [["12:00", "13:00"], ["09:00", "12:00"]] });
  const call = fake.addEventType(host);
  const slots = await slotsOn(call, MONDAY);
  assert.deepEqual(slots, [...new Set(slots)].sort());
  assert.equal(slots.length, 8);
});
