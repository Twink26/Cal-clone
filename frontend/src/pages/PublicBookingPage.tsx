import React, { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { api, type BookingDetails, type LocationType, type Question } from "../api/client";
import { MonthCalendar, shiftMonth, todayDate } from "../components/MonthCalendar";
import { initials } from "../utils/initials";
import { locationLabel } from "../utils/location";

type EventType = {
  title: string;
  description?: string | null;
  duration: number;
  slug: string;
  hostName?: string;
  locationType?: LocationType | null;
  questions?: Question[];
};

type Slot = {
  start: string;
  end: string;
};

export function PublicBookingPage() {
  const { slug } = useParams<{ slug: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const [eventType, setEventType] = useState<EventType | null>(null);
  const dateFromLink = searchParams.get("date");
  const [date, setDate] = useState(
    dateFromLink && dateFromLink >= todayDate() ? dateFromLink : todayDate()
  );
  const [month, setMonth] = useState(date.slice(0, 7));
  const [availableDays, setAvailableDays] = useState<Set<string>>(new Set());
  const [loadingDays, setLoadingDays] = useState(false);
  // Until the guest picks a day, jump to the first day with open times
  const guestPicked = useRef(!!dateFromLink);
  const advancedMonth = useRef(false);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [selectedSlot, setSelectedSlot] = useState<Slot | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const timezone =
    Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

  // Rescheduling: /book/<slug>?reschedule=<booking uid>
  const rescheduleUid = searchParams.get("reschedule");
  const [rescheduling, setRescheduling] = useState<BookingDetails | null>(null);
  const [rescheduleError, setRescheduleError] = useState<string | null>(null);

  useEffect(() => {
    if (!rescheduleUid) return;
    api
      .getBooking(rescheduleUid)
      .then((booking) => {
        if (booking.slug !== slug) {
          setRescheduleError("This booking is for a different event.");
        } else if (booking.status !== "CONFIRMED") {
          setRescheduleError("This booking was cancelled, so it can't be moved.");
        } else if (new Date(booking.start) <= new Date()) {
          setRescheduleError("This meeting has already started, so it can't be moved.");
        } else {
          setRescheduling(booking);
          setName(booking.name);
          setEmail(booking.email);
        }
      })
      .catch(() => setRescheduleError("We couldn't find that booking."));
  }, [rescheduleUid, slug]);

  useEffect(() => {
    if (!slug) return;
    api
      .getEventTypePublic(slug)
      .then(setEventType)
      .catch((e) => setError(e.message));
  }, [slug]);

  useEffect(() => {
    if (!slug) return;
    let current = true;
    setLoadingDays(true);
    api
      .getAvailableDays(slug, month, timezone, rescheduleUid)
      .then(({ days }) => {
        if (!current) return;
        setAvailableDays(new Set(days));
        if (guestPicked.current) return;
        if (days.length > 0) {
          if (!days.includes(date)) setDate(days[0]);
        } else if (!advancedMonth.current) {
          // Nothing left this month: look at next month once
          advancedMonth.current = true;
          setMonth(shiftMonth(month, 1));
        }
      })
      .catch((e) => current && setError(e.message))
      .finally(() => current && setLoadingDays(false));
    return () => {
      current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug, month, timezone, rescheduleUid]);

  const pickDate = (value: string) => {
    guestPicked.current = true;
    setDate(value);
  };

  const changeMonth = (value: string) => {
    guestPicked.current = true;
    setMonth(value);
  };

  useEffect(() => {
    if (!slug) return;
    setLoadingSlots(true);
    setSelectedSlot(null);
    setError(null);
    // Keep ?reschedule= in the address while changing the date
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set("date", date);
        return next;
      },
      { replace: true }
    );
    api
      .getSlots(slug, date, timezone, rescheduleUid)
      .then((data) => setSlots(data))
      .catch((e) => setError(e.message))
      .finally(() => setLoadingSlots(false));
  }, [slug, date, timezone, rescheduleUid, setSearchParams]);

  const onBook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!slug || !selectedSlot) return;
    if (rescheduling) {
      try {
        await api.rescheduleBooking(rescheduling.uid, selectedSlot);
        navigate(`/booking/${rescheduling.uid}`);
      } catch (e: any) {
        setError(e.message || "Failed to move the booking");
      }
      return;
    }
    try {
      const booking = await api.createBooking(slug, {
        name,
        email,
        answers,
        start: selectedSlot.start,
        end: selectedSlot.end,
      });
      navigate(`/booking/${booking.uid}`);
    } catch (e: any) {
      setError(e.message || "Failed to create booking");
    }
  };

  if (!eventType) {
    return (
      <div className="public-shell">
        <div className="public-card">
          {error ? <div className="alert-error">{error}</div> : "Loading…"}
        </div>
      </div>
    );
  }

  return (
    <div className="public-shell">
      <div className="public-card">
        <Link className="public-back" to="/book">← All event types</Link>
        <div className="public-header">
          <div className="avatar-circle">{initials(eventType.hostName)}</div>
          <div>
            <div className="muted-small">{eventType.hostName}</div>
            <h1 className="public-title">{eventType.title}</h1>
            <div className="muted-small">
              {eventType.duration} min
              {locationLabel(eventType.locationType) && ` · ${locationLabel(eventType.locationType)}`}
              {` · ${timezone}`}
            </div>
          </div>
        </div>
        {rescheduling && (
          <div className="reschedule-banner">
            <div>
              <strong>Rescheduling your booking.</strong> It's now on{" "}
              {new Date(rescheduling.start).toLocaleString("en-US", {
                weekday: "long",
                month: "long",
                day: "numeric",
                hour: "numeric",
                minute: "2-digit",
              })}
              . Pick a new time below.
            </div>
            <Link className="confirm-link" to={`/booking/${rescheduling.uid}`}>
              Keep this time
            </Link>
          </div>
        )}
        {rescheduleError && (
          <div className="reschedule-banner error">
            <div>{rescheduleError}</div>
            <Link className="confirm-link" to={`/booking/${rescheduleUid}`}>
              Back to your booking
            </Link>
          </div>
        )}
        {!rescheduleError && (rescheduleUid ? rescheduling : true) && (
        <div className="public-layout">
          <div className="public-column">
            <h3 className="section-title">Select a date</h3>
            <MonthCalendar
              month={month}
              selectedDate={date}
              availableDays={availableDays}
              loading={loadingDays}
              onSelectDate={pickDate}
              onChangeMonth={changeMonth}
            />
            <p className="muted-small cal-tz-note">
              Times shown in your timezone ({timezone}).
            </p>
          </div>
          <div className="public-column">
            <h3 className="section-title">
              {new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", {
                weekday: "short",
                month: "short",
                day: "numeric",
                timeZone: "UTC",
              })}
            </h3>
            {loadingSlots ? (
              <div className="muted">Loading time slots…</div>
            ) : slots.length === 0 ? (
              <div className="muted">No available times for this date.</div>
            ) : (
              <div className="slots-grid">
                {slots.map((slot) => {
                  const startLocal = new Date(slot.start).toLocaleTimeString(
                    [],
                    { hour: "2-digit", minute: "2-digit" }
                  );
                  const key = slot.start;
                  const isSelected =
                    selectedSlot && selectedSlot.start === slot.start;
                  // The guest's current time, when rescheduling
                  const isCurrent =
                    !!rescheduling &&
                    new Date(rescheduling.start).getTime() === new Date(slot.start).getTime();
                  return (
                    <button
                      key={key}
                      type="button"
                      className={`slot-button ${
                        isSelected ? "selected" : ""
                      } ${isCurrent ? "current" : ""}`}
                      disabled={isCurrent}
                      title={isCurrent ? "Your current time" : undefined}
                      onClick={() => setSelectedSlot(slot)}
                    >
                      {startLocal}
                      {isCurrent && <span className="slot-current-tag">Current</span>}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
          <div className="public-column">
            <h3 className="section-title">
              {rescheduling ? "Your details" : "Enter details"}
            </h3>
            <form className="form" onSubmit={onBook}>
              <label className="field">
                <span>Name</span>
                <input
                  type="text"
                  required
                  readOnly={!!rescheduling}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
              <label className="field">
                <span>Email</span>
                <input
                  type="email"
                  required
                  readOnly={!!rescheduling}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>
              {/* Extra questions; a moved booking keeps its first answers */}
              {!rescheduling &&
                (eventType.questions ?? []).map((q) => (
                  <label key={q.id} className="field">
                    <span>
                      {q.label}
                      {!q.required && <span className="field-optional"> (optional)</span>}
                    </span>
                    {q.type === "long" ? (
                      <textarea
                        rows={3}
                        required={q.required}
                        maxLength={2000}
                        value={answers[q.id] ?? ""}
                        onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })}
                      />
                    ) : (
                      <input
                        type="text"
                        required={q.required}
                        maxLength={200}
                        value={answers[q.id] ?? ""}
                        onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })}
                      />
                    )}
                  </label>
                ))}
              {error && <div className="alert-error">{error}</div>}
              <button
                className="btn-primary"
                type="submit"
                disabled={!selectedSlot}
              >
                {rescheduling ? "Confirm new time" : "Confirm booking"}
              </button>
            </form>
          </div>
        </div>
        )}
      </div>
    </div>
  );
}

