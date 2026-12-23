import React, { useEffect, useState } from "react";
import { api, auth } from "../api/client";

type Status = "checking" | "signed-in" | "signed-out" | "unreachable";

// Shows the admin pages when no password is set or after sign-in;
// otherwise a password form
export function RequireAdmin({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<Status>("checking");

  useEffect(() => {
    const onSignedOut = () => setStatus("signed-out");
    window.addEventListener("admin-signed-out", onSignedOut);
    return () => window.removeEventListener("admin-signed-out", onSignedOut);
  }, []);

  useEffect(() => {
    if (status !== "checking") return;
    api
      .checkAuth()
      .then(({ required }) => {
        auth.setRequired(required);
        setStatus(required && !auth.getToken() ? "signed-out" : "signed-in");
      })
      .catch((e: any) => {
        if (e.status === 401) {
          // The saved token expired or the password changed
          auth.signOut();
        } else {
          setStatus("unreachable");
        }
      });
  }, [status]);

  if (status === "checking" || status === "unreachable") {
    return (
      <div className="public-shell">
        <div className="public-card login-card">
          {status === "checking" ? (
            <div className="muted">Loading…</div>
          ) : (
            <>
              <div className="alert-error">Can't reach the server.</div>
              <button
                type="button"
                className="btn-primary login-btn"
                onClick={() => setStatus("checking")}
              >
                Try again
              </button>
            </>
          )}
        </div>
      </div>
    );
  }
  if (status === "signed-out") {
    return <LoginForm onSignedIn={() => setStatus("checking")} />;
  }
  return <>{children}</>;
}

function LoginForm({ onSignedIn }: { onSignedIn: () => void }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { token } = await api.login(password);
      auth.setToken(token);
      onSignedIn();
    } catch (err: any) {
      setError(err.message || "Could not sign in");
      setBusy(false);
    }
  };

  return (
    <div className="public-shell">
      <form className="public-card login-card" onSubmit={onSubmit}>
        <h1 className="public-title">Sign in</h1>
        <p className="login-sub">Enter the admin password to manage your bookings.</p>
        <label className="field">
          <span>Password</span>
          <input
            type="password"
            autoFocus
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {error && <div className="alert-error">{error}</div>}
        <button className="btn-primary login-btn" type="submit" disabled={busy || !password}>
          {busy ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </div>
  );
}
