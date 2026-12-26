const express = require("express");
const cors = require("cors");
const dotenv = require("dotenv");
const { addMinutes } = require("date-fns");
const { fromZonedTime, formatInTimeZone } = require("date-fns-tz");
const { prisma } = require("./db");
const { login, requireAdmin, check, isPasswordSet } = require("./auth");

dotenv.config();

const app = express();
const PORT = process.env.PORT || 4000;

// Hosts like Render sit behind a proxy; this gives login limits the real address
app.set("trust proxy", 1);
app.use(cors());
app.use(express.json());

// When ADMIN_PASSWORD is set, admin routes need a sign-in token.
// /api/public/* always stays open for guests.
app.use("/api", requireAdmin);
app.post("/api/auth/login", login);
app.get("/api/auth/check", check);

const DEFAULT_USER_ID = 1;

const DAY_MS = 24 * 60 * 60 * 1000;

function isValidTimezone(timezone) {
  if (typeof timezone !== "string" || !timezone) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: timezone });
    return true;
  } catch {
    return false;
  }
}

// Buffers are minutes kept free before and after a meeting
const BUFFER_OPTIONS = [0, 5, 10, 15, 20, 30, 45, 60, 90, 120];
const MAX_BUFFER = Math.max(...BUFFER_OPTIONS);

// Minimum notice: how many minutes ahead a meeting must be booked
const NOTICE_OPTIONS = [0, 15, 30, 60, 120, 240, 480, 720, 1440, 2880, 10080];

const MIN_DURATION = 5;
const MAX_DURATION = 720; // 12 hours
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MAX_SLUG = 80;
const MAX_TITLE = 100;
const MAX_DESCRIPTION = 2000;

// Checks an event type from a request. When creating, title, duration and
// slug are required; when updating, only the fields sent are checked.
// Returns { error } or { data } with only the fields to save.
function checkEventType(body, { creating }) {
  const data = {};
  const has = (key) => body[key] !== undefined;

  if (creating || has("title")) {
    const title = typeof body.title === "string" ? body.title.trim() : "";
    if (!title) return { error: "Title is required" };
    if (title.length > MAX_TITLE) {
      return { error: `Title must be at most ${MAX_TITLE} characters` };
    }
    data.title = title;
  }

  if (has("description")) {
    if (body.description !== null && typeof body.description !== "string") {
      return { error: "Description must be text" };
    }
    const description = (body.description || "").trim();
    if (description.length > MAX_DESCRIPTION) {
      return { error: `Description must be at most ${MAX_DESCRIPTION} characters` };
    }
    data.description = description || null;
  }

  if (creating || has("duration")) {
    const { duration } = body;
    if (
      !Number.isInteger(duration) ||
      duration < MIN_DURATION ||
      duration > MAX_DURATION
    ) {
      return {
        error: `Duration must be a whole number of minutes from ${MIN_DURATION} to ${MAX_DURATION}`,
      };
    }
    data.duration = duration;
  }

  if (creating || has("slug")) {
    const { slug } = body;
    if (typeof slug !== "string" || !slug) return { error: "URL is required" };
    if (slug.length > MAX_SLUG || !SLUG_PATTERN.test(slug)) {
      return {
        error: `URL can only use lowercase letters, numbers and single dashes, up to ${MAX_SLUG} characters`,
      };
    }
    data.slug = slug;
  }

  for (const key of ["beforeBuffer", "afterBuffer"]) {
    if (!has(key)) continue;
    if (!BUFFER_OPTIONS.includes(body[key])) {
      return { error: `${key} must be one of ${BUFFER_OPTIONS.join(", ")} minutes` };
    }
    data[key] = body[key];
  }

  if (has("minimumNotice")) {
    if (!NOTICE_OPTIONS.includes(body.minimumNotice)) {
      return {
        error: `minimumNotice must be one of ${NOTICE_OPTIONS.join(", ")} minutes`,
      };
    }
    data.minimumNotice = body.minimumNotice;
  }

  if (has("locationType") || has("location")) {
    const type = body.locationType ?? null;
    if (type !== null && !LOCATION_TYPES.includes(type)) {
      return { error: `locationType must be one of ${LOCATION_TYPES.join(", ")}, or null` };
    }
    const location = typeof body.location === "string" ? body.location.trim() : "";
    if (type === null) {
      data.locationType = null;
      data.location = null;
    } else {
      if (!location) return { error: "Add the meeting's link, phone number or address" };
      if (location.length > MAX_LOCATION) {
        return { error: `Location must be at most ${MAX_LOCATION} characters` };
      }
      if (type === "video" && !/^https?:\/\/\S+$/.test(location)) {
        return { error: "The video link must start with https://" };
      }
      if (type === "phone" && !/^\+?[\d\s().-]{6,}$/.test(location)) {
        return { error: "Enter a phone number using digits, spaces and + ( ) -" };
      }
      data.locationType = type;
      data.location = location;
    }
  }

  if (has("hidden")) {
    if (typeof body.hidden !== "boolean") return { error: "hidden must be true or false" };
    data.hidden = body.hidden;
  }

  return { data };
}

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const DAY_NAMES = [
  "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday",
];

