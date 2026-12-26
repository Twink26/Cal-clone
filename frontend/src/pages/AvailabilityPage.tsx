import { useEffect, useState } from "react";
import { api, type DateOverride } from "../api/client";

type Rule = {
  id?: number;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
};

type Schedule = {
  id: number;
  name: string;
  isDefault: boolean;
};

type Override = {
  id?: number;
  date: string; // YYYY-MM-DD 
  isBlocked: boolean;
  startTime?: string;
  endTime?: string;
};

// The server sends dates as ISO strings and empty times as null
function toOverride(o: DateOverride): Override {
  return {
    id: o.id,
    date: o.date.slice(0, 10),
    isBlocked: o.isBlocked,
    startTime: o.startTime ?? undefined,
    endTime: o.endTime ?? undefined,
  };
}

const days = [
  "Sunday", 
  "Monday",
  "Tuesday",        
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

// SVG icons
const IconBack = () => (
  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M10 4L6 8l4 4" />
  </svg>
);

const IconPencil = () => (
  <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
    <path d="M11 2l3 3-8 8H3v-3L11 2z" />
  </svg>
);

const IconTrash = () => (
  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
    <path d="M3 4h10M6 4V2.5a.5.5 0 01.5-.5h3a.5.5 0 01.5.5V4M6 7v5M10 7v5" />
    <rect x="2" y="4" width="12" height="10" rx="1.5" stroke="currentColor" />
  </svg>
);

const IconPlus = () => (
  <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M8 3v10M3 8h10" />
  </svg>
);

const IconCopy = () => (
  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
    <rect x="5" y="4" width="8" height="10" rx="1.5" />
    <path d="M3 2h7a1 1 0 011 1v1" />
  </svg>
);

const IconInfo = () => (
  <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
    <circle cx="8" cy="8" r="6" />
    <path d="M8 7v4M8 5.5v.5" />
  </svg>
);

const IconRemove = () => (
  <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
    <path d="M4 4l8 8M12 4l-8 8" />
  </svg>
);

// "09:30" plus 60 -> "10:30"; null if it would pass midnight
function addToTime(time: string, minutes: number): string | null {
  const [h, m] = time.split(":").map(Number);
  const total = h * 60 + m + minutes;
  if (total > 23 * 60 + 59) return null;
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

// The first problem with a day's ranges, or null if they're fine
function rangeProblem(ranges: { startTime: string; endTime: string }[]): string | null {
  if (ranges.some((r) => !r.startTime || !r.endTime)) return "fill in every time";
  if (ranges.some((r) => r.startTime >= r.endTime)) return "each range must end after it starts";
  const sorted = [...ranges].sort((a, b) => (a.startTime < b.startTime ? -1 : 1));
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i].startTime < sorted[i - 1].endTime) return "time ranges overlap";
  }
  return null;
}

function fmt12(val: string): string {
  if (!val) return "";
  const [h, m] = val.split(":").map(Number);
  const ampm = h < 12 ? "AM" : "PM";
  const h12 = h % 12 || 12;
  return `${h12}:${String(m).padStart(2, "0")} ${ampm}`;
}

