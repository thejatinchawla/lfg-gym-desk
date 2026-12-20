import { z } from "zod";
import { gymDay } from "../../../lib/gym";
import { digest, permissions } from "../../../lib/k30";
import { getDb } from "../../../db/gateway";

export const dynamic = "force-dynamic";

const id = z.number().int().min(1).max(2147483647);
const requestSchema = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("permissions"),
      readerIds: z.array(id).min(1).max(90),
    })
    .strict(),
  z
    .object({
      action: z.literal("acknowledge"),
      readerId: id,
      revision: z.string().regex(/^[a-f0-9]{64}$/),
      receiptId: z.string().uuid(),
      outcome: z.enum(["applied", "failed"]),
    })
    .strict(),
  z
    .object({
      action: z.literal("fingerprintStatus"),
      readerId: id,
      enrolled: z.boolean(),
    })
    .strict(),
  z.object({ action: z.literal("pendingDeletions") }).strict(),
  z.object({ action: z.literal("pendingUnlock") }).strict(),
  z.object({ action: z.literal("unlockResult"), id: z.string().uuid(), opened: z.boolean() }).strict(),
  z.object({ action: z.literal("deletionApplied"), readerId: id }).strict(),
  z
    .object({
      action: z.literal("attendance"),
      punches: z
        .array(
          z
            .object({
              eventId: z.string().min(1).max(128),
              readerId: id,
              at: z.string().datetime({ offset: true }),
            })
            .strict(),
        )
        .min(1)
        .max(50),
    })
    .strict(),
]);

