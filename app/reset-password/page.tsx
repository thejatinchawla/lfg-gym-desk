"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { browserAuth } from "../../lib/supabase-browser";
import LoadingIndicator from "../loading-indicator";

export default function ResetPasswordPage() {
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  useEffect(() => {
    let active = true;
    const auth = browserAuth().auth;
    const { data: { subscription } } = auth.onAuthStateChange((_event, session) => {
      if (active && session) { setReady(true); setLoading(false); }
    });
    void auth.getSession().then(({ data, error: sessionError }) => {
      if (!active) return;
      setReady(Boolean(data.session) && !sessionError);
      setLoading(false);
      if (sessionError) setError(sessionError.message);
    });
    return () => { active = false; subscription.unsubscribe(); };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (password !== confirm) { setError("Passwords do not match."); return; }
    setBusy(true);
    setError("");
    const { error: updateError } = await browserAuth().auth.updateUser({ password });
    if (updateError) setError(updateError.message);
    else setDone(true);
    setBusy(false);
  }

  return <main className="auth-screen">
    <div className="auth-card">
      <p className="kicker">LFG FITNESS / ACCOUNT</p>
      <h1>Reset password</h1>
      {loading ? <LoadingIndicator label="Checking reset link…" /> : done ? <>
        <p className="notice" role="status">Password updated. You can now open LFG Fitness.</p>
        <Link href="/">Open LFG Fitness</Link>
      </> : ready ? <form onSubmit={submit} className="reset-password-form">
        <label>New password<input type="password" autoComplete="new-password" minLength={12} required value={password} onChange={(event) => setPassword(event.target.value)} /></label>
        <label>Confirm password<input type="password" autoComplete="new-password" minLength={12} required value={confirm} onChange={(event) => setConfirm(event.target.value)} /></label>
        {error && <p className="notice error" role="alert">{error}</p>}
        {busy && <LoadingIndicator label="Updating password…" />}
        <button type="submit" disabled={busy}>{busy ? "Saving…" : "Set new password"}</button>
      </form> : <>
        <p>This reset link has expired or is invalid. Request a new link from the sign-in page.</p>
        {error && <p className="notice error" role="alert">{error}</p>}
        <Link href="/login">Back to sign in</Link>
      </>}
    </div>
  </main>;
}
