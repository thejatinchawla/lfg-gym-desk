import { getGymUser } from "./gym-auth";
import type { Role } from "../lib/staff";
import { getDb } from "../db/gateway";

export async function getDeskActor() {
  const user = await getGymUser();
  if (!user || !process.env.SUPABASE_GATEWAY_URL || !process.env.SUPABASE_GATEWAY_TOKEN || !process.env.GYM_OWNER_EMAIL) return null;

  const email = user.email.trim().toLowerCase();
  if (email === process.env.GYM_OWNER_EMAIL.trim().toLowerCase()) {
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