function reply(body: unknown, status = 200) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function POST(request: Request) {
  const expected = process.env.K30_BRIDGE_TOKEN;
  const serial = process.env.K30_DEVICE_SERIAL;
  if (!expected || expected.length < 32 || !serial || !process.env.SUPABASE_GATEWAY_URL || !process.env.SUPABASE_GATEWAY_TOKEN) {
    return reply({ error: "K30 Pro bridge is disabled." }, 503);
  }
  const authorization = request.headers.get("authorization");
  if (
    !authorization?.startsWith("Bearer ") ||
    authorization.length > 512 ||
    !(await validToken(authorization.slice(7), expected)) ||
    request.headers.get("x-k30-serial") !== serial
  ) {
    return reply({ error: "Bridge authentication failed." }, 401);
  }

  const { data, success } = requestSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!success) return reply({ error: "Invalid bridge payload." }, 400);

  const db = getDb();
  const now = new Date();
  if (data.action === "pendingUnlock") {
    // Claim before sending a physical command. A lost response stays uncertain instead of replaying it.
    const command = await db.prepare(`
      UPDATE door_unlocks SET status='processing'
      WHERE id=(
        SELECT id FROM door_unlocks
        WHERE serial=? AND status='pending' AND expiresAt>?
        ORDER BY requestedAt LIMIT 1
      ) AND status='pending'
      RETURNING id
    `).bind(serial, now.toISOString()).first<{ id: string }>();
    return reply({ id: command?.id ?? null });
  }
  if (data.action === "unlockResult") {
    const row = await db.prepare(`
      UPDATE door_unlocks SET status=?, completedAt=?
      WHERE id=? AND serial=? AND status='processing'
      RETURNING id
    `).bind(data.opened ? "opened" : "failed", now.toISOString(), data.id, serial)
      .first<{ id: string }>();
    return row ? reply({ recorded: true }) : reply({ error: "Unlock request not found or already completed." }, 409);
  }
  if (data.action === "pendingDeletions") {
    const rows = await db.prepare("SELECT readerId FROM k30_pending_deletions ORDER BY requestedAt LIMIT 90").all<{ readerId: number }>();
    return reply({ readerIds: rows.results.map((row) => row.readerId) });
  }
  if (data.action === "deletionApplied") {
    const row = await db.prepare("DELETE FROM k30_pending_deletions WHERE readerId=? RETURNING readerId").bind(data.readerId).first();
    return row ? reply({ recorded: true }) : reply({ error: "Deletion request not found." }, 404);
  }
  if (data.action === "permissions") {
    return reply({
      checkedAt: now.toISOString(),
      permissions: await permissions(db, [...new Set(data.readerIds)], now),
    });
  }

  if (data.action === "fingerprintStatus") {
    const row = await db
      .prepare(
        "UPDATE members SET fingerprintEnrolled=?, fingerprintCheckedAt=? WHERE id=? RETURNING id",
      )
      .bind(Number(data.enrolled), now.toISOString(), data.readerId)
      .first();
    return row ? reply({ recorded: true }) : reply({ error: "Member not found." }, 404);
  }

  if (data.action === "acknowledge") {
    const key = await digest(JSON.stringify([serial, data.receiptId]));
    const read = () =>
      db
        .prepare(
          "SELECT readerId, revision, outcome FROM k30_receipts WHERE id=?",
        )
        .bind(key)
        .first<{ readerId: number; revision: string; outcome: string }>();
    const existing = await read();
    if (!existing) {
      const [current] = await permissions(db, [data.readerId], now);
      if (data.revision !== current.revision)
        return reply({ error: "Permission changed. Fetch it again." }, 409);
      await db
        .prepare(
          `
        INSERT INTO k30_receipts (id, serial, readerId, revision, outcome, at)
        VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING
      `,
        )
        .bind(
          key,
          serial,
          data.readerId,
          data.revision,
          data.outcome,
          now.toISOString(),
        )
        .run();
    }
    const stored = existing ?? (await read());
    if (
      stored?.readerId !== data.readerId ||
      stored.revision !== data.revision ||
      stored.outcome !== data.outcome
    ) {
      return reply({ error: "Conflicting receipt ID." }, 409);
    }
    if (existing) {
      await db.prepare(`
        UPDATE k30_receipts SET at=? WHERE id=? AND EXISTS (
          SELECT 1 FROM k30_receipts newer
          WHERE newer.serial=? AND newer.readerId=? AND newer.revision=?
            AND newer.outcome<>? AND newer.at>k30_receipts.at
        )
      `).bind(now.toISOString(), key, serial, data.readerId, data.revision, data.outcome).run();
    }
    return reply({ recorded: true });
  }

  const punches = data.punches.map((punch) => ({
    ...punch,
    when: new Date(punch.at),
  }));
  if (
    punches.some(
      (punch) => !Number.isFinite(+punch.when) || +punch.when > +now + 300_000,
    )
  ) {
    return reply({ error: "Invalid or future punch timestamp." }, 400);
  }
  const statements = await Promise.all(
    punches.map(async (punch) => {
      const key =
        "k30:" + (await digest(JSON.stringify([serial, punch.eventId])));
      return db
        .prepare(
          `
      INSERT INTO entries (id, readerId, name, source, decision, at, day)
      SELECT ?, ?, coalesce(m.name, 'Unknown ID'), 'k30',
        CASE WHEN m.id IS NULL THEN 'Unknown ID' ELSE 'Recorded' END, ?, ?
      FROM (SELECT 1) AS one LEFT JOIN members m ON m.id=?
      ON CONFLICT(id) DO NOTHING
    `,
        )
        .bind(
          key,
          punch.readerId,
          punch.when.toISOString(),
          gymDay(punch.when),
          punch.readerId,
        );
    }),
  );
  const results = await db.batch(statements);
  const inserted = results.reduce(
    (count, result) => count + result.meta.changes,
    0,
  );
  return reply({ inserted, duplicates: statements.length - inserted });
}

async function validToken(given: string, secret: string) {
  const [a, b] = await Promise.all([digest(given), digest(secret)]);
  let difference = 0;
  for (let i = 0; i < a.length; i++)
    difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return difference === 0;
}