// Checks weekly hours and date overrides. A day can have several time
// ranges, but they must not overlap. Returns an error message or null.
function availabilityError(rules, overrides) {
  for (const r of rules) {
    if (!Number.isInteger(r?.dayOfWeek) || r.dayOfWeek < 0 || r.dayOfWeek > 6) {
      return "Each time range needs a day from 0 (Sunday) to 6 (Saturday)";
    }
    const day = DAY_NAMES[r.dayOfWeek];
    if (!TIME_PATTERN.test(r.startTime) || !TIME_PATTERN.test(r.endTime)) {
      return `${day}: times must look like 09:00`;
    }
    if (r.startTime >= r.endTime) {
      return `${day}: each time range must end after it starts`;
    }
  }

  for (let day = 0; day < 7; day++) {
    const ranges = rules
      .filter((r) => r.dayOfWeek === day)
      .sort((a, b) => (a.startTime < b.startTime ? -1 : 1));
    for (let i = 1; i < ranges.length; i++) {
      if (ranges[i].startTime < ranges[i - 1].endTime) {
        return `${DAY_NAMES[day]}: time ranges overlap`;
      }
    }
  }

  for (const o of overrides) {
    if (
      typeof o?.date !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(o.date) ||
      Number.isNaN(Date.parse(`${o.date}T00:00:00.000Z`))
    ) {
      return "Each date override needs a valid date";
    }
    if (typeof o.isBlocked !== "boolean") {
      return `${o.date}: say whether the day is blocked`;
    }
    if (!o.isBlocked) {
      if (!TIME_PATTERN.test(o.startTime) || !TIME_PATTERN.test(o.endTime)) {
        return `${o.date}: set the hours for this date`;
      }
      if (o.startTime >= o.endTime) {
        return `${o.date}: the hours must end after they start`;
      }
    }
  }
  const dates = overrides.map((o) => o.date);
  const repeated = dates.find((d, i) => dates.indexOf(d) !== i);
  if (repeated) return `${repeated} has more than one override`;

  return null;
}

const LOCATION_TYPES = ["video", "phone", "in_person"];
const MAX_LOCATION = 500;
const MAX_CANCEL_REASON = 500;

const SLUG_TAKEN = { message: "That URL is already used by another event type" };
const EVENT_TYPE_NOT_FOUND = { message: "Event type not found" };

// The id from the URL, or null if it isn't a positive whole number
function idParam(req) {
  const id = Number(req.params.id);
  return Number.isInteger(id) && id > 0 ? id : null;
}

// A hidden event type can't be viewed or booked by the public
async function findBookableEventType(slug) {
  const eventType = await prisma.eventType.findUnique({
    where: { slug },
    include: { user: true },
  });
  return eventType && !eventType.hidden ? eventType : null;
}
const NOT_AVAILABLE = { message: "This event isn't available" };

function nextDate(date) {
  return new Date(Date.parse(`${date}T00:00:00.000Z`) + DAY_MS)
    .toISOString()
    .slice(0, 10);
}

