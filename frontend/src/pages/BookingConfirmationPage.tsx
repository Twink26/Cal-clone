import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api, type BookingDetails } from "../api/client";
import { locationLabel } from "../utils/location";

const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

function formatDate(value: string) {
  return new Date(value).toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

function formatTime(value: string) {
  return new Date(value).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });
}

// "2026-12-28T14:00:00.000Z" -> "20261228T140000Z", as Google Calendar wants
function googleTime(value: string) {
  return new Date(value).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

function googleCalendarUrl(b: BookingDetails) {
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: `${b.title} with ${b.hostName}`,
    dates: `${googleTime(b.start)}/${googleTime(b.end)}`,
    details: `Booked by ${b.name}.`,
  });
  if (b.location) params.set("location", b.location);
  return `https://calendar.google.com/calendar/render?${params}`;
}

function Where({ booking }: { booking: BookingDetails }) {
  const { locationType, location } = booking;
  if (!locationType || !location) return null;
  return (
    <>
      <dt>Where</dt>
      <dd>
        {locationLabel(locationType)}
        <br />
        {locationType === "video" ? (
          <a className="confirm-link" href={location} target="_blank" rel="noopener noreferrer">
            {location}
          </a>
        ) : locationType === "phone" ? (
          <a className="confirm-link" href={`tel:${location.replace(/[^\d+]/g, "")}`}>
            {location}
          </a>
        ) : (
          location
        )}
      </dd>
    </>
  );
}

export function BookingConfirmationPage() {
  const { uid } = useParams<{ uid: string }>();
  const [booking, setBooking] = useState<BookingDetails | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false); // cancel form open
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  useEffect(() => {
    if (!uid) return;
    api
      .getBooking(uid)
      .then(setBooking)
      .catch((e) => setError(e.message || "Booking not found"));
  }, [uid]);

  const onCancel = async () => {
    if (!uid) return;
    setBusy(true);
    setCancelError(null);
    try {
      setBooking(await api.cancelBookingAsGuest(uid, reason));
      setCancelling(false);
    } catch (e: any) {
      setCancelError(e.message || "Could not cancel the booking");
    } finally {
      setBusy(false);
    }
  };

  if (error || !booking) {
    return (
      <div className="public-shell">
        <div className="public-card confirm-card">
          {error ? (
            <>
              <h1 className="public-title">Booking not found</h1>
              <p className="confirm-sub">
                This link doesn't match a booking. Check that you copied the
                whole link.
              </p>
            </>
          ) : (
            <div className="muted">Loading…</div>
          )}
        </div>
      </div>
    );
  }

  const cancelled = booking.status === "CANCELLED";
  const upcoming = !cancelled && new Date(booking.start) > new Date();
  const ended = !cancelled && new Date(booking.end) <= new Date();

  const heading = cancelled
    ? "This meeting was cancelled"
    : ended
      ? "This meeting has ended"
      : "This meeting is scheduled";
  const subheading = cancelled
    ? booking.cancelledBy === "guest"
      ? "You cancelled this booking."
      : "The host cancelled this booking."
    : ended
      ? `You met with ${booking.hostName}.`
      : `We've booked it with ${booking.hostName}.`;

  return (
    <div className="public-shell">
      <div className="public-card confirm-card">
        <div className={`confirm-icon ${cancelled ? "cancelled" : ""}`} aria-hidden="true">
          {cancelled ? (
            <svg width="20" height="20" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M4 4l8 8M12 4l-8 8" />
            </svg>
          ) : (
            <svg width="20" height="20" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 8.5l3.5 3.5L13 4.5" />
            </svg>
          )}
        </div>
        <h1 className="public-title">{heading}</h1>
        <p className="confirm-sub">{subheading}</p>
        {!cancelled && booking.rescheduledAt && (
          <p className="confirm-reason">
            Moved to this time on{" "}
            {new Date(booking.rescheduledAt).toLocaleDateString("en-US", {
              month: "long",
              day: "numeric",
            })}
            .
          </p>
        )}
        {cancelled && booking.cancelReason && (
          <p className="confirm-reason">Reason: “{booking.cancelReason}”</p>
        )}

        <dl className={`confirm-details ${cancelled ? "cancelled" : ""}`}>
          <dt>What</dt>
          <dd>{booking.title}</dd>
          <dt>When</dt>
          <dd>
            {formatDate(booking.start)}
            <br />
            {formatTime(booking.start)} – {formatTime(booking.end)}
            <span className="confirm-tz"> ({timezone})</span>
          </dd>
          <dt>Who</dt>
          <dd>
            {booking.hostName} <span className="confirm-tz">(host)</span>
            <br />
            {booking.name} <span className="confirm-tz">{booking.email}</span>
          </dd>
          {!cancelled && <Where booking={booking} />}
        </dl>

        {booking.answers.length > 0 && (
          <div className="confirm-answers">
            {booking.answers.map((a, i) => (
              <div key={i} className="confirm-answer">
                <div className="confirm-answer-q">{a.question}</div>
                <div className="confirm-answer-a">{a.answer}</div>
              </div>
            ))}
          </div>
        )}

        {upcoming && (
          <div className="confirm-calendar">
            <span className="confirm-calendar-label">Add to calendar</span>
            <a
              className="confirm-btn"
              href={googleCalendarUrl(booking)}
              target="_blank"
              rel="noopener noreferrer"
            >
              Google
            </a>
            <a className="confirm-btn" href={api.calendarFileUrl(booking.uid)}>
              Apple / Outlook (.ics)
            </a>
          </div>
        )}

        {upcoming &&
          (cancelling ? (
            <div className="confirm-cancel-form">
              <label className="field">
                <span>Reason for cancelling (optional)</span>
                <textarea
                  rows={3}
                  maxLength={500}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Let the host know why"
                />
              </label>
              {cancelError && <div className="alert-error">{cancelError}</div>}
              <div className="confirm-cancel-actions">
                <button
                  type="button"
                  className="confirm-btn"
                  onClick={() => setCancelling(false)}
                  disabled={busy}
                >
                  Keep booking
                </button>
                <button
                  type="button"
                  className="confirm-btn danger"
                  onClick={onCancel}
                  disabled={busy}
                >
                  {busy ? "Cancelling…" : "Cancel booking"}
                </button>
              </div>
            </div>
          ) : (
            <p className="confirm-note">
              Need to make a change?{" "}
              <Link
                className="confirm-link"
                to={`/book/${booking.slug}?reschedule=${booking.uid}`}
              >
                Reschedule
              </Link>{" "}
              or{" "}
              <button type="button" className="confirm-text-btn" onClick={() => setCancelling(true)}>
                cancel this booking
              </button>
            </p>
          ))}

        {cancelled && (
          <p className="confirm-note">
            <Link className="confirm-link" to={`/book/${booking.slug}`}>
              Book another time
            </Link>
          </p>
        )}

        {!cancelled && (
          <p className="confirm-note">Keep this page's link to come back to your booking.</p>
        )}
      </div>
    </div>
  );
}
