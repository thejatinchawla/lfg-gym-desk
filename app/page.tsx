import DeskApp from "./desk";
import { requireGymUser } from "./gym-auth";

import { getDeskActor } from "./staff-auth";
import { getSupplementActor } from "../lib/supplements";
import { redirect } from "next/navigation";
import { deskTabFromSlug } from "../lib/desk-navigation";

export const dynamic = "force-dynamic";
export default async function Page({ searchParams }: { searchParams: Promise<{ tab?: string | string[] }> }) {
  await requireGymUser();
  const actor = await getDeskActor();
  if (!actor) {
    if ((await getSupplementActor())?.role === "supplier") redirect("/supplements");
    return (
      <main className="content">
        <h1>LFG Fitness access required</h1>
        <p>Ask the gym owner to enable your staff account.</p>
      </main>
    );
  }
  const requested = (await searchParams).tab;
  const tab = deskTabFromSlug(typeof requested === "string" ? requested : undefined);
  const initialTab = actor.role === "finance" ? "Finance"
    : tab === "Finance" || (actor.role === "front_desk" && tab === "Staff & backup") ? "Overview"
    : tab;
  return <DeskApp role={actor.role} initialTab={initialTab} />;
}