// Open slots starting in [from, to). Working hours and date overrides are read
// in the host's timezone. eventType must include its user. When a booking is
// being rescheduled, pass its id as ignoreBookingId so its own time counts
// as free.
async function findSlots(db, eventType, from, to, { ignoreBookingId } = {}) {
  const hostTimezone = eventType.user.timezone;

  const schedules = await db.availabilitySchedule.findMany({
    where: { userId: eventType.userId },
  });
  const schedule = schedules.find((s) => s.isDefault) || schedules[0];
  if (!schedule) return [];

  // The host's calendar dates that this time range touches
  const firstDate = formatInTimeZone(from, hostTimezone, "yyyy-MM-dd");
  const lastDate = formatInTimeZone(new Date(to - 1), hostTimezone, "yyyy-MM-dd");

  const [rules, overrides, bookings] = await Promise.all([
    db.availabilityRule.findMany({ where: { scheduleId: schedule.id } }),
    db.dateOverride.findMany({ where: { scheduleId: schedule.id } }),
    // Any event type of this host blocks the time. Fetch a wider range so
    // bookings whose buffers reach into this range are included.
    db.booking.findMany({
      where: {
        status: "CONFIRMED",
        eventType: { userId: eventType.userId },
        ...(ignoreBookingId ? { id: { not: ignoreBookingId } } : {}),
        start: {
          lt: addMinutes(
            to,
            eventType.duration + eventType.afterBuffer + MAX_BUFFER
          ),
        },
        end: { gt: addMinutes(from, -(eventType.beforeBuffer + MAX_BUFFER)) },
      },
      include: {
        eventType: { select: { beforeBuffer: true, afterBuffer: true } },
      },
    }),
  ]);

  // A meeting's busy time includes its buffers
  const busy = bookings.map((b) => ({
    start: addMinutes(b.start, -b.eventType.beforeBuffer),
    end: addMinutes(b.end, b.eventType.afterBuffer),
  }));

  // Meetings must start at least the minimum notice from now
  const earliest = addMinutes(new Date(), eventType.minimumNotice);
  const slots = new Map();

  for (let date = firstDate; date <= lastDate; date = nextDate(date)) {
    const override = overrides.find(
      (o) => o.date.toISOString().slice(0, 10) === date
    );
    if (override && override.isBlocked) continue;

    const dayOfWeek = new Date(`${date}T00:00:00.000Z`).getUTCDay();
    const windows =
      override && override.startTime && override.endTime
        ? [override]
        : rules.filter((r) => r.dayOfWeek === dayOfWeek);

    for (const window of windows) {
      let start = fromZonedTime(`${date}T${window.startTime}:00`, hostTimezone);
      const windowEnd = fromZonedTime(`${date}T${window.endTime}:00`, hostTimezone);

      while (addMinutes(start, eventType.duration) <= windowEnd) {
        const end = addMinutes(start, eventType.duration);
        // Neither this meeting's buffers nor another booking's may overlap
        const busyStart = addMinutes(start, -eventType.beforeBuffer);
        const busyEnd = addMinutes(end, eventType.afterBuffer);
        const taken = busy.some((b) => b.start < busyEnd && b.end > busyStart);
        if (start >= from && start < to && start >= earliest && !taken) {
          slots.set(+start, { start, end });
        }
        start = end;
      }
    }
  }

  return [...slots.values()].sort((a, b) => a.start - b.start);
}

// The signed-in host's profile, for the sidebar
app.get("/api/profile", async (req, res) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: DEFAULT_USER_ID },
      select: { name: true, email: true, timezone: true },
    });
    if (!user) return res.status(404).json({ message: "User not found" });
    res.json(user);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Failed to fetch profile" });
  }
});

// Event Types CRUD
app.get("/api/event-types", async (req, res) => {
  try {
    const eventTypes = await prisma.eventType.findMany({
      where: { userId: DEFAULT_USER_ID },
      orderBy: { createdAt: "desc" },
    });
    res.json(eventTypes);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Failed to fetch event types" });
  }
});

app.post("/api/event-types", async (req, res) => {
  const { error, data } = checkEventType(req.body || {}, { creating: true });
  if (error) return res.status(400).json({ message: error });
  try {
    const created = await prisma.eventType.create({
      data: { ...data, userId: DEFAULT_USER_ID },
    });
    res.status(201).json(created);
  } catch (err) {
    if (err.code === "P2002") return res.status(409).json(SLUG_TAKEN);
    console.error(err);
    res.status(500).json({ message: "Failed to create event type" });
  }
});

app.put("/api/event-types/:id", async (req, res) => {
  const id = idParam(req);
  if (!id) return res.status(404).json(EVENT_TYPE_NOT_FOUND);
  const { error, data } = checkEventType(req.body || {}, { creating: false });
  if (error) return res.status(400).json({ message: error });
  try {
    const updated = await prisma.eventType.update({
      where: { id, userId: DEFAULT_USER_ID },
      data,
    });
    res.json(updated);
  } catch (err) {
    if (err.code === "P2002") return res.status(409).json(SLUG_TAKEN);
    if (err.code === "P2025") return res.status(404).json(EVENT_TYPE_NOT_FOUND);
    console.error(err);
    res.status(500).json({ message: "Failed to update event type" });
  }
});

