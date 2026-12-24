import { getDeskActor } from "../../../../staff-auth";
import { getDb } from "../../../../../db/gateway";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const actor = await getDeskActor();
  if (!actor || actor.role === "finance") return Response.json({ error: "Member management access required." }, { status: 403 });
  const { id: raw } = await context.params;
  const id = Number(raw);
  if (!/^\d+$/.test(raw) || !Number.isSafeInteger(id) || id < 1 || id > 2147483647)
    return Response.json({ error: "Invalid reader ID." }, { status: 400 });
  const member = await getDb().prepare(
    "SELECT m.id, m.fingerprintEnrolled, m.fingerprintCheckedAt, EXISTS(SELECT 1 FROM k30_pending_deletions WHERE readerId=m.id) AS fingerprintResetPending FROM members m WHERE m.id=? AND (?='owner' OR m.role='member')",
  ).bind(id, actor.role).first<{ id: number; fingerprintEnrolled: number; fingerprintCheckedAt: string | null; fingerprintResetPending: boolean | number }>();
  return member
    ? Response.json(member, { headers: { "Cache-Control": "private, no-store" } })
    : Response.json({ error: "Member not found." }, { status: 404 });
}
