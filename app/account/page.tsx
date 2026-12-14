import { requireGymUser } from "../gym-auth";
import AccountSettings from "./settings";

export const dynamic = "force-dynamic";

export default async function AccountPage() {
  const user = await requireGymUser();
  return <AccountSettings email={user.email} />;
}
