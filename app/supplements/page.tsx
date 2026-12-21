import { requireGymUser } from "../gym-auth";
import { getSupplementActor, getSupplementDesk } from "../../lib/supplements";
import SupplementsClient from "./supplements-client";

export const dynamic = "force-dynamic";

export default async function SupplementsPage() {
  await requireGymUser();
  const actor = await getSupplementActor();
  if (!actor) return <main className="content"><h1>Supplement access required</h1><p>Ask the gym owner for access.</p></main>;
  return <SupplementsClient initial={await getSupplementDesk(actor)} />;
}
