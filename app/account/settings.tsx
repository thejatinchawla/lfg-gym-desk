"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { browserAuth } from "../../lib/supabase-browser";
import LoadingIndicator from "../loading-indicator";

export default function AccountSettings({ email }: { email: string }) {
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    const { error } = await browserAuth().auth.updateUser({ password });
    setMessage(error ? error.message : "Password updated.");
    if (!error) setPassword("");
    setBusy(false);
  }

  return (
    <main className="auth-screen">
      <form className="auth-card" onSubmit={save}>
        <p className="kicker">LFG FITNESS / ACCOUNT</p>
        <h1>Your account</h1>
        <p>{email}</p>
        <label>New password<input type="password" autoComplete="new-password" minLength={12} required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        {message && <p className="notice" role="status">{message}</p>}
        {busy && <LoadingIndicator label="Updating password…" />}
        <button type="submit" disabled={busy}>{busy ? "Saving…" : "Change password"}</button>
        <Link href="/">Back to LFG Fitness</Link>
      </form>
    </main>
  );
}
