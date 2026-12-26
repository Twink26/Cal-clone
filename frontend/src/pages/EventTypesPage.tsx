import React, { useEffect, useRef, useState } from "react";
import { api, type LocationType, type Question } from "../api/client";
import { LOCATION_OPTIONS, locationLabel } from "../utils/location";

type EventType = {
  id: number;
  title: string;
  description?: string | null;
  duration: number;
  slug: string;
  beforeBuffer?: number;
  afterBuffer?: number;
  minimumNotice?: number;
  hidden?: boolean;
  locationType?: LocationType | null;
  location?: string | null;
  questions?: Question[];
  enabled?: boolean;
};

const MAX_QUESTIONS = 10;

// Edits an event type's extra booking questions
function QuestionsEditor({
  questions,
  onChange,
}: {
  questions: Question[];
  onChange: (questions: Question[]) => void;
}) {
  const update = (index: number, changes: Partial<Question>) =>
    onChange(questions.map((q, i) => (i === index ? { ...q, ...changes } : q)));

  const add = () =>
    onChange([
      ...questions,
      {
        id: `q-${Date.now().toString(36)}`,
        label: "",
        type: "short",
        required: false,
      },
    ]);

  return (
    <div className="field">
      <label>Booking questions</label>
      <div className="buffer-hint questions-hint">
        Name and email are always asked. Add anything else you'd like to know.
      </div>
      {questions.map((q, i) => (
        <div key={q.id} className="question-row">
          <input
            type="text"
            aria-label={`Question ${i + 1}`}
            placeholder="What would you like to discuss?"
            maxLength={200}
            value={q.label}
            onChange={(e) => update(i, { label: e.target.value })}
          />
          <div className="question-options">
            <select
              aria-label={`Answer type for question ${i + 1}`}
              value={q.type}
              onChange={(e) => update(i, { type: e.target.value as Question["type"] })}
            >
              <option value="short">Short answer</option>
              <option value="long">Long answer</option>
            </select>
            <label className="question-required">
              <input
                type="checkbox"
                checked={q.required}
                onChange={(e) => update(i, { required: e.target.checked })}
              />
              Required
            </label>
            <button
              type="button"
              className="question-remove"
              aria-label={`Remove question ${i + 1}`}
              title="Remove question"
              onClick={() => onChange(questions.filter((_, j) => j !== i))}
            >
              <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                <path d="M4 4l8 8M12 4l-8 8" />
              </svg>
            </button>
          </div>
        </div>
      ))}
      {questions.length < MAX_QUESTIONS && (
        <button type="button" className="question-add" onClick={add}>
          + Add a question
        </button>
      )}
    </div>
  );
}

// Turn any text into a URL slug: "Quick Chat!" -> "quick-chat"
function toSlug(text: string) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+/, "")
    .slice(0, 80);
}

const NOTICE_OPTIONS = [0, 15, 30, 60, 120, 240, 480, 720, 1440, 2880, 10080];

function noticeLabel(minutes: number) {
  if (minutes === 0) return "No minimum";
  if (minutes < 60) return `${minutes} minutes`;
  if (minutes < 1440) {
    const hours = minutes / 60;
    return `${hours} ${hours === 1 ? "hour" : "hours"}`;
  }
  if (minutes === 10080) return "1 week";
  const days = minutes / 1440;
  return `${days} ${days === 1 ? "day" : "days"}`;
}

const BUFFER_OPTIONS = [0, 5, 10, 15, 20, 30, 45, 60, 90, 120];

function bufferLabel(minutes: number) {
  if (minutes === 0) return "No buffer time";
  if (minutes < 60) return `${minutes} minutes`;
  const hours = minutes / 60;
  return `${hours} ${hours === 1 ? "hour" : "hours"}`;
}

// ── Icons ──────────────────────────────────────────────────────────
const IconExternal = () => (
  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
    <path d="M7 3H3a1 1 0 00-1 1v9a1 1 0 001 1h9a1 1 0 001-1V9" />
    <path d="M10 1h5v5M15 1L8 8" />
  </svg>
);

const IconLink = () => (
  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
    <path d="M6.5 9.5a3.5 3.5 0 005 0l2-2a3.5 3.5 0 00-5-5L7 4" />
    <path d="M9.5 6.5a3.5 3.5 0 00-5 0l-2 2a3.5 3.5 0 005 5L9 12" />
  </svg>
);

