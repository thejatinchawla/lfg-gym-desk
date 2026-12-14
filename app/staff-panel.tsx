"use client";

import { useEffect, useState } from "react";
import { staffLabels, type Staff } from "../lib/staff";

const empty = {
  name: "",
  email: "",
  role: "front_desk",
  enabled: 1,
} satisfies Staff;
export default function StaffPanel() {
  const [staff, setStaff] = useState<Staff[]>([]);
  const [form, setForm] = useState<Staff>(empty);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function refresh() {
    const res = await fetch("/api/admin", { cache: "no-store" });
    if (!res.ok) throw new Error("Could not load staff accounts.");
    return ((await res.json()) as { staff: Staff[] }).staff;
  }
  useEffect(() => {
    void refresh().then(setStaff).catch((e) => setError(e.message));
  }, []);

  return (
    <>
      {error && (
        <div className="notice error" role="alert">
          {error}
        </div>
      )}
      {message && (
        <div className="notice" role="status">
          {message}
        </div>
      )}
      <div className="split">
        <section className="card pad">
          <h2>{editing ? "Edit staff access" : "Add staff access"}</h2>
          <p>
            Use their Supabase Auth sign-in email. The owner must also create
            their Auth account before they can sign in.
          </p>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setError("");
              setMessage("");
              try {
                const res = await fetch("/api/admin", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    ...form,
                    enabled: Boolean(form.enabled),
                  }),
                });
                if (!res.ok)
                  throw new Error(
                    ((await res.json()) as { error: string }).error,
                  );
                setStaff(await refresh());
                setForm(empty);
                setEditing(false);
                setMessage("Staff access saved.");
              } catch (e) {
                setError(
                  e instanceof Error
                    ? e.message
                    : "Could not save staff access.",
                );
              } finally {
                setBusy(false);
              }
            }}
          >
            <label>
              Name
              <input
                required
                maxLength={80}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </label>
            <label>
              Sign-in email
              <input
                type="email"
                required
                maxLength={254}
                readOnly={editing}
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
            </label>
            <label>
              Role
              <select
                value={form.role}
                onChange={(e) =>
                  setForm({ ...form, role: e.target.value as Staff["role"] })
                }
              >
                <option value="front_desk">Front desk</option>
                <option value="finance">Finance</option>
              </select>
            </label>
            {editing && (
              <label>
                Status
                <select
                  value={form.enabled}
                  onChange={(e) =>
                    setForm({ ...form, enabled: Number(e.target.value) })
                  }
                >
                  <option value={1}>Enabled</option>
                  <option value={0}>Disabled</option>
                </select>
              </label>
            )}
            <div className="actions">
              <button className="primary" disabled={busy}>
                Save staff access
              </button>
              {editing && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setForm(empty);
                    setEditing(false);
                  }}
                >
                  Cancel
                </button>
              )}
            </div>
          </form>
        </section>
        <section className="card pad">
          <h2>Staff accounts</h2>
          <div className="history">
            <strong>Gym owner</strong>
            <small>Owner · full access</small>
          </div>
          {staff.map((person) => (
            <div className="history" key={person.email}>
              <strong>{person.name}</strong>
              <small>{person.email}</small>
              <small>
                {staffLabels[person.role]} ·{" "}
                {person.enabled ? "Enabled" : "Disabled"}
              </small>
              <button
                className="plain"
                disabled={busy}
                onClick={() => {
                  setEditing(true);
                  setForm(person);
                  setError("");
                  setMessage("");
                }}
              >
                Edit access
              </button>
            </div>
          ))}
        </section>
      </div>
      <section className="card pad">
        <h2>Backup &amp; recovery</h2>
        <p>
          Download a copy of member records, staff access, subscriptions,
          payments and attendance. Store it in a secure location.
        </p>
        <a href="/api/admin?download=backup" download>
          Download backup
        </a>
      </section>
    </>
  );
}
