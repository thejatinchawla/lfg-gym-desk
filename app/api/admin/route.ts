import { env } from "cloudflare:workers";
import { z } from "zod";
import { getDeskActor } from "../../staff-auth";
import { backupTables, backupVersion } from "../../../lib/backup-format.mjs";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store" };
const reply = (body: unknown, status = 200) =>
  Response.json(body, { status, headers });
const staffSchema = z
  .object({
    email: z.string().trim().toLowerCase().email().max(254),
    name: z.string().trim().min(1).max(80),
    role: z.enum(["front_desk", "finance"]),
    enabled: z.boolean(),
  })
  .strict();

export async function GET(request: Request) {
  if ((await getDeskActor())?.role !== "owner")
    return reply({ error: "Owner access required." }, 403);
  const db = env.DB!;
  if (new URL(request.url).searchParams.get("download") !== "backup") {
    const staff = await db
      .prepare(
        "SELECT email,name,role,enabled FROM staff ORDER BY name COLLATE NOCASE",
      )
      .all();
    return reply({ staff: staff.results });
  }

  const names = Object.keys(backupTables);
  const results = await db.batch(
    names.map((name) => db.prepare("SELECT * FROM " + name)),
  );
  const tables = Object.fromEntries(
    names.map((name, index) => [name, results[index].results]),
  );
  const exportedAt = new Date().toISOString();
  return Response.json(
    { format: "lfg-gym-desk", version: backupVersion, exportedAt, tables },
    {
      headers: {
        ...headers,
        "Content-Disposition":
          'attachment; filename="lfg-gym-desk-' +
          exportedAt.slice(0, 10) +
          '.json"',
      },
    },
  );
}

export async function POST(request: Request) {
  const actor = await getDeskActor();
  if (actor?.role !== "owner")
    return reply({ error: "Owner access required." }, 403);
  const origin = request.headers.get("origin");
  if (
    (origin && origin !== new URL(request.url).origin) ||
    !request.headers.get("content-type")?.startsWith("application/json")
  ) {
    return reply({ error: "Invalid request origin or content type." }, 403);
  }
  const parsed = staffSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return reply(
      { error: "Enter a name, a valid email and a staff role." },
      400,
    );
  const { email, name, role, enabled } = parsed.data;
  if (email === actor.user.email.trim().toLowerCase())
    return reply({ error: "The owner's access is managed separately." }, 400);
  await env
    .DB!.prepare(
      `
    INSERT INTO staff (email,name,role,enabled) VALUES (?,?,?,?)
    ON CONFLICT(email) DO UPDATE SET name=excluded.name, role=excluded.role, enabled=excluded.enabled
  `,
    )
    .bind(email, name, role, Number(enabled))
    .run();
  return reply({ saved: true });
}
