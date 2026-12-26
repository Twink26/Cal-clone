import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, type PublicProfile } from "../api/client";
import { initials } from "../utils/initials";
import { locationLabel } from "../utils/location";

// The host's public page: every event type guests can book
export function PublicProfilePage() {
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .getPublicProfile()
      .then(setProfile)
      .catch((e) => setError(e.message || "Could not load this page"));
  }, []);

  if (!profile) {
    return (
      <div className="public-shell">
        <div className="public-card profile-card">
          {error ? <div className="alert-error">{error}</div> : <div className="muted">Loading…</div>}
        </div>
      </div>
    );
  }

  return (
    <div className="public-shell">
      <div className="public-card profile-card">
        <div className="profile-header">
          <div className="avatar-circle profile-avatar">{initials(profile.name)}</div>
          <h1 className="public-title">{profile.name}</h1>
          <p className="confirm-sub">Pick a meeting type to see open times.</p>
        </div>

        {profile.eventTypes.length === 0 ? (
          <p className="muted profile-empty">There's nothing to book right now.</p>
        ) : (
          <ul className="profile-list">
            {profile.eventTypes.map((et) => (
              <li key={et.slug}>
                <Link className="profile-item" to={`/book/${et.slug}`}>
                  <div className="profile-item-text">
                    <span className="profile-item-title">{et.title}</span>
                    {et.description && (
                      <span className="profile-item-desc">{et.description}</span>
                    )}
                    <span className="profile-item-meta">
                      <span className="et-duration-badge">{et.duration}m</span>
                      {locationLabel(et.locationType) && (
                        <span className="et-duration-badge">{locationLabel(et.locationType)}</span>
                      )}
                    </span>
                  </div>
                  <svg className="profile-item-arrow" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M6 4l4 4-4 4" />
                  </svg>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
