import { getDeskActor } from "../../staff-auth";
import { gymDay, plans, endOfTerm, paymentMethods, memberRoles, memberCode, newTermPricePaise, termListPriceSql, termPriceSql, type DeviceSync, type Member } from "../../../lib/gym";
import { permissions } from "../../../lib/k30";
import { getDb } from "../../../db/gateway";
import { sendWelcomeIfEligible } from "../../../lib/whatsapp";

export const dynamic = "force-dynamic";
const reply = (body: unknown, status = 200) =>
  Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
const error = (message: string, status = 400) =>
  reply({ error: message }, status);

export async function GET() {
  const actor = await getDeskActor();
  if (!actor) return error("LFG Fitness access required.", 403);
  const db = getDb();
  const [members, terms, entries, payments] = await db.batch([
    db.prepare(
      actor.role === "finance"
        ? "SELECT m.id,m.name,'' AS phone,NULL AS birthDate,0 AS whatsappOptIn,0 AS birthdayOptIn,m.role,m.paused,m.archivedAt,m.fingerprintEnrolled,m.fingerprintCheckedAt,EXISTS(SELECT 1 FROM k30_pending_deletions WHERE readerId=m.id) AS fingerprintResetPending,NULL AS photoUpdatedAt FROM members m ORDER BY lower(m.name)"
        : actor.role === "front_desk"
        ? "SELECT m.id,m.name,CASE WHEN m.role='member' THEN m.phone ELSE '' END AS phone,NULL AS birthDate,0 AS whatsappOptIn,0 AS birthdayOptIn,m.role,m.paused,m.archivedAt,m.fingerprintEnrolled,m.fingerprintCheckedAt,EXISTS(SELECT 1 FROM k30_pending_deletions WHERE readerId=m.id) AS fingerprintResetPending,CASE WHEN m.role='member' THEN (SELECT updatedAt FROM member_photos WHERE member=m.id) ELSE NULL END AS photoUpdatedAt FROM members m ORDER BY lower(m.name)"
        : "SELECT m.id,m.name,m.phone,m.birthDate,m.whatsappOptIn,m.birthdayOptIn,m.role,m.paused,m.archivedAt,m.fingerprintEnrolled,m.fingerprintCheckedAt,EXISTS(SELECT 1 FROM k30_pending_deletions WHERE readerId=m.id) AS fingerprintResetPending,(SELECT updatedAt FROM member_photos WHERE member=m.id) AS photoUpdatedAt FROM members m ORDER BY lower(m.name)",
    ),
    db.prepare(actor.role === "front_desk"
      ? "SELECT id,member,plan,start,\"end\",NULL AS listPricePaise,NULL AS agreedPricePaise,CASE WHEN fingerprintAccessApprovedAt IS NULL THEN NULL ELSE 'approved' END AS fingerprintAccessApprovedAt,NULL AS fingerprintAccessApprovedBy FROM terms ORDER BY start DESC,id"
      : "SELECT * FROM terms ORDER BY start DESC, id"),
    db.prepare(
      actor.role === "finance"
        ? "SELECT * FROM entries WHERE FALSE"
        : "SELECT * FROM entries ORDER BY at DESC, id DESC",
    ),
    db.prepare(
      actor.role === "front_desk"
        ? "SELECT id, termId, amountPaise, method, paidOn FROM payments WHERE FALSE"
        : "SELECT id, termId, amountPaise, method, paidOn FROM payments ORDER BY paidOn DESC, recordedAt DESC",
    ),
  ]);
  const deviceSync: Record<number, DeviceSync> = {};
  const memberRows = members.results as Member[];
  const settled = await db.prepare(`
    SELECT t.id FROM terms t WHERE
      COALESCE((SELECT SUM(p.amountPaise) FROM payments p WHERE p.termId=t.id),0) >= ${termPriceSql("t")}
  `).all<{ id: string }>();
  const paidTotals = actor.role === "front_desk" ? [] : (await db.prepare(
    "SELECT termId, SUM(amountPaise) AS amountPaise FROM payments GROUP BY termId",
  ).all<{ termId: string; amountPaise: number }>()).results;
  if (process.env.K30_DEVICE_SERIAL && process.env.K30_BRIDGE_TOKEN) {
    const receipts = await db.prepare(
      "SELECT readerId, revision, outcome, at FROM k30_receipts WHERE serial=? ORDER BY at DESC",
    ).bind(process.env.K30_DEVICE_SERIAL).all<{ readerId: number; revision: string; outcome: string; at: string }>();
    const latest = new Map<number, (typeof receipts.results)[number]>();
    const byRevision = new Map<string, (typeof receipts.results)[number]>();
    for (const receipt of receipts.results) {
      if (!latest.has(receipt.readerId)) latest.set(receipt.readerId, receipt);
      const key = `${receipt.readerId}:${receipt.revision}`;
      if (!byRevision.has(key)) byRevision.set(key, receipt);
    }
    for (let offset = 0; offset < memberRows.length; offset += 90) {
      const batch = memberRows.slice(offset, offset + 90);
      for (const permission of await permissions(db, batch.map((member) => member.id), new Date())) {
        const receipt = byRevision.get(`${permission.readerId}:${permission.revision}`);
        const previous = latest.get(permission.readerId);
        const member = batch.find((item) => item.id === permission.readerId)!;
        deviceSync[permission.readerId] = {
          state: receipt ? receipt.outcome === "applied" ? "current" : "failed" : previous || member.fingerprintCheckedAt ? "pending" : "unseen",
          confirmedAt: receipt?.at ?? previous?.at ?? null,
        };
      }
    }
  } else {
    for (const member of memberRows)
      deviceSync[member.id] = { state: "disabled", confirmedAt: null };
  }
  return reply({
    members: memberRows,
    terms: terms.results,
    entries: entries.results,
    payments: payments.results,
    paidByTerm: Object.fromEntries(paidTotals.map((row) => [row.termId, row.amountPaise])),
    paidTermIds: settled.results.map((row) => row.id),
    deviceSync,
    today: gymDay(),
  });
}

