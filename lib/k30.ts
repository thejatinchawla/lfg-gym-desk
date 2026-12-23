import { feeExempt, gymDay, planPricePaise, type MemberRole } from "./gym";
import type { GymDatabase } from "../db/gateway";

export async function digest(value: string) {
  const hash = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return Array.from(new Uint8Array(hash), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

export async function permissions(db: GymDatabase, ids: number[], now: Date) {
  if (!ids.length) return [];
  const today = gymDay(now);
  const { results } = await db
    .prepare(
      `
    SELECT m.id, m.name, m.role, m.paused, m.archivedAt,
      t.plan, t.start, t."end", t.listPricePaise, t.agreedPricePaise, t.fingerprintAccessApprovedAt, COALESCE(SUM(p.amountPaise), 0) AS paidPaise
    FROM members m
    LEFT JOIN terms t ON t.member=m.id AND t.start<=? AND t."end">?
    LEFT JOIN payments p ON p.termId=t.id
    WHERE m.id IN (${ids.map(() => "?").join(",")})
    GROUP BY m.id, t.id
  `,
    )
    .bind(today, today, ...ids)
    .all<{
      id: number;
      name: string;
      role: MemberRole;
      paused: number;
      archivedAt: string | null;
      plan: string | null;
      start: string | null;
      end: string | null;
      paidPaise: number;
      agreedPricePaise: number | null;
      listPricePaise: number | null;
      fingerprintAccessApprovedAt: string | null;
    }>();
  const rows = new Map(results.map((row) => [row.id, row]));
  return Promise.all(
    ids.map(async (readerId) => {
      const record = rows.get(readerId);
      const exempt = Boolean(record && feeExempt(record.role));
      const paid = Boolean(record?.plan && record.paidPaise >= (record.agreedPricePaise ?? record.listPricePaise ?? planPricePaise(record.plan)));
      const allowed = Boolean(record && !record.archivedAt && !record.paused && (exempt || (record.end && (paid || record.fingerprintAccessApprovedAt))));
      const expiresAt = allowed && !exempt
        ? new Date(record!.end + "T00:00:00+05:30").toISOString()
        : null;
      const revision = await digest(
        JSON.stringify([
          readerId,
          record?.name ?? null,
          record?.role ?? null,
          record?.archivedAt ?? null,
          allowed,
          record?.start,
          expiresAt,
          record?.paused,
        ]),
      );
      return { readerId, name: record?.name ?? null, allowed, expiresAt, revision };
    }),
  );
}
