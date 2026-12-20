import { getDeskActor } from "../../staff-auth";
import { getDb } from "../../../db/gateway";

export const dynamic = "force-dynamic";

const reply = (body: unknown, status = 200) => Response.json(body, {
  status,
  headers: { "Cache-Control": "private, no-store" },
});

async function authorized() {
  const actor = await getDeskActor();
  return actor?.role === "owner" || actor?.role === "front_desk" ? actor : null;
}

export async function POST(request: Request) {
  const actor = await authorized();
  if (!actor) return reply({ error: "Front desk access required." }, 403);
  if (!process.env.K30_BRIDGE_TOKEN || process.env.K30_BRIDGE_TOKEN.length < 32 || !process.env.K30_DEVICE_SERIAL)
    return reply({ error: "K30 door bridge is not configured." }, 503);
  if (request.headers.get("origin") !== new URL(request.url).origin ||
      !request.headers.get("content-type")?.startsWith("application/json"))
    return reply({ error: "Invalid request origin or content type." }, 403);
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body) ||
      Object.keys(body).length !== 1 || !("action" in body) || body.action !== "unlock")
    return reply({ error: "Invalid door request." }, 400);
  const now = new Date();
  const id = crypto.randomUUID();
  const expires = new Date(now.getTime() + 30_000).toISOString();
  const created = await getDb().prepare(`
    INSERT INTO door_unlocks (id, serial, requestedBy, requestedAt, expiresAt, status)
    SELECT ?, ?, ?, ?, ?, 'pending'
    WHERE NOT EXISTS (
      SELECT 1 FROM door_unlocks WHERE serial=? AND requestedAt>?
    ) RETURNING id
  `).bind(id, process.env.K30_DEVICE_SERIAL, actor.user.email, now.toISOString(), expires,
    process.env.K30_DEVICE_SERIAL, new Date(now.getTime() - 5_000).toISOString())
    .first<{ id: string }>();
  if (!created) return reply({ error: "Door was requested moments ago. Wait a few seconds." }, 429);
  return reply({ id, status: "pending" }, 202);
}

export async function GET(request: Request) {
  if (!await authorized()) return reply({ error: "Front desk access required." }, 403);
  const id = new URL(request.url).searchParams.get("id");
  if (!id || !/^[a-f0-9-]{36}$/i.test(id)) return reply({ error: "Invalid request ID." }, 400);
  const row = await getDb().prepare(`
    SELECT status, expiresAt, completedAt FROM door_unlocks WHERE id=? AND serial=?
  `).bind(id, process.env.K30_DEVICE_SERIAL ?? "").first<{
    status: string; expiresAt: string; completedAt: string | null;
  }>();
  if (!row) return reply({ error: "Door request not found." }, 404);
  const status = row.status === "pending" && row.expiresAt < new Date().toISOString()
    ? "expired" : row.status === "processing" && row.expiresAt < new Date().toISOString()
      ? "unknown" : row.status;
  return reply({ status, completedAt: row.completedAt });
}
