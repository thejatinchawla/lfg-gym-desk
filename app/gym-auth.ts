import { redirect } from "next/navigation";
import { serverAuth } from "../lib/supabase-server";

export type GymUser = {
  userId: string;
  displayName: string;
  email: string;
};

export async function getGymUser(): Promise<GymUser | null> {
  const auth = await serverAuth();
  const { data: { user }, error } = await auth.auth.getUser();
  if (error || !user?.email) return null;
  return {
    userId: user.id,
    displayName: user.user_metadata?.full_name || user.email,
    email: user.email,
  };
}

export async function requireGymUser() {
  const user = await getGymUser();
  if (!user) redirect("/login");
  return user;
}