const IconDots = () => (
  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
    <circle cx="3" cy="8" r="1" fill="currentColor" stroke="none" />
    <circle cx="8" cy="8" r="1" fill="currentColor" stroke="none" />
    <circle cx="13" cy="8" r="1" fill="currentColor" stroke="none" />
  </svg>
);

const IconClock = () => (
  <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
    <circle cx="8" cy="8" r="6.5" />
    <path d="M8 4.5V8.5l2.5 1.5" />
  </svg>
);

const IconBold = () => (
  <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 8h5a2.5 2.5 0 000-5H4v5zM4 8h5.5a2.5 2.5 0 010 5H4V8z" />
  </svg>
);

const IconItalic = () => (
  <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
    <path d="M7 2h5M4 14h5M9 2L7 14" />
  </svg>
);

const IconPencilMenu = () => (
  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <path d="M11 2l3 3-8 8H3v-3L11 2z" />
  </svg>
);

const IconDuplicate = () => (
  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <rect x="5" y="5" width="9" height="9" rx="1.5" />
    <path d="M3 11V3a1 1 0 011-1h8" />
  </svg>
);

const IconEmbed = () => (
  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <path d="M5 5l-3 3 3 3M11 5l3 3-3 3" />
  </svg>
);

const IconTrashMenu = () => (
  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 4h10M6 4V2.5a.5.5 0 01.5-.5h3a.5.5 0 01.5.5V4M6 7v5M10 7v5" />
    <rect x="2" y="4" width="12" height="10" rx="1.5" />
  </svg>
);