app.delete("/api/event-types/:id", async (req, res) => {
  const id = idParam(req);
  if (!id) return res.status(404).json(EVENT_TYPE_NOT_FOUND);
  try {
    await prisma.eventType.delete({ where: { id, userId: DEFAULT_USER_ID } });
    res.status(204).send();
  } catch (err) {
    if (err.code === "P2025") return res.status(404).json(EVENT_TYPE_NOT_FOUND);
    console.error(err);
    res.status(500).json({ message: "Failed to delete event type" });
  }
});

// Availability: multiple schedules + overrides
app.get("/api/availability", async (req, res) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: DEFAULT_USER_ID },
    });

    let schedules = await prisma.availabilitySchedule.findMany({
      where: { userId: DEFAULT_USER_ID },
      orderBy: { id: "asc" },
    });

    const requestedId = Number(req.query.scheduleId);
    let active =
      schedules.find((s) => s.id === requestedId) ||
      schedules.find((s) => s.isDefault) ||
      schedules[0] ||
      null;

    // If no schedules exist yet, create a default one without rules.
    if (!active) {
      active = await prisma.availabilitySchedule.create({
        data: {
          userId: DEFAULT_USER_ID,
          name: "Working hours",
          isDefault: true,
        },
      });
      // Ensure the newly created schedule is included in the list we return
      schedules = [active];
    }

    const [rules, overrides] = await Promise.all([
      prisma.availabilityRule.findMany({
        where: { scheduleId: active.id },
        orderBy: [{ dayOfWeek: "asc" }, { startTime: "asc" }],
      }),
      prisma.dateOverride.findMany({
        where: { scheduleId: active.id },
        orderBy: { date: "asc" },
      }),
    ]);

    res.json({
      timezone: user?.timezone || "UTC",
      schedules: schedules.map((s) => ({
        id: s.id,
        name: s.name,
        isDefault: s.isDefault,
      })),
      activeScheduleId: active.id,
      rules,
      overrides,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Failed to fetch availability" });
  }
});

