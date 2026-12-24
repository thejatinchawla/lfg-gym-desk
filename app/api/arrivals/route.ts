import { getDeskActor } from "../../staff-auth";
import { getDb } from "../../../db/gateway";
import { gymDay, type Entry } from "../../../lib/gym";

export const dynamic = "force-dynamic";

export async function GET() {
  const actor = await getDeskActor();
  if (!actor || actor.role === "finance") {
    return Response.json({ error: "LFG Fitness access required." }, { status: 403 });
  }

  const today = gymDay();
  const { results } = await getDb().prepare(`
    SELECT id, readerId, name, source, decision, at, day
    FROM entries
    WHERE day=? AND ((source='manual' AND decision='Granted')
      OR (source='k30' AND decision='Recorded'))
    ORDER BY at DESC, id DESC LIMIT 8
  `).bind(today).all<Entry>();
  return Response.json({ today, entries: results }, {
    headers: { "Cache-Control": "private, no-store" },
  });
}
