import { env } from "cloudflare:workers";
import { getChatGPTUser } from "./chatgpt-auth";
import type { Role } from "../lib/staff";

export async function getDeskActor() {
  const user = await getChatGPTUser();
  if (!user || !env.DB || !env.GYM_OWNER_EMAIL) return null;

  const email = user.email.trim().toLowerCase();
  if (email === env.GYM_OWNER_EMAIL.trim().toLowerCase()) {
    return { user, role: "owner" as Role };
  }
  const staff = await env.DB.prepare(
    "SELECT role FROM staff WHERE email=? AND enabled=1",
  )
    .bind(email)
    .first<{ role: Role }>();
  if (staff?.role !== "front_desk" && staff?.role !== "finance") return null;
  return { user, role: staff.role };
}