app.post("/api/availability", async (req, res) => {
  const { scheduleId, name, setDefault, rules, overrides, timezone } = req.body;
  if (timezone !== undefined && !isValidTimezone(timezone)) {
    return res.status(400).json({ message: "Invalid timezone" });
  }
  if (!Array.isArray(rules)) {
    return res.status(400).json({ message: "rules must be an array" });
  }
  if (!Array.isArray(overrides)) {
    return res.status(400).json({ message: "overrides must be an array" });
  }
  const invalid = availabilityError(rules, overrides);
  if (invalid) return res.status(400).json({ message: invalid });

  try {
    if (timezone) {
      await prisma.user.update({
        where: { id: DEFAULT_USER_ID },
        data: { timezone },
      });
    }

    let schedule = null;

    if (scheduleId) {
      schedule = await prisma.availabilitySchedule.update({
        where: { id: scheduleId },
        data: {
          name: name || undefined,
          isDefault: setDefault === true ? true : undefined,
        },
      });
    } else {
      schedule = await prisma.availabilitySchedule.create({
        data: {
          userId: DEFAULT_USER_ID,
          name: name || "New schedule",
          isDefault: true,
        },
      });
    }

    if (setDefault === true) {
      await prisma.availabilitySchedule.updateMany({
        where: {
          userId: DEFAULT_USER_ID,
          id: { not: schedule.id },
          isDefault: true,
        },
        data: { isDefault: false },
      });
    }

    await prisma.$transaction([
      prisma.availabilityRule.deleteMany({
        where: { scheduleId: schedule.id },
      }),
      prisma.dateOverride.deleteMany({
        where: { scheduleId: schedule.id },
      }),
      prisma.availabilityRule.createMany({
        data: rules.map((r) => ({
          scheduleId: schedule.id,
          dayOfWeek: r.dayOfWeek,
          startTime: r.startTime,
          endTime: r.endTime,
        })),
      }),
      prisma.dateOverride.createMany({
        data: overrides.map((o) => ({
          scheduleId: schedule.id,
          date: new Date(`${o.date}T00:00:00.000Z`),
          isBlocked: o.isBlocked,
          startTime: o.startTime || null,
          endTime: o.endTime || null,
        })),
      }),
    ]);

    const [updatedRules, updatedOverrides] = await Promise.all([
      prisma.availabilityRule.findMany({
        where: { scheduleId: schedule.id },
        orderBy: [{ dayOfWeek: "asc" }, { startTime: "asc" }],
      }),
      prisma.dateOverride.findMany({
        where: { scheduleId: schedule.id },
        orderBy: { date: "asc" },
      }),
    ]);

    res.json({
      scheduleId: schedule.id,
      rules: updatedRules,
      overrides: updatedOverrides,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Failed to update availability" });
  }
});

// Create / duplicate schedules
app.post("/api/availability/schedules", async (req, res) => {
  const { name, cloneFromId, setDefault } = req.body;

  try {
    const schedule = await prisma.availabilitySchedule.create({
      data: {
        userId: DEFAULT_USER_ID,
        name: name || "Working hours",
        isDefault: !!setDefault,
      },
    });

    if (setDefault) {
      await prisma.availabilitySchedule.updateMany({
        where: {
          userId: DEFAULT_USER_ID,
          id: { not: schedule.id },
          isDefault: true,
        },
        data: { isDefault: false },
      });
    }

    if (cloneFromId) {
      const [rules, overrides] = await Promise.all([
        prisma.availabilityRule.findMany({
          where: { scheduleId: cloneFromId },
        }),
        prisma.dateOverride.findMany({
          where: { scheduleId: cloneFromId },
        }),
      ]);

      await prisma.$transaction([
        prisma.availabilityRule.createMany({
          data: rules.map((r) => ({
            scheduleId: schedule.id,
            dayOfWeek: r.dayOfWeek,
            startTime: r.startTime,
            endTime: r.endTime,
          })),
        }),
        prisma.dateOverride.createMany({
          data: overrides.map((o) => ({
            scheduleId: schedule.id,
            date: o.date,
            isBlocked: o.isBlocked,
            startTime: o.startTime,
            endTime: o.endTime,
          })),
        }),
      ]);
    }

    const [newRules, newOverrides] = await Promise.all([
      prisma.availabilityRule.findMany({
        where: { scheduleId: schedule.id },
        orderBy: [{ dayOfWeek: "asc" }, { startTime: "asc" }],
      }),
      prisma.dateOverride.findMany({
        where: { scheduleId: schedule.id },
        orderBy: { date: "asc" },
      }),
    ]);

    res.status(201).json({
      schedule: {
        id: schedule.id,
        name: schedule.name,
        isDefault: schedule.isDefault,
      },
      rules: newRules,
      overrides: newOverrides,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Failed to create schedule" });
  }
});

// Delete schedule
app.delete("/api/availability/schedules/:id", async (req, res) => {
  const id = Number(req.params.id);
  try {
    const schedules = await prisma.availabilitySchedule.findMany({
      where: { userId: DEFAULT_USER_ID },
    });

    if (schedules.length <= 1) {
      return res
        .status(400)
        .json({ message: "At least one schedule is required" });
    }

    const toDelete = schedules.find((s) => s.id === id);
    if (!toDelete) {
      return res.status(404).json({ message: "Schedule not found" });
    }

    await prisma.availabilitySchedule.delete({ where: { id } });

    // Ensure there is still a default schedule
    const remaining = await prisma.availabilitySchedule.findMany({
      where: { userId: DEFAULT_USER_ID },
    });
    const hasDefault = remaining.some((s) => s.isDefault);
    if (!hasDefault && remaining[0]) {
      await prisma.availabilitySchedule.update({
        where: { id: remaining[0].id },
        data: { isDefault: true },
      });
    }

    res.status(204).send();
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Failed to delete schedule" });
  }
});

// Bookings dashboard
app.get("/api/bookings", async (req, res) => {
  const now = new Date();
  try {
    const upcoming = await prisma.booking.findMany({
      where: {
        status: "CONFIRMED",
        start: { gte: now },
        eventType: { userId: DEFAULT_USER_ID },
      },
      include: { eventType: true },
      orderBy: { start: "asc" },
    });
    const past = await prisma.booking.findMany({
      where: {
        start: { lt: now },
        eventType: { userId: DEFAULT_USER_ID },
      },
      include: { eventType: true },
      orderBy: { start: "desc" },
    });
    const canceled = await prisma.booking.findMany({
      where: {
        status: "CANCELLED",
        eventType: { userId: DEFAULT_USER_ID },
      },
      include: { eventType: true },
      orderBy: { start: "desc" },
    });
    res.json({ upcoming, past, canceled });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Failed to fetch bookings" });
  }
});

app.post("/api/bookings/:id/cancel", async (req, res) => {
  const id = idParam(req);
  if (!id) return res.status(404).json({ message: "Booking not found" });
  try {
    const updated = await prisma.booking.update({
      where: { id, eventType: { userId: DEFAULT_USER_ID } },
      data: { status: "CANCELLED", cancelledBy: "host" },
    });
    res.json(updated);
  } catch (err) {
    if (err.code === "P2025") return res.status(404).json({ message: "Booking not found" });
    console.error(err);
    res.status(500).json({ message: "Failed to cancel booking" });
  }
});

// Public endpoints
app.get("/api/public/event-types/:slug", async (req, res) => {
  const { slug } = req.params;
  try {
    const eventType = await findBookableEventType(slug);
    if (!eventType) return res.status(404).json(NOT_AVAILABLE);
    res.json({
      title: eventType.title,
      description: eventType.description,
      duration: eventType.duration,
      slug: eventType.slug,
      hostName: eventType.user.name,
      // Only the kind of location: the link or number is shared once booked
      locationType: eventType.locationType,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Failed to fetch event type" });
  }
});

// The host's public page: their name and the event types anyone can book
app.get("/api/public/profile", async (req, res) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: DEFAULT_USER_ID },
      include: {
        eventTypes: {
          where: { hidden: false },
          orderBy: { createdAt: "asc" },
          select: {
            title: true,
            description: true,
            duration: true,
            slug: true,
            locationType: true,
          },
        },
      },
    });
    if (!user) return res.status(404).json({ message: "Profile not found" });
    res.json({ name: user.name, eventTypes: user.eventTypes });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Failed to fetch profile" });
  }
});

// For ?reschedule=<uid>: the id of that guest's booking, if it's a confirmed
// upcoming booking of this event type. Otherwise undefined, so nothing is
// ignored.
async function bookingToIgnore(eventType, uid) {
  if (typeof uid !== "string" || !uid) return undefined;
  const booking = await prisma.booking.findUnique({ where: { uid } });
  if (
    !booking ||
    booking.eventTypeId !== eventType.id ||
    booking.status !== "CONFIRMED"
  ) {
    return undefined;
  }
  return booking.id;
}

// Generate available slots for a date in the visitor's timezone
app.get("/api/public/event-types/:slug/slots", async (req, res) => {
  const { slug } = req.params;
  const { date, timezone = "UTC" } = req.query;

  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    Number.isNaN(Date.parse(`${date}T00:00:00.000Z`))
  ) {
    return res.status(400).json({ message: "date query param required (YYYY-MM-DD)" });
  }
  if (!isValidTimezone(timezone)) {
    return res.status(400).json({ message: "Invalid timezone" });
  }

  try {
    const eventType = await findBookableEventType(slug);
    if (!eventType) return res.status(404).json(NOT_AVAILABLE);

    const from = fromZonedTime(`${date}T00:00:00`, timezone);
    const to = fromZonedTime(`${nextDate(date)}T00:00:00`, timezone);
    const ignoreBookingId = await bookingToIgnore(eventType, req.query.reschedule);
    res.json(await findSlots(prisma, eventType, from, to, { ignoreBookingId }));
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Failed to compute slots" });
  }
});

