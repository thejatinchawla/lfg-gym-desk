import { gymDay } from "./gym";

export async function digest(value: string) {
  const hash = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return Array.from(new Uint8Array(hash), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

export async function permissions(db: D1Database, ids: number[], now: Date) {
  const today = gymDay(now);
  const { results } = await db
    .prepare(
      `
    SELECT m.id, m.paused, t.start, t.end
    FROM members m
    LEFT JOIN terms t ON t.member=m.id AND t.start<=? AND t.end>?
    WHERE m.id IN (${ids.map(() => "?").join(",")})
  `,
    )
    .bind(today, today, ...ids)
    .all<{
      id: number;
      paused: number;
      start: string | null;
      end: string | null;
    }>();
  const rows = new Map(results.map((row) => [row.id, row]));
  return Promise.all(
    ids.map(async (readerId) => {
      const record = rows.get(readerId);
      const allowed = Boolean(record && !record.paused && record.end);
      const expiresAt = allowed
        ? new Date(record!.end + "T00:00:00+05:30").toISOString()
        : null;
      const revision = await digest(
        JSON.stringify([
          readerId,
          allowed,
          record?.start,
          expiresAt,
          record?.paused,
        ]),
      );
      return { readerId, allowed, expiresAt, revision };
    }),
  );
}
