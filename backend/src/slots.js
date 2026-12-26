// Works out which meeting times are open. Kept apart from the server so it
// can be tested with a fake database.
const { addMinutes } = require("date-fns");
const { fromZonedTime, formatInTimeZone } = require("date-fns-tz");

const DAY_MS = 24 * 60 * 60 * 1000;

// Buffers are minutes kept free before and after a meeting
const BUFFER_OPTIONS = [0, 5, 10, 15, 20, 30, 45, 60, 90, 120];
const MAX_BUFFER = Math.max(...BUFFER_OPTIONS);

function nextDate(date) {
  return new Date(Date.parse(`${date}T00:00:00.000Z`) + DAY_MS)
    .toISOString()
    .slice(0, 10);
}

// Open slots starting in [from, to). Working hours and date overrides are read
// in the host's timezone. eventType must include its user. When a booking is
// being rescheduled, pass its id as ignoreBookingId so its own time counts
// as free. Tests can pass `now` to fix the current time.
async function findSlots(db, eventType, from, to, { ignoreBookingId, now = new Date() } = {}) {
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
  const earliest = addMinutes(now, eventType.minimumNotice);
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

module.exports = { BUFFER_OPTIONS, MAX_BUFFER, findSlots, nextDate };
