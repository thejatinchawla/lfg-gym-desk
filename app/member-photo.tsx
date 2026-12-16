"use client";

import Image from "next/image";
import { useRef, useState } from "react";
import type { Member } from "../lib/gym";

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

async function imageBlob(file: File) {
  if (!file.type.startsWith("image/")) throw new Error("Choose an image file.");
  let picture: ImageBitmap | HTMLImageElement;
  try {
    picture = await createImageBitmap(file);
  } catch {
    const url = URL.createObjectURL(file);
    try {
      const image = new window.Image();
      image.src = url;
      await image.decode();
      picture = image;
    } catch {
      throw new Error("This image could not be opened. Try a JPEG or PNG photo.");
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  const bitmap = typeof ImageBitmap !== "undefined" && picture instanceof ImageBitmap;
  const width = bitmap ? picture.width : (picture as HTMLImageElement).naturalWidth;
  const height = bitmap ? picture.height : (picture as HTMLImageElement).naturalHeight;
  if (!width || !height) throw new Error("This image is empty.");
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Photo processing is unavailable on this device.");
  try {
    for (const size of [720, 560, 440, 360]) {
      const scale = Math.min(1, size / Math.max(width, height));
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      context.drawImage(picture, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.82, 0.7, 0.58, 0.46]) {
        const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
        if (blob && blob.size >= 100 && blob.size <= 48000) return blob;
      }
    }
    throw new Error("The photo is too detailed to save. Try a closer portrait.");
  } finally {
    if (bitmap) (picture as ImageBitmap).close();
  }
}

export async function uploadMemberPhoto(id: number, file: File) {
  const blob = await imageBlob(file);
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
    {error && <small className="photo-error" role="alert">{error}</small>}
  </div>;
}