export async function POST(request: Request) {
  const actor = await getDeskActor();
  if (!actor) return error("LFG Fitness access required.", 403);
  const origin = request.headers.get("origin");
  if (
    (origin && origin !== new URL(request.url).origin) ||
    !request.headers.get("content-type")?.startsWith("application/json")
  )
    return error("Invalid request origin or content type.", 403);
  const raw = await request.json().catch(() => null);
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    return error("Expected a form submission.");
  const db = getDb();
  const b = raw as Record<string, unknown>;
  const paymentAction = b.action === "payment" || b.action === "deletePayment" || b.action === "markFullyPaid";
  if (
    (actor.role === "front_desk" && paymentAction) ||
    (actor.role === "finance" && !paymentAction)
  ) {
    return error("Your role cannot perform this action.", 403);
  }
  if (actor.role === "front_desk" && ["pause", "archive", "approveFingerprintAccess", "replaceFingerprint", "startNow"].includes(String(b.action)))
    return error("Owner access required for this change.", 403);
  const id = Number(b.member);
  if (
    b.action !== "create" &&
    (!Number.isSafeInteger(id) || id < 1 || id > 2147483647)
  )
    return error("Enter a valid numeric reader ID.");
  if (b.action === "create" || b.action === "edit") {
    if (actor.role === "front_desk" && ["birthDate", "whatsappOptIn", "birthdayOptIn"].some((field) => field in b))
      return error("Owner access required for birthday and consent details.", 403);
    const name = typeof b.name === "string" ? b.name.trim() : "";
    const phone = typeof b.phone === "string" ? b.phone.trim() : "";
    const birthDate = typeof b.birthDate === "string" && b.birthDate.trim() ? b.birthDate.trim() : null;
    const whatsappOptIn = b.whatsappOptIn === true;
    const birthdayOptIn = b.birthdayOptIn === true;
    const memberRole = b.memberRole;
    if (
      !name ||
      name.length > 80 ||
      phone.length > 24 ||
      (phone && !/^[+\d() -]{6,24}$/.test(phone))
    )
      return error(
        "Enter a member name and a valid phone number, or leave phone blank.",
      );
    if ((whatsappOptIn || birthdayOptIn) && !/^(?:\+?91[ -]?)?[6-9]\d{9}$/.test(phone.replace(/[() -]/g, "")))
      return error("Enter a 10-digit Indian mobile number to enable WhatsApp messages.");
    if (birthdayOptIn && !birthDate)
      return error("Enter a date of birth to enable birthday wishes.");
    if (birthDate && (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate) ||
      !Number.isFinite(Date.parse(`${birthDate}T00:00:00Z`)) ||
      new Date(`${birthDate}T00:00:00Z`).toISOString().slice(0, 10) !== birthDate ||
      birthDate > gymDay() || birthDate < "1900-01-01"))
      return error("Enter a valid date of birth between 1900 and today.");
    if (!memberRoles.some((role) => role === memberRole))
      return error("Choose a valid access role.");
    if (actor.role !== "owner") {
      if (b.action === "create" && memberRole !== "member")
        return error("Only the owner can assign free access roles.", 403);
      if (b.action === "edit") {
        const current = await db.prepare("SELECT role FROM members WHERE id=?").bind(id).first<{ role: string }>();
        if (!current) return error("Member not found.", 404);
        if (actor.role === "front_desk" && current.role !== "member")
          return error("Only the owner can edit this member's details.", 403);
        if (current.role !== memberRole)
          return error("Only the owner can change access roles.", 403);
      }
    }
    if (
      b.action === "create" &&
      (typeof b.key !== "string" || !/^[a-f0-9-]{36}$/i.test(b.key))
    )
      return error("Invalid request ID.");
    if (b.action === "create") {
      for (let attempt = 0; attempt < 8; attempt++) {
        const existing = await db.prepare("SELECT id FROM members WHERE createKey=?").bind(b.key).first<{ id: number }>();
        if (existing) return reply(existing);
        const count = await db.prepare("SELECT COUNT(*) AS total FROM members").first<{ total: number }>();
        let readerId = (count?.total ?? 0) + 1;
        const occupied = await db.prepare("SELECT id FROM members WHERE id>=? ORDER BY id").bind(readerId).all<{ id: number }>();
        for (const row of occupied.results) {
          if (row.id === readerId) readerId++;
          if (row.id > readerId) break;
        }
        if (readerId > 2147483647) return error("No reader IDs are available.", 409);
        const pendingDeletion = await db.prepare("SELECT 1 FROM k30_pending_deletions WHERE readerId=?").bind(readerId).first();
        if (pendingDeletion) return error(`${memberCode(readerId)} is still being removed from the K30. Try again after the next bridge sync.`, 409);
        await db.prepare("INSERT INTO members (id,name,phone,birthDate,whatsappOptIn,birthdayOptIn,role,createKey) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING")
          .bind(readerId, name, phone, birthDate, Number(whatsappOptIn), Number(birthdayOptIn), memberRole, b.key).run();
        const created = await db.prepare("SELECT id FROM members WHERE createKey=?").bind(b.key).first<{ id: number }>();
        if (created) return reply(created);
      }
      return error("Reader ID changed while adding the member. Try again.", 409);
    }
    const row = await db
      .prepare(
        actor.role === "owner"
          ? "UPDATE members SET name=?, phone=?, birthDate=?, whatsappOptIn=?, birthdayOptIn=?, role=? WHERE id=? AND archivedAt IS NULL RETURNING id"
          : "UPDATE members SET name=?, phone=? WHERE id=? AND role=? AND archivedAt IS NULL RETURNING id",
      )
      .bind(...(actor.role === "owner"
        ? [name, phone, birthDate, Number(whatsappOptIn), Number(birthdayOptIn), memberRole, id]
        : [name, phone, id, memberRole]))
      .first();
    return row ? reply(row) : error("Member not found.", 404);
  }
  if (b.action === "pause" && typeof b.paused === "boolean") {
    const row = await db
      .prepare("UPDATE members SET paused=? WHERE id=? AND archivedAt IS NULL RETURNING id")
      .bind(Number(b.paused), id)
      .first();
    return row ? reply(row) : error("Member not found.", 404);
  }
  if (b.action === "archive" && typeof b.archived === "boolean") {
    const row = await db
      .prepare(
        b.archived
          ? "UPDATE members SET archivedAt=COALESCE(archivedAt, ?) WHERE id=? RETURNING id"
          : "UPDATE members SET archivedAt=NULL WHERE id=? RETURNING id",
      )
      .bind(...(b.archived ? [new Date().toISOString(), id] : [id]))
      .first();
    return row ? reply(row) : error("Member not found.", 404);
  }
  if (b.action === "approveFingerprintAccess") {
    if (typeof b.termId !== "string") return error("Choose a subscription.");
    const row = await db.prepare(`
      UPDATE terms t SET fingerprintAccessApprovedAt=COALESCE(t.fingerprintAccessApprovedAt, ?),
        fingerprintAccessApprovedBy=COALESCE(t.fingerprintAccessApprovedBy, ?)
      FROM members m WHERE t.id=? AND t.member=? AND m.id=t.member
        AND m.archivedAt IS NULL AND m.role='member' AND t."end">?
        AND COALESCE((SELECT SUM(p.amountPaise) FROM payments p WHERE p.termId=t.id),0)<${termPriceSql("t")}
      RETURNING t.id
    `).bind(new Date().toISOString(), actor.user.userId, b.termId, id, gymDay()).first();
    return row ? reply({ approved: true }) : error("The unpaid subscription is unavailable.", 409);
  }
  if (b.action === "replaceFingerprint") {
    const [updated] = await db.batch([
      db.prepare("UPDATE members SET fingerprintEnrolled=0, fingerprintCheckedAt=NULL WHERE id=? AND archivedAt IS NULL RETURNING id").bind(id),
      db.prepare(`INSERT INTO k30_pending_deletions(readerId,requestedAt)
        SELECT ?, ? WHERE EXISTS(SELECT 1 FROM members WHERE id=? AND archivedAt IS NULL)
        ON CONFLICT(readerId) DO NOTHING`).bind(id, new Date().toISOString(), id),
    ]);
    return updated.results.length ? reply({ queued: true }) : error("Member not found or archived.", 404);
  }
  if (b.action === "delete" && actor.role === "owner") {
    const member = await db.prepare("SELECT name FROM members WHERE id=?").bind(id).first<{ name: string }>();
    if (!member) return error("Member not found.", 404);
    if (b.confirmName !== member.name) return error("Enter the member's exact name to delete them.", 400);
    await db.batch([
      db.prepare("INSERT INTO k30_pending_deletions(readerId,requestedAt) VALUES (?,?) ON CONFLICT DO NOTHING").bind(id, new Date().toISOString()),
      db.prepare("DELETE FROM payments WHERE termId IN (SELECT id FROM terms WHERE member=?)").bind(id),
      db.prepare("DELETE FROM member_photos WHERE member=?").bind(id),
      db.prepare("DELETE FROM terms WHERE member=?").bind(id),
      db.prepare("DELETE FROM entries WHERE readerId=?").bind(id),
      db.prepare("DELETE FROM k30_receipts WHERE readerId=?").bind(id),
      db.prepare("DELETE FROM members WHERE id=?").bind(id),
    ]);
    return reply({ deleted: true });
  }
  if (b.action === "delete") return error("Only the owner can delete members.", 403);
  if (b.action === "deletePayment") {
    if (
      b.confirmText !== "DELETE" ||
      typeof b.paymentId !== "string" || !/^[a-f0-9-]{36}$/i.test(b.paymentId) ||
      !Number.isSafeInteger(b.confirmAmountPaise) || Number(b.confirmAmountPaise) <= 0 ||
      typeof b.confirmPaidOn !== "string" || !/^20\d\d-\d\d-\d\d$/.test(b.confirmPaidOn)
    ) return error("Confirm the payment amount and date.");
    const deleted = await db.prepare(`
      DELETE FROM payments WHERE id=? AND amountPaise=? AND paidOn=?
        AND EXISTS (SELECT 1 FROM terms t WHERE t.id=payments.termId AND t.member=?)
      RETURNING id
    `).bind(b.paymentId, b.confirmAmountPaise, b.confirmPaidOn, id).first();
    return deleted ? reply({ deleted: true }) : error("Payment changed or was already removed. Refresh the member page.", 409);
  }
  if (b.action === "markFullyPaid") {
    if (
      typeof b.termId !== "string" || !/^[a-f0-9-]{36}$/i.test(b.termId)
    ) return error("Choose a valid subscription.");
    const paid = "COALESCE((SELECT SUM(p.amountPaise) FROM payments p WHERE p.termId=t.id),0)";
    const updated = await db.prepare(`
      UPDATE terms t SET agreedPricePaise=${paid}
      FROM members m
      WHERE t.id=? AND t.member=? AND m.id=t.member AND m.role='member' AND m.archivedAt IS NULL
        AND t.agreedPricePaise IS NULL
        AND ${paid}>0 AND ${paid}<${termListPriceSql("t")}
      RETURNING t.agreedPricePaise
    `).bind(b.termId, id).first<{ agreedPricePaise: number }>();
    if (updated) {
      const welcome = await sendWelcomeIfEligible(db, id, b.termId);
      return reply({ paid: true, agreedPricePaise: updated.agreedPricePaise, welcome });
    }
    const alreadyPaid = await db.prepare(`
      SELECT t.agreedPricePaise FROM terms t JOIN members m ON m.id=t.member
      WHERE t.id=? AND t.member=? AND m.role='member' AND ${termPriceSql("t")}<=${paid}
    `).bind(b.termId, id).first();
    return alreadyPaid
      ? reply({ paid: true, alreadyPaid: true })
      : error("Record the agreed payment before marking this subscription fully paid, or refresh the member page.", 409);
  }
  if (b.action === "startNow" && typeof b.termId === "string") {
    const today = gymDay();
    const row = await db
      .prepare(
        `UPDATE terms SET start=?
         WHERE id=? AND member=? AND start>?
           AND EXISTS (SELECT 1 FROM members WHERE id=? AND role='member' AND archivedAt IS NULL)
           AND NOT EXISTS (
             SELECT 1 FROM terms other
             WHERE other.member=? AND other.id<>?
               AND other.start<terms."end" AND other."end">?
           )
         RETURNING id`,
      )
      .bind(today, b.termId, id, today, id, id, b.termId, today)
      .first();
    return row
      ? reply(row)
      : error("Scheduled subscription not found or its dates conflict.", 409);
  }
  if (
    typeof b.action !== "string" ||
    !["term", "scan", "manual", "payment"].includes(b.action) ||
    typeof b.key !== "string" ||
    !/^[a-f0-9-]{36}$/i.test(b.key)
  )
    return error("Invalid request.");
  const now = new Date(),
    today = gymDay(now);
  if (b.action === "payment") {
    const member = await db.prepare("SELECT role,archivedAt FROM members WHERE id=?").bind(id).first<{ role: string; archivedAt: string | null }>();
    if (member?.archivedAt) return error("Restore this member before recording a payment.", 409);
    if (member?.role !== "member") return error("This role does not owe membership fees.", 409);
    const amount =
      typeof b.amount === "string"
        ? /^(\d{1,7})(?:\.(\d{1,2}))?$/.exec(b.amount.trim())
        : null;
    const paise = amount
      ? Number(amount[1]) * 100 + Number((amount[2] ?? "").padEnd(2, "0"))
      : 0;
    const method = paymentMethods.find((method) => method === b.method);
    const paidOn = typeof b.paidOn === "string" ? b.paidOn : "";
    const date = new Date(paidOn + "T00:00:00Z");
    if (
      !paise ||
      !method ||
      !/^20\d\d-\d\d-\d\d$/.test(paidOn) ||
      !Number.isFinite(+date) ||
      date.toISOString().slice(0, 10) !== paidOn ||
      paidOn > today ||
      typeof b.termId !== "string" ||
      !/^[a-f0-9-]{36}$/i.test(b.termId)
    ) {
      return error(
        "Enter an amount, a payment method and a valid payment date through today.",
      );
    }
    await db
      .prepare(
        `
      INSERT INTO payments (id, termId, amountPaise, method, paidOn, recordedBy, recordedAt)
      SELECT ?, t.id, ?, ?, ?, ?, ? FROM terms t
      JOIN members m ON m.id=t.member AND m.role='member' AND m.archivedAt IS NULL
      WHERE t.id=? AND t.member=?
        AND ? <= ${termPriceSql("t")} - COALESCE((SELECT SUM(existing.amountPaise) FROM payments existing WHERE existing.termId=t.id),0)
      ON CONFLICT(id) DO NOTHING
    `,
      )
      .bind(
        b.key,
        paise,
        method,
        paidOn,
        actor.user.userId,
        now.toISOString(),
        b.termId,
        id,
        paise,
      )
      .run();
    const payment = await db
      .prepare(
        `
      SELECT p.id FROM payments p JOIN terms t ON t.id=p.termId
      WHERE p.id=? AND t.id=? AND t.member=? AND p.amountPaise=? AND p.method=? AND p.paidOn=?
    `,
      )
      .bind(b.key, b.termId, id, paise, method, paidOn)
      .first();
    return payment
      ? reply({ ...payment, welcome: await sendWelcomeIfEligible(db, id, b.termId) })
      : error("Payment exceeds the remaining agreed balance, or the subscription is unavailable.", 409);
  }
  if (b.action === "term") {
    const member = await db.prepare("SELECT role,archivedAt FROM members WHERE id=?").bind(id).first<{ role: string; archivedAt: string | null }>();
    if (member?.archivedAt) return error("Restore this member before adding a subscription.", 409);
    if (member?.role !== "member") return error("This role has free access without a subscription.", 409);
    const plan = plans.find((p) => p.id === b.plan);
    if (
      !plan || plan.id === "early-12" ||
      typeof b.start !== "string" ||
      !/^20\d\d-\d\d-\d\d$/.test(b.start)
    )
      return error("Choose a plan and start date.");
    const startDate = new Date(b.start + "T00:00:00Z");
    if (
      !Number.isFinite(+startDate) ||
      startDate.toISOString().slice(0, 10) !== b.start
    )
      return error("Invalid start date.");
    const end = endOfTerm(b.start, plan.months);
    await db
      .prepare(
        `INSERT INTO terms(id,member,plan,start,"end",listPricePaise)
      SELECT ?,id,?,?,?,? FROM members WHERE id=? AND role='member' AND archivedAt IS NULL AND NOT EXISTS
      (SELECT 1 FROM terms WHERE member=? AND start<? AND "end">?) ON CONFLICT DO NOTHING`,
      )
      .bind(b.key, plan.id, b.start, end, newTermPricePaise(plan.id, today), id, id, end, b.start)
      .run();
    const row = await db
      .prepare(
        "SELECT id FROM terms WHERE id=? AND member=? AND plan=? AND start=?",
      )
      .bind(b.key, id, plan.id, b.start)
      .first();
    return row
      ? reply(row)
      : error(
          "This period overlaps an existing subscription or the member no longer exists.",
          409,
        );
  }
  const source = b.action === "scan" ? "simulated" : "manual";
  // Decide and persist in one statement so an access change cannot race the log.
  await db
    .prepare(
      `INSERT INTO entries(id,readerId,name,source,decision,at,day)
    SELECT ?,?,coalesce(m.name,'Unknown ID'),?,CASE WHEN m.id IS NULL THEN 'Unknown ID'
      WHEN m.archivedAt IS NOT NULL THEN 'Archived'
      WHEN m.paused=1 THEN 'Paused'
      WHEN m.role IN ('owner','trainer','employee') THEN
        CASE WHEN ?='simulated' AND m.fingerprintEnrolled=0 THEN 'Fingerprint not enrolled' ELSE 'Granted' END
      WHEN EXISTS(SELECT 1 FROM terms t WHERE t.member=m.id AND t.start<=? AND t."end">?
        AND (t.fingerprintAccessApprovedAt IS NOT NULL OR COALESCE((SELECT SUM(p.amountPaise) FROM payments p WHERE p.termId=t.id),0)>=${termPriceSql("t")})) THEN
        CASE WHEN ?='simulated' AND m.fingerprintEnrolled=0 THEN 'Fingerprint not enrolled' ELSE 'Granted' END
      WHEN EXISTS(SELECT 1 FROM terms t WHERE t.member=m.id AND t.start<=? AND t."end">?) THEN 'Payment due'
      WHEN EXISTS(SELECT 1 FROM terms WHERE member=m.id AND start>?) THEN 'Scheduled'
      WHEN EXISTS(SELECT 1 FROM terms WHERE member=m.id) THEN 'Expired'
      ELSE 'No subscription' END,?,? FROM (SELECT 1) AS one LEFT JOIN members m ON m.id=? ON CONFLICT DO NOTHING`,
    )
    .bind(b.key, id, source, source, today, today, source, today, today, today, now.toISOString(), today, id)
    .run();
  const event = await db
    .prepare("SELECT * FROM entries WHERE id=? AND readerId=? AND source=?")
    .bind(b.key, id, source)
    .first();
  return event ? reply(event) : error("Conflicting request ID.", 409);
}