// Days in a month (in the visitor's timezone) that have at least one open slot
app.get("/api/public/event-types/:slug/available-days", async (req, res) => {
  const { slug } = req.params;
  const { month, timezone = "UTC" } = req.query;

  if (typeof month !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    return res.status(400).json({ message: "month query param required (YYYY-MM)" });
  }
  if (!isValidTimezone(timezone)) {
    return res.status(400).json({ message: "Invalid timezone" });
  }

  try {
    const eventType = await findBookableEventType(slug);
    if (!eventType) return res.status(404).json(NOT_AVAILABLE);

    const [year, monthNumber] = month.split("-").map(Number);
    const next =
      monthNumber === 12
        ? `${year + 1}-01`
        : `${year}-${String(monthNumber + 1).padStart(2, "0")}`;

    const from = fromZonedTime(`${month}-01T00:00:00`, timezone);
    const to = fromZonedTime(`${next}-01T00:00:00`, timezone);
    if (to <= new Date()) return res.json({ days: [] });

    const ignoreBookingId = await bookingToIgnore(eventType, req.query.reschedule);
    const slots = await findSlots(prisma, eventType, from, to, { ignoreBookingId });
    const days = [
      ...new Set(
        slots.map((slot) => formatInTimeZone(slot.start, timezone, "yyyy-MM-dd"))
      ),
    ];
    res.json({ days });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Failed to compute available days" });
  }
});

