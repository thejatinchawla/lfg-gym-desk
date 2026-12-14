import { env } from "cloudflare:workers";
import { getChatGPTUser } from "./chatgpt-auth";
import type { Role } from "../lib/staff";
import { getDb } from "../db/gateway";

export async function getDeskActor() {
  const user = await getChatGPTUser();
  if (!user || !env.SUPABASE_GATEWAY_URL || !env.SUPABASE_GATEWAY_TOKEN || !env.GYM_OWNER_EMAIL) return null;

  const email = user.email.trim().toLowerCase();
  if (email === env.GYM_OWNER_EMAIL.trim().toLowerCase()) {
    return { user, role: "owner" as Role };
  }
  const staff = await getDb().prepare(
    "SELECT role FROM staff WHERE email=? AND enabled=1",
  )
    .bind(email)
    .first<{ role: Role }>();
  if (staff?.role !== "front_desk" && staff?.role !== "finance") return null;
  return { user, role: staff.role };
}
