import { env } from "cloudflare:workers";
import { getDeskActor } from "../../staff-auth";
import { gymDay, plans, endOfTerm, paymentMethods } from "../../../lib/gym";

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
  if (!actor) return error("Gym Desk access required.", 403);
  const db = env.DB!;
  const [members, terms, entries, payments] = await db.batch([
    db.prepare(
      actor.role === "finance"
        ? "SELECT id,name,'' AS phone,paused FROM members ORDER BY name COLLATE NOCASE"
        : "SELECT id,name,phone,paused FROM members ORDER BY name COLLATE NOCASE",
    ),
    db.prepare("SELECT * FROM terms ORDER BY start DESC, id"),
    db.prepare(
      actor.role === "finance"
        ? "SELECT * FROM entries WHERE 0"
        : "SELECT * FROM entries ORDER BY at DESC, rowid DESC",
    ),
    db.prepare(
      actor.role === "front_desk"
        ? "SELECT id, termId, amountPaise, method, paidOn FROM payments WHERE 0"
        : "SELECT id, termId, amountPaise, method, paidOn FROM payments ORDER BY paidOn DESC, recordedAt DESC",
    ),
  ]);
  return reply({
    members: members.results,
    terms: terms.results,
    entries: entries.results,
    payments: payments.results,
    today: gymDay(),
  });
}

export async function POST(request: Request) {
  const actor = await getDeskActor();
  if (!actor) return error("Gym Desk access required.", 403);
  const origin = request.headers.get("origin");
  if (
    (origin && origin !== new URL(request.url).origin) ||
    !request.headers.get("content-type")?.startsWith("application/json")
  )
    return error("Invalid request origin or content type.", 403);
  const raw = await request.json().catch(() => null);
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    return error("Expected a form submission.");
  const db = env.DB!;
  const b = raw as Record<string, unknown>;
  if (
    (actor.role === "front_desk" && b.action === "payment") ||
    (actor.role === "finance" && b.action !== "payment")
  ) {
    return error("Your role cannot perform this action.", 403);
  }
  const id = Number(b.member);
  if (
    b.action !== "create" &&
    (!Number.isSafeInteger(id) || id < 1 || id > 2147483647)
  )
    return error("Enter a valid numeric reader ID.");
  if (b.action === "create" || b.action === "edit") {
    const name = typeof b.name === "string" ? b.name.trim() : "";
    const phone = typeof b.phone === "string" ? b.phone.trim() : "";
    if (
      !name ||
      name.length > 80 ||
      phone.length > 24 ||
      (phone && !/^[+\d() -]{6,24}$/.test(phone))
    )
      return error(
        "Enter a member name and a valid phone number, or leave phone blank.",
      );
    if (
      b.action === "create" &&
      (typeof b.key !== "string" || !/^[a-f0-9-]{36}$/i.test(b.key))
    )
      return error("Invalid request ID.");
    const row =
      b.action === "create"
        ? await db
            .prepare(
              "INSERT INTO members (name,phone,createKey) VALUES (?,?,?) ON CONFLICT(createKey) DO UPDATE SET createKey=excluded.createKey RETURNING id",
            )
            .bind(name, phone, b.key)
            .first()
        : await db
            .prepare(
              "UPDATE members SET name=?, phone=? WHERE id=? RETURNING id",
            )
            .bind(name, phone, id)
            .first();
    return row ? reply(row) : error("Member not found.", 404);
  }
  if (b.action === "pause" && typeof b.paused === "boolean") {
    const row = await db
      .prepare("UPDATE members SET paused=? WHERE id=? RETURNING id")
      .bind(Number(b.paused), id)
      .first();
    return row ? reply(row) : error("Member not found.", 404);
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
      SELECT ?, id, ?, ?, ?, ?, ? FROM terms WHERE id=? AND member=?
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
      ? reply(payment)
      : error("Subscription not found or conflicting payment record.", 409);
  }
  if (b.action === "term") {
    const plan = plans.find((p) => p.id === b.plan);
    if (
      !plan ||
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
        `INSERT OR IGNORE INTO terms(id,member,plan,start,end)
      SELECT ?,id,?,?,? FROM members WHERE id=? AND NOT EXISTS
      (SELECT 1 FROM terms WHERE member=? AND start<? AND end>?)`,
      )
      .bind(b.key, plan.id, b.start, end, id, id, end, b.start)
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
      `INSERT OR IGNORE INTO entries(id,readerId,name,source,decision,at,day)
    SELECT ?,?,coalesce(m.name,'Unknown ID'),?,CASE WHEN m.id IS NULL THEN 'Unknown ID'
      WHEN m.paused=1 THEN 'Paused'
      WHEN EXISTS(SELECT 1 FROM terms WHERE member=m.id AND start<=? AND end>?) THEN 'Granted'
      WHEN EXISTS(SELECT 1 FROM terms WHERE member=m.id AND start>?) THEN 'Scheduled'
      WHEN EXISTS(SELECT 1 FROM terms WHERE member=m.id) THEN 'Expired'
      ELSE 'No subscription' END,?,? FROM (SELECT 1) LEFT JOIN members m ON m.id=?`,
    )
    .bind(b.key, id, source, today, today, today, now.toISOString(), today, id)
    .run();
  const event = await db
    .prepare("SELECT * FROM entries WHERE id=? AND readerId=? AND source=?")
    .bind(b.key, id, source)
    .first();
  return event ? reply(event) : error("Conflicting request ID.", 409);
}
