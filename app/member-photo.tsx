"use client";

import Image from "next/image";
import { useRef, useState } from "react";
import type { Member } from "../lib/gym";
import { jpegImageBlob } from "../lib/client-image";
import LoadingIndicator from "./loading-indicator";

function initials(name: string) {
  return name.trim().split(/\s+/).map((word) => word[0]).slice(0, 2).join("").toUpperCase();
}

export function MemberPortrait({ member, small = false }: { member: Member; small?: boolean }) {
  const [failed, setFailed] = useState(false);
  const src = member.photoUpdatedAt
    ? `/api/members/${member.id}/photo?v=${encodeURIComponent(member.photoUpdatedAt)}`
    : null;
  return <span className={small ? "member-avatar member-avatar-small" : "member-avatar"} aria-hidden="true">
    {src && !failed
      ? <Image unoptimized src={src} alt="" width={small ? 38 : 72} height={small ? 38 : 72} onError={() => setFailed(true)} />
      : initials(member.name)}
  </span>;
}

export async function uploadMemberPhoto(id: number, file: File) {
  const blob = await jpegImageBlob(file);
  const response = await fetch(`/api/members/${id}/photo`, {
    method: "PUT",
    headers: { "Content-Type": "image/jpeg" },
    body: blob,
  });
  const body = await response.json() as { updatedAt?: string; error?: string };
  if (!response.ok || !body.updatedAt) throw new Error(body.error ?? "Could not save the photo.");
  return body.updatedAt;
}

export function MemberPhotoCapture({ member, onSaved }: { member: Member; onSaved: () => Promise<void> }) {
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function selected(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      await uploadMemberPhoto(member.id, file);
      await onSaved();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save the photo.");
    } finally {
      setBusy(false);
      if (camera.current) camera.current.value = "";
      if (gallery.current) gallery.current.value = "";
    }
  }
  return <div className="member-photo-controls">
    <input ref={camera} type="file" accept="image/*" capture="environment" aria-label="Take member photo" className="visually-hidden" onChange={(event) => void selected(event.target.files?.[0])} />
    <input ref={gallery} type="file" accept="image/*" aria-label="Choose member photo" className="visually-hidden" onChange={(event) => void selected(event.target.files?.[0])} />
    <button type="button" disabled={busy} onClick={() => camera.current?.click()}>{busy ? "Saving photo…" : member.photoUpdatedAt ? "Retake photo" : "Take photo"}</button>
    <button type="button" disabled={busy} onClick={() => gallery.current?.click()}>Choose image</button>
    {busy && <LoadingIndicator label="Saving photo…" />}
    {error && <small className="photo-error" role="alert">{error}</small>}
  </div>;
}
