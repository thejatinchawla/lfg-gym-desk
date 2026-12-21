import { getDeskActor } from "../../staff-auth";
import { getDb } from "../../../db/gateway";
import { sendOwnerWelcomeTest, welcomeConfigured } from "../../../lib/whatsapp";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store" };

export async function GET() {
  if ((await getDeskActor())?.role !== "owner")
    return Response.json({ error: "Owner access required." }, { status: 403, headers });
  const db = getDb();
  const owner = await db.prepare("SELECT id FROM members WHERE id=1 AND role='owner' AND archivedAt IS NULL AND phone<>''").first();
  const attempt = await db.prepare("SELECT status,attemptedAt,sentAt,error FROM whatsapp_tests WHERE member=1")
    .first<{ status: string; attemptedAt: string; sentAt: string | null; error: string | null }>();
  return Response.json({ configured: welcomeConfigured(), ownerReady: Boolean(owner), attempt }, { headers });
}

export async function POST(request: Request) {
  if ((await getDeskActor())?.role !== "owner")
    return Response.json({ error: "Owner access required." }, { status: 403, headers });
  const origin = request.headers.get("origin");
  if ((origin && origin !== new URL(request.url).origin) ||
      !request.headers.get("content-type")?.startsWith("application/json"))
    return Response.json({ error: "Invalid request origin or content type." }, { status: 403, headers });
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body) || (body as Record<string, unknown>).member !== 1)
    return Response.json({ error: "Only LFG-001 can receive this test." }, { status: 400, headers });
  const result = await sendOwnerWelcomeTest(getDb());
  return Response.json({ result }, { status: result === "sent" ? 200 : 409, headers });
}
