// Tests for the public booking requests, run against the real server code
// with the fake database in place of Prisma.
const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { createFakeDb, WEEKDAYS_9_TO_5 } = require("./fakeDb");

const fake = createFakeDb();

// Swap the database module for the fake before the server loads it
const dbPath = require.resolve("../src/db");
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: { prisma: fake.client } };
delete process.env.ADMIN_PASSWORD;
const { app } = require("../src/index");

let server;
let base;
let call; // the event type most tests book
let other; // a second event type of the same host

before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, resolve);
  });
  base = `http://127.0.0.1:${server.address().port}/api/public`;
});

after(() => server.close());

beforeEach(() => {
  fake.reset();
  const host = fake.addUser({ timezone: "America/New_York" });
  fake.addSchedule(host, WEEKDAYS_9_TO_5);
  call = fake.addEventType(host, { slug: "intro-call", duration: 30 });
  other = fake.addEventType(host, { slug: "other-call", duration: 30 });
});

async function request(method, path, body) {
  const res = await fetch(base + path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body && JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
}

// Monday 4 January 2027, New York (UTC-5)
const NINE = { start: "2027-01-04T14:00:00.000Z", end: "2027-01-04T14:30:00.000Z" };
const NINE_THIRTY = { start: "2027-01-04T14:30:00.000Z", end: "2027-01-04T15:00:00.000Z" };
const GUEST = { name: "Ada Guest", email: "ada@example.com" };

const book = (slug, slot, guest = GUEST) =>
  request("POST", `/event-types/${slug}/book`, { ...guest, ...slot });

test("lists the open times for a date", async () => {
  const res = await request("GET", "/event-types/intro-call/slots?date=2027-01-04&timezone=America/New_York");
  assert.equal(res.status, 200);
  assert.equal(res.body.length, 16);
  assert.deepEqual(res.body[0], NINE);
});

test("lists only working days as available in a month", async () => {
  const res = await request("GET", "/event-types/intro-call/available-days?month=2027-01&timezone=America/New_York");
  assert.equal(res.status, 200);
  assert.equal(res.body.days.length, 21); // the weekdays of January 2027
  assert.ok(!res.body.days.includes("2027-01-02")); // a Saturday
});

test("books an open time and gives the guest a private link id", async () => {
  const res = await book("intro-call", NINE);
  assert.equal(res.status, 201);
  assert.match(res.body.uid, /^[0-9a-f-]{36}$/);
  assert.equal(fake.bookings().length, 1);
});

test("refuses a time that's already booked, on any event type", async () => {
  assert.equal((await book("intro-call", NINE)).status, 201);
  assert.equal((await book("intro-call", NINE)).status, 409);
  assert.equal((await book("other-call", NINE)).status, 409);
  assert.equal(fake.bookings().length, 1);
});

test("refuses times that aren't open slots", async () => {
  const offGrid = { start: "2027-01-04T14:15:00.000Z", end: "2027-01-04T14:45:00.000Z" };
  const evening = { start: "2027-01-04T23:00:00.000Z", end: "2027-01-04T23:30:00.000Z" };
  const tooLong = { start: NINE.start, end: "2027-01-04T15:00:00.000Z" };
  const past = { start: "2026-01-05T14:00:00.000Z", end: "2026-01-05T14:30:00.000Z" };
  for (const slot of [offGrid, evening, tooLong, past]) {
    assert.equal((await book("intro-call", slot)).status, 409, JSON.stringify(slot));
  }
  assert.equal(fake.bookings().length, 0);
});

test("checks the guest's name and email", async () => {
  assert.equal((await book("intro-call", NINE, { name: "", email: "ada@example.com" })).status, 400);
  assert.equal((await book("intro-call", NINE, { name: "Ada", email: "not-an-email" })).status, 400);
  assert.equal(fake.bookings().length, 0);
});

test("hidden event types can't be seen or booked", async () => {
  call.hidden = true;
  assert.equal((await request("GET", "/event-types/intro-call")).status, 404);
  assert.equal((await request("GET", "/event-types/intro-call/slots?date=2027-01-04")).status, 404);
  assert.equal((await book("intro-call", NINE)).status, 404);
});

test("the guest can move a booking to another time and keep its link", async () => {
  const { body: booked } = await book("intro-call", NINE);
  const res = await request("POST", `/bookings/${booked.uid}/reschedule`, NINE_THIRTY);
  assert.equal(res.status, 200);
  assert.equal(res.body.uid, booked.uid);
  assert.equal(res.body.start, NINE_THIRTY.start);
  assert.ok(res.body.rescheduledAt);
  // The old time is open again
  assert.equal((await book("other-call", NINE)).status, 201);
});

test("a booking can't be moved onto a taken time or the same time", async () => {
  const { body: mine } = await book("intro-call", NINE);
  await book("other-call", NINE_THIRTY);
  assert.equal((await request("POST", `/bookings/${mine.uid}/reschedule`, NINE_THIRTY)).status, 409);
  assert.equal((await request("POST", `/bookings/${mine.uid}/reschedule`, NINE)).status, 400);
});

test("the guest can cancel, which frees the time", async () => {
  const { body: booked } = await book("intro-call", NINE);
  const res = await request("POST", `/bookings/${booked.uid}/cancel`, { reason: "Ill today" });
  assert.equal(res.status, 200);
  assert.equal(res.body.status, "CANCELLED");
  assert.equal(res.body.cancelledBy, "guest");
  assert.equal(res.body.cancelReason, "Ill today");
  assert.equal((await book("intro-call", NINE)).status, 201);
});

test("a cancelled booking can't be cancelled again or moved", async () => {
  const { body: booked } = await book("intro-call", NINE);
  await request("POST", `/bookings/${booked.uid}/cancel`, {});
  assert.equal((await request("POST", `/bookings/${booked.uid}/cancel`, {})).status, 409);
  assert.equal((await request("POST", `/bookings/${booked.uid}/reschedule`, NINE_THIRTY)).status, 409);
});

test("an unknown booking link finds nothing", async () => {
  const unknown = "00000000-0000-0000-0000-000000000000";
  assert.equal((await request("GET", `/bookings/${unknown}`)).status, 404);
  assert.equal((await request("POST", `/bookings/${unknown}/cancel`, {})).status, 404);
});

const QUESTIONS = [
  { id: "topic", label: "What would you like to discuss?", type: "long", required: true },
  { id: "company", label: "Company", type: "short", required: false },
];

test("shows the event type's questions on the booking page", async () => {
  call.questions = QUESTIONS;
  const res = await request("GET", "/event-types/intro-call");
  assert.deepEqual(res.body.questions, QUESTIONS);
});

test("saves answers with each question's wording, skipping blank optional ones", async () => {
  call.questions = QUESTIONS;
  const res = await request("POST", "/event-types/intro-call/book", {
    ...GUEST, ...NINE, answers: { topic: "  Pricing  ", company: "" },
  });
  assert.equal(res.status, 201);
  const details = await request("GET", `/bookings/${res.body.uid}`);
  assert.deepEqual(details.body.answers, [
    { question: "What would you like to discuss?", answer: "Pricing" },
  ]);
});

test("refuses a booking without a required answer, or with one too long", async () => {
  call.questions = QUESTIONS;
  const missing = await request("POST", "/event-types/intro-call/book", { ...GUEST, ...NINE, answers: {} });
  assert.equal(missing.status, 400);
  assert.match(missing.body.message, /What would you like to discuss/);
  const tooLong = await request("POST", "/event-types/intro-call/book", {
    ...GUEST, ...NINE, answers: { topic: "ok", company: "x".repeat(201) },
  });
  assert.equal(tooLong.status, 400);
  assert.equal(fake.bookings().length, 0);
});

test("moving a booking keeps its answers", async () => {
  call.questions = QUESTIONS;
  const { body: booked } = await request("POST", "/event-types/intro-call/book", {
    ...GUEST, ...NINE, answers: { topic: "Pricing" },
  });
  const moved = await request("POST", `/bookings/${booked.uid}/reschedule`, NINE_THIRTY);
  assert.equal(moved.body.answers[0].answer, "Pricing");
});
