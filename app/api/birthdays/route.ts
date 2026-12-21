import { getDb } from "../../../db/gateway";
import { gymDay } from "../../../lib/gym";
import { sendBirthdayWishes } from "../../../lib/whatsapp";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`)
    return Response.json({ error: "Unauthorized" }, { status: 401 });

  const day = gymDay();
  const result = await sendBirthdayWishes(getDb(), day);
  return Response.json({ day, ...result }, {
    status: result.unconfigured ? 503 : 200,
    headers: { "Cache-Control": "private, no-store" },
  });
}