// Create booking
app.post("/api/public/event-types/:slug/book", async (req, res) => {
  const { slug } = req.params;
  const { name, email, start, end } = req.body;
  if (
    typeof name !== "string" ||
    !name.trim() ||
    typeof email !== "string" ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
  ) {
    return res.status(400).json({ message: "A name and a valid email are required" });
  }

  const startDate = new Date(start);
  const endDate = new Date(end);
  if (!start || !end || Number.isNaN(+startDate) || Number.isNaN(+endDate)) {
    return res.status(400).json({ message: "Invalid start or end time" });
  }

  try {
    const eventType = await findBookableEventType(slug);
    if (!eventType) return res.status(404).json(NOT_AVAILABLE);

    const booking = await prisma.$transaction(async (tx) => {
      // One booking at a time per host, so two requests can't take the same time
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(${eventType.userId}::int)`;

      const [slot] = await findSlots(tx, eventType, startDate, new Date(+startDate + 1));
      if (!slot || +slot.end !== +endDate) return null;

      return tx.booking.create({
        data: {
          eventTypeId: eventType.id,
          name: name.trim(),
          email: email.trim(),
          start: startDate,
          end: endDate,
        },
      });
    });

    if (!booking) {
      return res.status(409).json({ message: "That time is not available" });
    }
    res.status(201).json(booking);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Failed to create booking" });
  }
});

// One booking, for its confirmation page. Looked up by its random uid, so
// links can't be guessed from booking numbers.
function findBookingByUid(uid) {
  return prisma.booking.findUnique({
    where: { uid },
    include: { eventType: { include: { user: true } } },
  });
}

function bookingDetails(booking) {
  return {
    uid: booking.uid,
    name: booking.name,
    email: booking.email,
    start: booking.start,
    end: booking.end,
    status: booking.status,
    cancelledBy: booking.cancelledBy,
    cancelReason: booking.cancelReason,
    rescheduledAt: booking.rescheduledAt,
    title: booking.eventType.title,
    slug: booking.eventType.slug,
    duration: booking.eventType.duration,
    hostName: booking.eventType.user.name,
    locationType: booking.eventType.locationType,
    location: booking.eventType.location,
  };
}

app.get("/api/public/bookings/:uid", async (req, res) => {
  try {
    const booking = await findBookingByUid(req.params.uid);
    if (!booking) return res.status(404).json({ message: "Booking not found" });
    res.json(bookingDetails(booking));
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Failed to fetch booking" });
  }
});

// The guest cancels from their confirmation page. The uid in the link is
// the proof that they're the guest.
app.post("/api/public/bookings/:uid/cancel", async (req, res) => {
  const { reason } = req.body || {};
  if (reason !== undefined && reason !== null && typeof reason !== "string") {
    return res.status(400).json({ message: "Reason must be text" });
  }
  const cancelReason = (reason || "").trim();
  if (cancelReason.length > MAX_CANCEL_REASON) {
    return res
      .status(400)
      .json({ message: `Reason must be at most ${MAX_CANCEL_REASON} characters` });
  }

  try {
    const booking = await findBookingByUid(req.params.uid);
    if (!booking) return res.status(404).json({ message: "Booking not found" });
    if (booking.status === "CANCELLED") {
      return res.status(409).json({ message: "This booking is already cancelled" });
    }
    if (booking.start <= new Date()) {
      return res.status(409).json({ message: "This meeting has already started" });
    }

    // Only cancel if it's still confirmed, in case the host cancels at once
    const { count } = await prisma.booking.updateMany({
      where: { id: booking.id, status: "CONFIRMED" },
      data: {
        status: "CANCELLED",
        cancelledBy: "guest",
        cancelReason: cancelReason || null,
      },
    });
    if (count === 0) {
      return res.status(409).json({ message: "This booking is already cancelled" });
    }
    res.json(bookingDetails(await findBookingByUid(req.params.uid)));
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Failed to cancel booking" });
  }
});

// The guest moves their booking to a new time. It keeps its uid, so their
// link keeps working.
app.post("/api/public/bookings/:uid/reschedule", async (req, res) => {
  const { start, end } = req.body || {};
  const startDate = new Date(start);
  const endDate = new Date(end);
  if (!start || !end || Number.isNaN(+startDate) || Number.isNaN(+endDate)) {
    return res.status(400).json({ message: "Invalid start or end time" });
  }

  try {
    const booking = await findBookingByUid(req.params.uid);
    if (!booking) return res.status(404).json({ message: "Booking not found" });
    if (booking.status === "CANCELLED") {
      return res.status(409).json({ message: "This booking was cancelled, so it can't be moved" });
    }
    if (booking.start <= new Date()) {
      return res.status(409).json({ message: "This meeting has already started" });
    }
    if (+booking.start === +startDate) {
      return res.status(400).json({ message: "That's the time it's already booked for" });
    }
    const eventType = booking.eventType;
    if (eventType.hidden) {
      return res.status(409).json({ message: "This event isn't taking new times right now" });
    }

    const moved = await prisma.$transaction(async (tx) => {
      // Same lock as new bookings, so two requests can't take the same time
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(${eventType.userId}::int)`;

      const current = await tx.booking.findUnique({ where: { id: booking.id } });
      if (current.status !== "CONFIRMED") return null;

      const [slot] = await findSlots(tx, eventType, startDate, new Date(+startDate + 1), {
        ignoreBookingId: booking.id,
      });
      if (!slot || +slot.end !== +endDate) return null;

      return tx.booking.update({
        where: { id: booking.id },
        data: { start: startDate, end: endDate, rescheduledAt: new Date() },
      });
    });

    if (!moved) return res.status(409).json({ message: "That time is not available" });
    res.json(bookingDetails(await findBookingByUid(req.params.uid)));
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Failed to reschedule booking" });
  }
});

