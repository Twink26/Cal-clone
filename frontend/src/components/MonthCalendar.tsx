import React from "react";

type Props = {
  month: string; // YYYY-MM
  selectedDate: string; // YYYY-MM-DD
  availableDays: Set<string>;
  loading: boolean;
  onSelectDate: (date: string) => void;
  onChangeMonth: (month: string) => void;
};

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

// Today's date and month in the visitor's own timezone
export function todayDate() {
  return new Date().toLocaleDateString("en-CA");
}

export function shiftMonth(month: string, by: number) {
  const [year, monthNumber] = month.split("-").map(Number);
  const d = new Date(Date.UTC(year, monthNumber - 1 + by, 1));
  return d.toISOString().slice(0, 7);
}

function pad(n: number) {
  return String(n).padStart(2, "0");
}

export function MonthCalendar({
  month,
  selectedDate,
  availableDays,
  loading,
  onSelectDate,
  onChangeMonth,
}: Props) {
  const [year, monthNumber] = month.split("-").map(Number);
  const firstWeekday = new Date(Date.UTC(year, monthNumber - 1, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const today = todayDate();
  const isCurrentMonth = month <= today.slice(0, 7);

  const monthLabel = new Date(Date.UTC(year, monthNumber - 1, 1)).toLocaleDateString(
    "en-US",
    { month: "long", year: "numeric", timeZone: "UTC" }
  );

  const cells: (string | null)[] = [
    ...Array(firstWeekday).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => `${month}-${pad(i + 1)}`),
  ];

  return (
    <div className={`cal ${loading ? "loading" : ""}`}>
      <div className="cal-header">
        <span className="cal-month" aria-live="polite">{monthLabel}</span>
        <div className="cal-nav">
          <button
            type="button"
            className="cal-nav-btn"
            aria-label="Previous month"
            disabled={isCurrentMonth}
            onClick={() => onChangeMonth(shiftMonth(month, -1))}
          >
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M10 4L6 8l4 4" />
            </svg>
          </button>
          <button
            type="button"
            className="cal-nav-btn"
            aria-label="Next month"
            onClick={() => onChangeMonth(shiftMonth(month, 1))}
          >
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M6 4l4 4-4 4" />
            </svg>
          </button>
        </div>
      </div>

      <div className="cal-grid" role="grid" aria-label={monthLabel}>
        {WEEKDAYS.map((d) => (
          <div key={d} className="cal-weekday" aria-hidden="true">
            {d}
          </div>
        ))}
        {cells.map((date, i) => {
          if (!date) return <div key={`blank-${i}`} />;
          const available = availableDays.has(date);
          const selected = date === selectedDate;
          const label = new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", {
            weekday: "long",
            month: "long",
            day: "numeric",
            timeZone: "UTC",
          });
          return (
            <button
              key={date}
              type="button"
              className={[
                "cal-day",
                available ? "available" : "",
                selected ? "selected" : "",
                date === today ? "today" : "",
              ].join(" ")}
              disabled={!available}
              aria-pressed={selected}
              aria-label={`${label}${available ? "" : ", no times available"}`}
              onClick={() => onSelectDate(date)}
            >
              {Number(date.slice(8))}
            </button>
          );
        })}
      </div>
    </div>
  );
}
