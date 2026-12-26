import React, { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { api, type LocationType } from "../api/client";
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
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const timezone =
    Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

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
      .getAvailableDays(slug, month, timezone)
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
  }, [slug, month, timezone]);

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
    setSearchParams({ date });
    api
      .getSlots(slug, date, timezone)
      .then((data) => setSlots(data))
      .catch((e) => setError(e.message))
      .finally(() => setLoadingSlots(false));
  }, [slug, date, timezone, setSearchParams]);

  const onBook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!slug || !selectedSlot) return;
    try {
      const booking: any = await api.createBooking(slug, {
        name,
        email,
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
                  return (
                    <button
                      key={key}
                      type="button"
                      className={`slot-button ${
                        isSelected ? "selected" : ""
                      }`}
                      onClick={() => setSelectedSlot(slot)}
                    >
                      {startLocal}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
          <div className="public-column">
            <h3 className="section-title">Enter details</h3>
            <form className="form" onSubmit={onBook}>
              <label className="field">
                <span>Name</span>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
              <label className="field">
                <span>Email</span>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>
              {error && <div className="alert-error">{error}</div>}
              <button
                className="btn-primary"
                type="submit"
                disabled={!selectedSlot}
              >
                Confirm booking
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}