function EmbedModal({ slug, title, onClose }: { slug: string; title: string; onClose: () => void }) {
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const bookUrl = `${origin}/book/${slug}`;
  const snippet = `<iframe src="${bookUrl}" width="100%" height="600" frameborder="0" title="${title.replace(/"/g, "&quot;")}"></iframe>`;
  const [copied, setCopied] = useState(false);

  const onBackdrop = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget) onClose();
  };

  return (
    <div className="modal-overlay" onClick={onBackdrop}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-body">
          <div className="modal-title">Embed</div>
          <div className="modal-subtitle">
            Paste this iframe on your site to let visitors book without leaving the page.
          </div>
          <textarea className="embed-modal-code" readOnly value={snippet} rows={4} />
          <button
            type="button"
            className="btn-primary"
            onClick={() => {
              void navigator.clipboard.writeText(snippet).then(() => {
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              });
            }}
          >
            {copied ? "Copied" : "Copy code"}
          </button>
        </div>
        <div className="modal-footer">
          <button type="button" className="btn-ghost" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Modal ──────────────────────────────────────────────────────────
function NewEventModal({
  onClose,
  onCreated,
  editingEvent,
}: {
  onClose: () => void;
  onCreated: () => void;
  editingEvent?: EventType | null;
}) {
  const [form, setForm] = useState({
    title: editingEvent?.title ?? "",
    description: editingEvent?.description ?? "",
    duration: editingEvent?.duration ?? 15,
    slug: editingEvent?.slug ?? "",
    beforeBuffer: editingEvent?.beforeBuffer ?? 0,
    afterBuffer: editingEvent?.afterBuffer ?? 0,
    minimumNotice: editingEvent?.minimumNotice ?? 120,
    locationType: (editingEvent?.locationType ?? "") as LocationType | "",
    location: editingEvent?.location ?? "",
    questions: editingEvent?.questions ?? [],
  });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // While creating, the URL follows the title until it's edited by hand
  const [slugEdited, setSlugEdited] = useState(!!editingEvent);

  const durationValid =
    Number.isInteger(form.duration) && form.duration >= 5 && form.duration <= 720;
  const locationOption = LOCATION_OPTIONS.find((o) => o.value === form.locationType);
  const canSave =
    !saving &&
    form.title.trim() !== "" &&
    form.slug !== "" &&
    durationValid &&
    (!form.locationType || form.location.trim() !== "") &&
    form.questions.every((q) => q.label.trim() !== "");

  const onSubmit = async () => {
    setError(null);
    setSaving(true);
    // "No location" is sent as null
    const body = {
      ...form,
      locationType: form.locationType || null,
      location: form.locationType ? form.location : null,
    };
    try {
      if (editingEvent) {
        await api.updateEventType(editingEvent.id, body);
      } else {
        await api.createEventType(body);
      }
      onCreated();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  // Close on backdrop click
  const onBackdrop = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget) onClose();
  };

  return (
    <div className="modal-overlay" onClick={onBackdrop}>
      <div className="modal">
        <div className="modal-body">
          <div className="modal-title">
            {editingEvent ? "Edit event type" : "Add a new event type"}
          </div>
          <div className="modal-subtitle">
            Set up event types to offer different types of meetings.
          </div>

          {error && <div className="alert-error">{error}</div>}

          {/* Title */}
          <div className="field">
            <label>Title</label>
            <input
              type="text"
              placeholder="Quick chat"
              value={form.title}
              onChange={(e) =>
                setForm({
                  ...form,
                  title: e.target.value,
                  slug: slugEdited ? form.slug : toSlug(e.target.value).replace(/-+$/, ""),
                })
              }
            />
          </div>

          {/* URL */}
          <div className="field">
            <label htmlFor="event-slug">URL</label>
            <div className="slug-input-wrap">
              <span className="slug-prefix">{window.location.host}/book/</span>
              <input
                id="event-slug"
                type="text"
                placeholder="quick-chat"
                value={form.slug}
                onChange={(e) => {
                  // Links only use lowercase letters, numbers and dashes
                  setSlugEdited(true);
                  setForm({ ...form, slug: toSlug(e.target.value) });
                }}
                onBlur={() => setForm({ ...form, slug: form.slug.replace(/-+$/, "") })}
              />
            </div>
          </div>

          {/* Description with toolbar */}
          <div className="field">
            <label>Description</label>
            <div className="description-editor">
              <div className="description-toolbar">
                <button
                  type="button"
                  className="toolbar-btn"
                  title="Bold"
                >
                  <IconBold />
                </button>
                <button
                  type="button"
                  className="toolbar-btn italic"
                  title="Italic"
                >
                  <IconItalic />
                </button>
              </div>
              <textarea
                rows={3}
                placeholder="A quick video meeting."
                value={form.description ?? ""}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
              />
            </div>
          </div>

          {/* Duration */}
          <div className="field">
            <label>Duration</label>
            <div className="duration-input-wrap">
              <input
                type="number"
                min={5}
                max={720}
                step={5}
                value={form.duration}
                onChange={(e) => setForm({ ...form, duration: Number(e.target.value) })}
                aria-invalid={!durationValid}
              />
              <span className="duration-suffix">minutes</span>
            </div>
          </div>

          {/* Buffer time */}
          <div className="buffer-fields">
            <div className="field">
              <label htmlFor="before-buffer">Before event</label>
              <select
                id="before-buffer"
                value={form.beforeBuffer}
                onChange={(e) =>
                  setForm({ ...form, beforeBuffer: Number(e.target.value) })
                }
              >
                {BUFFER_OPTIONS.map((m) => (
                  <option key={m} value={m}>{bufferLabel(m)}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="after-buffer">After event</label>
              <select
                id="after-buffer"
                value={form.afterBuffer}
                onChange={(e) =>
                  setForm({ ...form, afterBuffer: Number(e.target.value) })
                }
              >
                {BUFFER_OPTIONS.map((m) => (
                  <option key={m} value={m}>{bufferLabel(m)}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="buffer-hint">
            Time kept free around each meeting, so no one can book right
            before or after it.
          </div>

          {/* Location */}
          <div className="field">
            <label htmlFor="location-type">Location</label>
            <select
              id="location-type"
              value={form.locationType}
              onChange={(e) =>
                setForm({ ...form, locationType: e.target.value as LocationType | "" })
              }
            >
              <option value="">No location</option>
              {LOCATION_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </div>
          {locationOption && (
            <div className="field">
              <label htmlFor="location-detail">
                {form.locationType === "video"
                  ? "Video link"
                  : form.locationType === "phone"
                    ? "Phone number"
                    : "Address"}
              </label>
              <input
                id="location-detail"
                type="text"
                placeholder={locationOption.placeholder}
                value={form.location}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
              />
            </div>
          )}
          {locationOption && (
            <div className="buffer-hint">
              Guests see this after they book, on their confirmation page.
            </div>
          )}

          <QuestionsEditor
            questions={form.questions}
            onChange={(questions) => setForm({ ...form, questions })}
          />

          {/* Minimum notice */}
          <div className="field">
            <label htmlFor="minimum-notice">Minimum notice</label>
            <select
              id="minimum-notice"
              value={form.minimumNotice}
              onChange={(e) =>
                setForm({ ...form, minimumNotice: Number(e.target.value) })
              }
            >
              {NOTICE_OPTIONS.map((m) => (
                <option key={m} value={m}>{noticeLabel(m)}</option>
              ))}
            </select>
          </div>
          <div className="buffer-hint">
            How far ahead people must book. With 2 hours, no one can book a
            meeting that starts in the next 2 hours.
          </div>
        </div>

        {/* Footer */}
        <div className="modal-footer">
          <button type="button" className="btn-ghost" onClick={onClose}>
            Close
          </button>
          <button
            type="button"
            className="btn-primary"
            onClick={onSubmit}
            disabled={!canSave}
            title={
              durationValid ? undefined : "Duration must be 5 to 720 minutes"
            }
          >
            {saving ? "Saving…" : "Continue"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Main Page ──────────────────────────────────────────────────────
export function EventTypesPage() {
  const [eventTypes, setEventTypes] = useState<EventType[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editingEvent, setEditingEvent] = useState<EventType | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [openMenuId, setOpenMenuId] = useState<number | null>(null);
  const [embedFor, setEmbedFor] = useState<EventType | null>(null);
  const menuAnchorRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (openMenuId === null) return;
    const close = (e: MouseEvent) => {
      const el = e.target as Node;
      if (menuAnchorRef.current?.contains(el)) return;
      setOpenMenuId(null);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [openMenuId]);

  async function load() {
    setLoading(true);
    try {
      const data = await api.getEventTypes();
      setEventTypes(data.map((et: EventType) => ({ ...et, enabled: !et.hidden })));
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  const onDelete = async (id: number) => {
    if (!confirm("Delete this event type?")) return;

    setError(null);
    const previous = eventTypes;
    setEventTypes((prev) => prev.filter((et) => et.id !== id));

    try {
      await api.deleteEventType(id);
    } catch (e: any) {
      setEventTypes(previous);
      setError(e.message || "Failed to delete event type");
      return;
    }

    // Re-sync in background (keeps UI fast even if DB is slow)
    void load();
  };

  const duplicateEvent = async (et: EventType) => {
    const unique = `${et.slug}-copy-${Date.now().toString(36)}`;
    try {
      await api.createEventType({
        title: `${et.title} (copy)`,
        description: et.description ?? "",
        duration: et.duration,
        beforeBuffer: et.beforeBuffer ?? 0,
        afterBuffer: et.afterBuffer ?? 0,
        minimumNotice: et.minimumNotice ?? 120,
        locationType: et.locationType ?? null,
        location: et.location ?? null,
        questions: et.questions ?? [],
        slug: unique.slice(0, 80),
      });
      await load();
    } catch (e: any) {
      setError(e.message || "Could not duplicate");
    }
  };

  const toggleEnabled = async (id: number) => {
    const target = eventTypes.find((et) => et.id === id);
    if (!target) return;
    const enabled = !target.enabled;
    const setEnabled = (value: boolean) =>
      setEventTypes((prev) =>
        prev.map((et) =>
          et.id === id ? { ...et, enabled: value, hidden: !value } : et
        )
      );

    setError(null);
    setEnabled(enabled); // show the change straight away
    try {
      await api.updateEventType(id, { hidden: !enabled });
    } catch (e: any) {
      setEnabled(!enabled); // put it back if saving failed
      setError(e.message || "Could not update event type");
    }
  };

  const filtered = eventTypes.filter((et) =>
    et.title.toLowerCase().includes(search.toLowerCase().trim())
  );

  return (
    <>
      {/* Modal */}
      {showModal && (
        <NewEventModal
          editingEvent={editingEvent}
          onClose={() => { setShowModal(false); setEditingEvent(null); }}
          onCreated={() => { setShowModal(false); setEditingEvent(null); load(); }}
        />
      )}
      {embedFor && (
        <EmbedModal
          slug={embedFor.slug}
          title={embedFor.title}
          onClose={() => setEmbedFor(null)}
        />
      )}

      <div className="et-page">

        {/* Inner topbar: title + search + new */}
        <div className="et-topbar">
          <div>
            <div className="et-topbar-title">Event types</div>
            <div className="et-topbar-sub">
              Configure different events for people to book on your calendar.
            </div>
          </div>
          <div className="et-topbar-actions">
            <div className="et-search">
              <svg
                width="14"
                height="14"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
              >
                <circle cx="6.5" cy="6.5" r="4.5" />
                <path d="M11 11l3 3" />
              </svg>
              <input
                placeholder="Search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <button
              type="button"
              className="et-new-btn"
              onClick={() => {
                setEditingEvent(null);
                setShowModal(true);
              }}
            >
              <svg
                width="13"
                height="13"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
              >
                <path d="M8 3v10M3 8h10" />
              </svg>
              New
            </button>
          </div>
        </div>

        {/* Error */}
        {error && <div className="alert-error" style={{ margin: "0 0 12px" }}>{error}</div>}

        {/* List */}
        {loading ? (
          <div className="muted" style={{ padding: "20px 0" }}>Loading…</div>
        ) : filtered.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon">📅</div>
            <div className="empty-title">No event types yet</div>
            <div className="muted">Click "+ New" to create your first event type.</div>
          </div>
        ) : (
          <div className="et-list">
            {filtered.map((et) => (
              <div key={et.id} className="et-row">
                {/* Left: name + slug + duration badge */}
                <div className="et-info">
                  <div className="et-name">
                    {et.title}
                    <span className="et-slug">/book/{et.slug}</span>
                  </div>
                  <div className="et-duration-badge">
                    <IconClock />
                    {et.duration}m
                  </div>
                  {locationLabel(et.locationType) && (
                    <div className="et-duration-badge">{locationLabel(et.locationType)}</div>
                  )}
                </div>

                {/* Right: hidden label (if off) + toggle + action buttons */}
                <div className="et-actions">
                  {!et.enabled && (
                    <span className="et-hidden-label">Hidden</span>
                  )}
                  <label className="switch">
                    <input
                      type="checkbox"
                      checked={!!et.enabled}
                      onChange={() => void toggleEnabled(et.id)}
                      aria-label={et.enabled ? "Hide from booking" : "Allow booking"}
                    />
                    <span className="switch-slider" />
                  </label>

                  <button
                    className="action-btn"
                    title="Open public page"
                    onClick={() => window.open(`/book/${et.slug}`, "_blank")}
                  >
                    <IconExternal />
                  </button>

                  <button
                    className="action-btn"
                    title="Copy link"
                    onClick={() =>
                      navigator.clipboard.writeText(
                        `${window.location.origin}/book/${et.slug}`
                      )
                    }
                  >
                    <IconLink />
                  </button>

                  <div
                    className="et-menu-anchor"
                    ref={openMenuId === et.id ? menuAnchorRef : undefined}
                  >
                    <button
                      type="button"
                      className="action-btn"
                      title="More options"
                      aria-expanded={openMenuId === et.id}
                      aria-haspopup="menu"
                      onClick={() =>
                        setOpenMenuId((id) => (id === et.id ? null : et.id))
                      }
                    >
                      <IconDots />
                    </button>
                    {openMenuId === et.id && (
                      <div className="et-dropdown" role="menu">
                        <button
                          type="button"
                          className="et-dropdown-item"
                          role="menuitem"
                          onClick={() => {
                            setOpenMenuId(null);
                            setEditingEvent(et);
                            setShowModal(true);
                          }}
                        >
                          <IconPencilMenu />
                          Edit
                        </button>
                        <button
                          type="button"
                          className="et-dropdown-item"
                          role="menuitem"
                          onClick={() => {
                            setOpenMenuId(null);
                            void duplicateEvent(et);
                          }}
                        >
                          <IconDuplicate />
                          Duplicate
                        </button>
                        <button
                          type="button"
                          className="et-dropdown-item"
                          role="menuitem"
                          onClick={() => {
                            setOpenMenuId(null);
                            setEmbedFor(et);
                          }}
                        >
                          <IconEmbed />
                          Embed
                        </button>
                        <div className="et-dropdown-divider" />
                        <button
                          type="button"
                          className="et-dropdown-item danger"
                          role="menuitem"
                          onClick={() => {
                            setOpenMenuId(null);
                            void onDelete(et.id);
                          }}
                        >
                          <IconTrashMenu />
                          Delete
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  );
}