export function AvailabilityPage() {
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [activeScheduleId, setActiveScheduleId] = useState<number | null>(null);
  const [rules, setRules] = useState<Rule[]>([]);
  const [overrides, setOverrides] = useState<Override[]>([]);
  const [timezone, setTimezone] = useState<string>("Europe/London");
  const [saving, setSaving] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Editing schedule name inline
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState("");

  useEffect(() => {
    api
      .getAvailability()
      .then((data) => {
        setTimezone(data.timezone || "Europe/London");
        setSchedules(data.schedules);
        setActiveScheduleId(data.activeScheduleId);
        setRules(data.rules);
        setOverrides(data.overrides.map(toOverride));
      })
      .catch((e) => setError(e.message));
  }, []);

  const activeSchedule = schedules.find((s) => s.id === activeScheduleId);

  // Subtitle: show active day range + times
  // A day's ranges in the order they were added, with their place in `rules`
  const rangesFor = (dayIndex: number) =>
    rules
      .map((rule, index) => ({ rule, index }))
      .filter(({ rule }) => rule.dayOfWeek === dayIndex);

  // Subtitle: the working days, and their hours if every day is the same
  const dayAbbr = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const workingDays = days.map((_, i) => i).filter((i) => rangesFor(i).length > 0);
  const hoursText = (i: number) =>
    rangesFor(i)
      .map(({ rule }) => rule)
      .sort((a, b) => (a.startTime < b.startTime ? -1 : 1))
      .map((r) => `${fmt12(r.startTime)} - ${fmt12(r.endTime)}`)
      .join(", ");
  const sameHours =
    workingDays.length > 0 && workingDays.every((i) => hoursText(i) === hoursText(workingDays[0]));
  const subtitle = workingDays.length
    ? `${workingDays.map((i) => dayAbbr[i]).join(", ")}, ${
        sameHours ? hoursText(workingDays[0]) : "hours vary by day"
      }`
    : "No days configured";

  const toggleDay = (dayIndex: number) => {
    if (rangesFor(dayIndex).length === 0) {
      setRules([...rules, { dayOfWeek: dayIndex, startTime: "09:00", endTime: "17:00" }]);
    } else {
      setRules(rules.filter((r) => r.dayOfWeek !== dayIndex));
    }
  };

  const updateRule = (index: number, field: "startTime" | "endTime", value: string) => {
    setRules(rules.map((r, i) => (i === index ? { ...r, [field]: value } : r)));
  };

  // Next range starts an hour after the latest one ends, for an hour
  const nextRange = (dayIndex: number) => {
    const latestEnd = rangesFor(dayIndex)
      .map(({ rule }) => rule.endTime)
      .sort()
      .pop();
    if (!latestEnd) return null;
    const start = addToTime(latestEnd, 60);
    const end = start && addToTime(start, 60);
    return start && end ? { startTime: start, endTime: end } : null;
  };

  const addRange = (dayIndex: number) => {
    const range = nextRange(dayIndex);
    if (range) setRules([...rules, { dayOfWeek: dayIndex, ...range }]);
  };

  const removeRange = (index: number) => {
    setRules(rules.filter((_, i) => i !== index));
  };

  // Give every other working day the same ranges as this one
  const copyTimesToAll = (dayIndex: number) => {
    const source = rangesFor(dayIndex).map(({ rule }) => rule);
    if (source.length === 0) return;
    const others = workingDays.filter((d) => d !== dayIndex);
    setRules([
      ...rules.filter((r) => !others.includes(r.dayOfWeek)),
      ...others.flatMap((d) =>
        source.map((r) => ({ dayOfWeek: d, startTime: r.startTime, endTime: r.endTime }))
      ),
    ]);
  };

  const dayProblem = (dayIndex: number) =>
    rangeProblem(rangesFor(dayIndex).map(({ rule }) => rule));

  const onSave = async () => {
    if (!activeScheduleId) return;
    const badDay = days.findIndex((_, i) => dayProblem(i));
    if (badDay !== -1) {
      setError(`${days[badDay]}: ${dayProblem(badDay)}`);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await api.saveAvailability({
        scheduleId: activeScheduleId,
        timezone,
        name: activeSchedule?.name || "Schedule",
        setDefault: activeSchedule?.isDefault ?? true,
        rules: rules.map(({ id, ...rest }) => rest),
        // An unblocked date uses the hours shown, 9:00-17:00 unless changed
        overrides: overrides.map(({ id, ...rest }) =>
          rest.isBlocked
            ? rest
            : {
                ...rest,
                startTime: rest.startTime || "09:00",
                endTime: rest.endTime || "17:00",
              }
        ),
      });
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  const selectSchedule = async (id: number) => {
    setSwitching(true);
    setError(null);
    try {
      const data = await api.getAvailability(id);
      setActiveScheduleId(data.activeScheduleId);
      setRules(data.rules);
      setOverrides(data.overrides.map(toOverride));
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSwitching(false);
    }
  };

  const createNewSchedule = async () => {
    const created = await api.createSchedule({
      name: `Schedule ${schedules.length + 1}`,
      setDefault: schedules.length === 0,
    });
    setSchedules([...schedules, created.schedule]);
    setActiveScheduleId(created.schedule.id);
    setRules(created.rules);
    setOverrides(created.overrides.map(toOverride));
  };

  const deleteSchedule = async () => {
    if (!activeScheduleId) return;
    if (!confirm("Delete this schedule? At least one schedule must remain.")) return;
    await api.deleteSchedule(activeScheduleId);
    const fresh = await api.getAvailability();
    setTimezone(fresh.timezone || "UTC");
    setSchedules(fresh.schedules);
    setActiveScheduleId(fresh.activeScheduleId);
    setRules(fresh.rules);
    setOverrides(fresh.overrides.map(toOverride));
  };

  const toggleDefault = async () => {
    if (!activeScheduleId) return;
    const updated = schedules.map((s) =>
      s.id === activeScheduleId ? { ...s, isDefault: !s.isDefault } : s
    );
    setSchedules(updated);
  };

  return (
    <div>
      {/* ── TOP BAR ── */}
      <div className="availability-topbar">
        <button className="availability-back" title="Back">
          <IconBack />
        </button>

        <div className="availability-name-block">
          {editingName ? (
            <input
              autoFocus
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
              onBlur={() => {
                if (draftName.trim() && activeScheduleId) {
                  setSchedules(
                    schedules.map((s) =>
                      s.id === activeScheduleId ? { ...s, name: draftName.trim() } : s
                    )
                  );
                }
                setEditingName(false);
              }}
              onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
              style={{ fontSize: 15, fontWeight: 600, background: "transparent", border: "none", borderBottom: "1px solid #4f46e5", color: "#f1f5f9", outline: "none", width: 200 }}
            />
          ) : (
            <div className="availability-name-row">
              <span>{activeSchedule?.name || "Schedule"}</span>
              <button
                title="Edit name"
                onClick={() => {
                  setDraftName(activeSchedule?.name || "");
                  setEditingName(true);
                }}
              >
                <IconPencil />
              </button>
            </div>
          )}
          <div className="availability-name-sub">{subtitle}</div>
        </div>

        <div className="availability-header-actions">
          {/* Set as default toggle */}
          <label className="default-toggle-row">
            <span>Set as default</span>
            <label className="switch">
              <input
                type="checkbox"
                checked={activeSchedule?.isDefault ?? false}
                onChange={toggleDefault}
              />
              <span className="switch-slider" />
            </label>
          </label>

          <div className="avail-divider" />

          {/* Delete */}
          <button className="btn-icon-topbar" title="Delete schedule" onClick={deleteSchedule}>
            <IconTrash />
          </button>

          <div className="avail-divider" />

          {/* Save */}
          <button className="btn-save-topbar" onClick={onSave} disabled={saving || switching}>
            {saving ? "Saving…" : "Save"}
          </button>
        </div>
      </div>

      {/* ── BODY ── */}
      <div className="availability-layout">

        {/* LEFT: weekly hours + overrides */}
        <div>
          {/* Schedule selector row (if multiple schedules) */}
          {schedules.length > 1 && (
            <div className="schedule-row" style={{ marginBottom: 16 }}>
              <div className="schedule-left">
                <label className="field">
                  <span>Schedule</span>
                  <select
                    value={activeScheduleId ?? ""}
                    onChange={(e) => selectSchedule(Number(e.target.value))}
                    disabled={switching || saving}
                  >
                    {schedules.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}{s.isDefault ? " (default)" : ""}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="schedule-actions">
                <button type="button" className="btn-ghost" onClick={createNewSchedule}>
                  + New
                </button>
              </div>
            </div>
          )}

          {/* Error */}
          {error && <div className="alert-error">{error}</div>}

          {/* Weekly hours card */}
          <div className="weekly-card">
            <div className="weekly-card-inner">
              {days.map((day, index) => {
                const ranges = rangesFor(index);
                const enabled = ranges.length > 0;
                const problem = enabled ? dayProblem(index) : null;
                const canAdd = enabled && nextRange(index) !== null;
                return (
                  <div key={day} className="day-availability-row">
                    {/* Toggle + day name */}
                    <label className="day-switch-label">
                      <label className="switch">
                        <input
                          type="checkbox"
                          checked={enabled}
                          onChange={() => toggleDay(index)}
                        />
                        <span className="switch-slider" />
                      </label>
                      <span className={`day-name-text${enabled ? "" : " off"}`}>{day}</span>
                    </label>

                    {/* Time ranges or unavailable */}
                    {enabled ? (
                      <div className="day-ranges">
                        {ranges.map(({ rule, index: ruleIndex }, position) => (
                          <div key={ruleIndex} className="day-range">
                            <div className={`day-time-inputs${problem ? " invalid" : ""}`}>
                              <input
                                type="time"
                                className="time-box"
                                aria-label={`${day} start time ${position + 1}`}
                                value={rule.startTime}
                                onChange={(e) => updateRule(ruleIndex, "startTime", e.target.value)}
                              />
                              <span className="time-sep">-</span>
                              <input
                                type="time"
                                className="time-box"
                                aria-label={`${day} end time ${position + 1}`}
                                value={rule.endTime}
                                onChange={(e) => updateRule(ruleIndex, "endTime", e.target.value)}
                              />
                            </div>

                            <div className="day-row-actions">
                              {position === 0 ? (
                                <>
                                  <button
                                    type="button"
                                    className="day-row-btn"
                                    title={canAdd ? "Add another time range" : "No room for another range today"}
                                    aria-label={`Add another time range on ${day}`}
                                    disabled={!canAdd}
                                    onClick={() => addRange(index)}
                                  >
                                    <IconPlus />
                                  </button>
                                  <button
                                    type="button"
                                    className="day-row-btn"
                                    title="Copy these times to all working days"
                                    aria-label={`Copy ${day}'s times to all working days`}
                                    onClick={() => copyTimesToAll(index)}
                                  >
                                    <IconCopy />
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  className="day-row-btn"
                                  title="Remove this time range"
                                  aria-label={`Remove time range ${position + 1} on ${day}`}
                                  onClick={() => removeRange(ruleIndex)}
                                >
                                  <IconRemove />
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                        {problem && <div className="day-range-error">{problem}</div>}
                      </div>
                    ) : (
                      <span className="day-unavailable-text">Unavailable</span>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Date overrides */}
            <div className="date-overrides-section">
              <div className="date-overrides-title">
                Date overrides
                <span style={{ color: "#475569", cursor: "help" }} title="Add specific dates where availability differs from your weekly schedule">
                  <IconInfo />
                </span>
              </div>
              <div className="date-overrides-sub">
                Add dates when your availability changes from your daily hours.
              </div>

              <div className="overrides-grid">
                {overrides.map((o, idx) => (
                  <div key={idx} className="override-item">
                    <div style={{ display: "flex", alignItems: "center", gap: 10, flex: 1, flexWrap: "wrap" }}>
                      <input
                        type="date"
                        value={o.date}
                        onChange={(e) => {
                          const next = [...overrides];
                          next[idx] = { ...o, date: e.target.value };
                          setOverrides(next);
                        }}
                        style={{ background: "transparent", border: "none", color: "#e2e8f0", fontSize: 13, padding: 0 }}
                      />
                      <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13 }}>
                        <input
                          type="checkbox"
                          checked={o.isBlocked}
                          onChange={(e) => {
                            const next = [...overrides];
                            next[idx] = {
                              ...o,
                              isBlocked: e.target.checked,
                              startTime: o.startTime || "09:00",
                              endTime: o.endTime || "17:00",
                            };
                            setOverrides(next);
                          }}
                        />
                        Block all day
                      </label>
                      {!o.isBlocked && (
                        <div className="availability-times">
                          <input
                            type="time"
                            value={o.startTime || "09:00"}
                            onChange={(e) => {
                              const next = [...overrides];
                              next[idx] = { ...o, startTime: e.target.value };
                              setOverrides(next);
                            }}
                          />
                          <span>to</span>
                          <input
                            type="time"
                            value={o.endTime || "17:00"}
                            onChange={(e) => {
                              const next = [...overrides];
                              next[idx] = { ...o, endTime: e.target.value };
                              setOverrides(next);
                            }}
                          />
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      className="link-button danger"
                      onClick={() => setOverrides(overrides.filter((_, i) => i !== idx))}
                    >
                      Remove
                    </button>
                  </div>
                ))}

                <button
                  type="button"
                  className="btn-add-override"
                  onClick={() =>
                    setOverrides([
                      ...overrides,
                      { date: new Date().toISOString().slice(0, 10), isBlocked: true },
                    ])
                  }
                >
                  <IconPlus />
                  Add an override
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* RIGHT SIDEBAR */}
        <div className="avail-sidebar">
          {/* Timezone */}
          <div className="avail-sidebar-card">
            <div className="avail-sidebar-card-title">Timezone</div>
            <select
              className="tz-select"
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
            >
              <option value="Europe/London">Europe/London</option>
              <option value="America/New_York">America/New_York</option>
              <option value="America/Los_Angeles">America/Los_Angeles</option>
              <option value="America/Chicago">America/Chicago</option>
              <option value="Asia/Kolkata">Asia/Kolkata</option>
              <option value="Asia/Tokyo">Asia/Tokyo</option>
              <option value="Asia/Dubai">Asia/Dubai</option>
              <option value="Australia/Sydney">Australia/Sydney</option>
              <option value="Pacific/Auckland">Pacific/Auckland</option>
              <option value="UTC">UTC</option>
            </select>
          </div>

          {/* Troubleshooter */}
          <div className="avail-sidebar-card">
            <div className="troubleshoot-title">Something doesn't look right?</div>
            <div className="troubleshoot-sub">
              Use the troubleshooter to diagnose and resolve issues with your availability settings.
            </div>
            <button type="button" className="btn-troubleshoot">
              Launch troubleshooter
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}