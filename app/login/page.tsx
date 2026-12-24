"use client";

import { useState, type FormEvent } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { browserAuth } from "../../lib/supabase-browser";
import LoadingIndicator from "../loading-indicator";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [recover, setRecover] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const address = email.trim().toLowerCase();
      if (recover) {
        const { error } = await browserAuth().auth.resetPasswordForEmail(address, {
          redirectTo: `${window.location.origin}/reset-password`,
        });
        if (error) throw error;
        setNotice("If this address has an account, a password reset link has been sent. Check the inbox and spam folder.");
      } else {
        const { error } = await browserAuth().auth.signInWithPassword({ email: address, password });
        if (error) throw error;
        router.replace("/");
        router.refresh();
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not contact the sign-in service. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-screen">
      <form className="auth-card" onSubmit={submit}>
        <Image src="/lfg-mark.webp" alt="LFG" width={72} height={58} />
        <p className="kicker">LUCKY’S FITNESS GYM</p>
        <h1>Gym Desk</h1>
        <p>{recover ? "Enter your account email to get a password reset link." : "Sign in with your Gym Desk account."}</p>
        <label>Email<input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        {!recover && <label>Password<input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></label>}
        {error && <p className="notice error" role="alert">{error}</p>}
        {notice && <p className="notice" role="status">{notice}</p>}
        {busy && <LoadingIndicator label={recover ? "Sending reset link…" : "Signing in…"} />}
        <button type="submit" disabled={busy}>{busy ? "Please wait…" : recover ? "Send reset link" : "Sign in"}</button>
        <button type="button" className="plain" disabled={busy} onClick={() => { setRecover(!recover); setError(""); setNotice(""); }}>{recover ? "Back to sign in" : "Forgot password?"}</button>
      </form>
    </main>
  );
}
