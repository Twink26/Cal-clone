import React, { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../api/client";

type Booking = {
  uid: string;
  name: string;
  email: string;
  start: string;
  end: string;
  status: "CONFIRMED" | "CANCELLED";
  title: string;
  duration: number;
  hostName: string;
};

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

export function BookingConfirmationPage() {
  const { uid } = useParams<{ uid: string }>();
  const [booking, setBooking] = useState<Booking | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!uid) return;
    api
      .getBooking(uid)
      .then((data) => setBooking(data as Booking))
      .catch((e) => setError(e.message || "Booking not found"));
  }, [uid]);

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
        <h1 className="public-title">
          {cancelled ? "This meeting was cancelled" : "This meeting is scheduled"}
        </h1>
        <p className="confirm-sub">
          {cancelled
            ? "The host cancelled this booking."
            : `We've booked it with ${booking.hostName}.`}
        </p>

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
        </dl>

        <p className="confirm-note">
          Keep this page's link to come back to your booking.
        </p>
        <Link className="confirm-home" to="/">Done</Link>
      </div>
    </div>
  );
}