// Calendar file (.ics) for Apple Calendar, Outlook and others
function icsText(value) {
  return String(value)
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

function icsTime(date) {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

// Lines longer than 75 bytes are folded onto lines starting with a space
function icsFold(line) {
  const parts = [];
  let rest = line;
  while (Buffer.byteLength(rest) > 75) {
    let cut = 75;
    while (Buffer.byteLength(rest.slice(0, cut)) > 75) cut--;
    parts.push(rest.slice(0, cut));
    rest = " " + rest.slice(cut);
  }
  parts.push(rest);
  return parts.join("\r\n");
}

app.get("/api/public/bookings/:uid/calendar.ics", async (req, res) => {
  try {
    const booking = await findBookingByUid(req.params.uid);
    if (!booking) return res.status(404).json({ message: "Booking not found" });
    const details = bookingDetails(booking);

    const lines = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//Cal clone//Booking//EN",
      "METHOD:PUBLISH",
      "BEGIN:VEVENT",
      `UID:${details.uid}@cal-clone`,
      `DTSTAMP:${icsTime(new Date())}`,
      `DTSTART:${icsTime(booking.start)}`,
      `DTEND:${icsTime(booking.end)}`,
      `SUMMARY:${icsText(`${details.title} with ${details.hostName}`)}`,
      `DESCRIPTION:${icsText(`Booked by ${details.name}.`)}`,
      details.location ? `LOCATION:${icsText(details.location)}` : null,
      `STATUS:${booking.status === "CANCELLED" ? "CANCELLED" : "CONFIRMED"}`,
      "END:VEVENT",
      "END:VCALENDAR",
    ].filter(Boolean);

    res.set("Content-Type", "text/calendar; charset=utf-8");
    res.set("Content-Disposition", `attachment; filename="${details.slug}.ics"`);
    res.send(lines.map(icsFold).join("\r\n") + "\r\n");
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Failed to create calendar file" });
  }
});

app.get("/", (req, res) => {
  res.send("Booking API is running");
});

app.listen(PORT, () => {
  console.log(`API server listening on port ${PORT}`);
  if (!isPasswordSet()) {
    console.log("ADMIN_PASSWORD isn't set, so the admin pages need no login.");
  }
});

