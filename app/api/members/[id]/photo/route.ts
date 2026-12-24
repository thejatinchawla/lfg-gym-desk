import { getDeskActor } from "../../../../staff-auth";
import { getDb } from "../../../../../db/gateway";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const privateHeaders = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
};

async function readerId(context: { params: Promise<{ id: string }> }) {
  const { id: raw } = await context.params;
  const id = Number(raw);
  return /^\d+$/.test(raw) && Number.isSafeInteger(id) && id > 0 && id <= 2147483647 ? id : null;
}

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const actor = await getDeskActor();
  if (!actor || actor.role === "finance") return new Response(null, { status: 403, headers: privateHeaders });
  const id = await readerId(context);
  if (!id) return new Response(null, { status: 404, headers: privateHeaders });
  const photo = await getDb().prepare(actor.role === "owner"
    ? "SELECT imageBase64 FROM member_photos WHERE member=?"
    : "SELECT imageBase64 FROM member_photos WHERE member=? AND EXISTS(SELECT 1 FROM members WHERE id=? AND role='member')",
  ).bind(...(actor.role === "owner" ? [id] : [id, id])).first<{ imageBase64: string }>();
  if (!photo) return new Response(null, { status: 404, headers: privateHeaders });
  return new Response(Buffer.from(photo.imageBase64, "base64"), {
    headers: { ...privateHeaders, "Content-Type": "image/jpeg" },
  });
}

export async function PUT(request: Request, context: { params: Promise<{ id: string }> }) {
  const actor = await getDeskActor();
  if (!actor || actor.role === "finance")
    return Response.json({ error: "Member management access required." }, { status: 403, headers: privateHeaders });
  const origin = request.headers.get("origin");
  if ((origin && origin !== new URL(request.url).origin) || request.headers.get("content-type") !== "image/jpeg")
    return Response.json({ error: "Upload a JPEG photo from LFG Fitness." }, { status: 400, headers: privateHeaders });
  const id = await readerId(context);
  if (!id) return Response.json({ error: "Invalid member ID." }, { status: 400, headers: privateHeaders });
  if (Number(request.headers.get("content-length") ?? 0) > 48000)
    return Response.json({ error: "Photo is too large." }, { status: 413, headers: privateHeaders });
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.length < 100 || bytes.length > 48000 ||
      bytes[0] !== 0xff || bytes[1] !== 0xd8 ||
      bytes.at(-2) !== 0xff || bytes.at(-1) !== 0xd9)
    return Response.json({ error: "Choose a valid photo under 48 KB." }, { status: 400, headers: privateHeaders });
  const updatedAt = new Date().toISOString();
  const saved = await getDb().prepare(`
    INSERT INTO member_photos (member,imageBase64,updatedAt)
    SELECT id,?,? FROM members WHERE id=? AND archivedAt IS NULL AND (?='owner' OR role='member')
    ON CONFLICT(member) DO UPDATE SET imageBase64=excluded.imageBase64,updatedAt=excluded.updatedAt
    RETURNING member
  `).bind(Buffer.from(bytes).toString("base64"), updatedAt, id, actor.role).first();
  return saved
    ? Response.json({ updatedAt }, { headers: privateHeaders })
    : Response.json({ error: "Member not found or archived." }, { status: 404, headers: privateHeaders });
}
