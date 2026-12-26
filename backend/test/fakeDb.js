// An in-memory stand-in for the Prisma client, supporting only the queries
// the slot and public booking code make. Tests never touch the real database.
const crypto = require("crypto");

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !(value instanceof Date);
}

function same(a, b) {
  return a instanceof Date || b instanceof Date ? +a === +b : a === b;
}

// Does a row match a Prisma-style `where`? Supports plain values, `not`,
// `lt`, `gt` and `equals`, and the booking -> eventType relation.
function matches(row, where, db) {
  return Object.entries(where || {}).every(([key, condition]) => {
    if (key === "eventType") {
      return matches(db.eventTypes.find((e) => e.id === row.eventTypeId), condition, db);
    }
    const value = row[key];
    if (!isPlainObject(condition)) return same(value, condition);
    return Object.entries(condition).every(([op, target]) => {
      if (op === "not") return !same(value, target);
      if (op === "lt") return value < target;
      if (op === "gt") return value > target;
      if (op === "equals") return same(value, target);
      throw new Error(`fakeDb: unsupported operator ${op}`);
    });
  });
}

function createFakeDb() {
  const db = {
    users: [],
    eventTypes: [],
    schedules: [],
    rules: [],
    overrides: [],
    bookings: [],
    nextId: 1,
  };

  const id = () => db.nextId++;

  function withEventType(booking, include) {
    if (!include?.eventType) return { ...booking };
    const eventType = db.eventTypes.find((e) => e.id === booking.eventTypeId);
    const user = db.users.find((u) => u.id === eventType.userId);
    const spec = include.eventType;
    let shaped = { ...eventType };
    if (spec.select) {
      shaped = Object.fromEntries(Object.keys(spec.select).map((k) => [k, eventType[k]]));
    }
    if (spec.include?.user) shaped.user = { ...user };
    return { ...booking, eventType: shaped };
  }

  const client = {
    user: {
      findUnique: async ({ where }) => db.users.find((u) => matches(u, where, db)) ?? null,
    },
    eventType: {
      findUnique: async ({ where, include }) => {
        const found = db.eventTypes.find((e) => matches(e, where, db));
        if (!found) return null;
        return include?.user
          ? { ...found, user: { ...db.users.find((u) => u.id === found.userId) } }
          : { ...found };
      },
    },
    availabilitySchedule: {
      findMany: async ({ where }) => db.schedules.filter((s) => matches(s, where, db)),
    },
    availabilityRule: {
      findMany: async ({ where }) => db.rules.filter((r) => matches(r, where, db)),
    },
    dateOverride: {
      findMany: async ({ where }) => db.overrides.filter((o) => matches(o, where, db)),
    },
    booking: {
      findMany: async ({ where, include }) =>
        db.bookings.filter((b) => matches(b, where, db)).map((b) => withEventType(b, include)),
      findUnique: async ({ where, include }) => {
        const found = db.bookings.find((b) => matches(b, where, db));
        return found ? withEventType(found, include) : null;
      },
      create: async ({ data }) => {
        const booking = {
          id: id(),
          uid: crypto.randomUUID(),
          status: "CONFIRMED",
          cancelledBy: null,
          cancelReason: null,
          rescheduledAt: null,
          answers: null,
          createdAt: new Date(),
          ...data,
        };
        db.bookings.push(booking);
        return { ...booking };
      },
      update: async ({ where, data }) => {
        const found = db.bookings.find((b) => matches(b, where, db));
        if (!found) throw Object.assign(new Error("not found"), { code: "P2025" });
        Object.assign(found, data);
        return { ...found };
      },
      updateMany: async ({ where, data }) => {
        const found = db.bookings.filter((b) => matches(b, where, db));
        found.forEach((b) => Object.assign(b, data));
        return { count: found.length };
      },
    },
    // The booking code locks with pg_advisory_xact_lock; nothing to do here
    $executeRaw: async () => 0,
    $transaction: async (work) =>
      typeof work === "function" ? work(client) : Promise.all(work),
  };

  // Test helpers for setting up data
  const helpers = {
    reset() {
      for (const key of ["users", "eventTypes", "schedules", "rules", "overrides", "bookings"]) {
        db[key] = [];
      }
      db.nextId = 1;
    },
    addUser(fields = {}) {
      const user = { id: id(), name: "Test Host", email: "host@example.com", timezone: "America/New_York", ...fields };
      db.users.push(user);
      return user;
    },
    addEventType(user, fields = {}) {
      const eventType = {
        id: id(),
        userId: user.id,
        title: "Test call",
        description: null,
        duration: 30,
        slug: `test-${db.nextId}`,
        beforeBuffer: 0,
        afterBuffer: 0,
        minimumNotice: 0,
        hidden: false,
        locationType: null,
        location: null,
        questions: [],
        ...fields,
      };
      db.eventTypes.push(eventType);
      return eventType;
    },
    // Weekly hours: { 1: [["09:00", "17:00"]], ... } (0 = Sunday)
    addSchedule(user, hours, fields = {}) {
      const schedule = { id: id(), userId: user.id, name: "Hours", isDefault: true, ...fields };
      db.schedules.push(schedule);
      for (const [day, ranges] of Object.entries(hours)) {
        for (const [startTime, endTime] of ranges) {
          db.rules.push({ id: id(), scheduleId: schedule.id, dayOfWeek: Number(day), startTime, endTime });
        }
      }
      return schedule;
    },
    addOverride(schedule, date, fields = {}) {
      const override = {
        id: id(),
        scheduleId: schedule.id,
        date: new Date(`${date}T00:00:00.000Z`),
        isBlocked: false,
        startTime: null,
        endTime: null,
        ...fields,
      };
      db.overrides.push(override);
      return override;
    },
    addBooking(eventType, start, end, fields = {}) {
      const booking = {
        id: id(),
        uid: crypto.randomUUID(),
        eventTypeId: eventType.id,
        name: "Guest",
        email: "guest@example.com",
        start: new Date(start),
        end: new Date(end),
        status: "CONFIRMED",
        cancelledBy: null,
        cancelReason: null,
        rescheduledAt: null,
        createdAt: new Date(),
        ...fields,
      };
      db.bookings.push(booking);
      return booking;
    },
    bookings: () => db.bookings,
  };

  return { client, ...helpers };
}

// Weekday hours used by most tests: Monday to Friday, 9:00-17:00
const WEEKDAYS_9_TO_5 = Object.fromEntries([1, 2, 3, 4, 5].map((d) => [d, [["09:00", "17:00"]]]));

module.exports = { createFakeDb, WEEKDAYS_9_TO_5 };
