import DeskApp from "./desk";
import { requireGymUser } from "./gym-auth";

import { getDeskActor } from "./staff-auth";
import { getSupplementActor } from "../lib/supplements";
import { redirect } from "next/navigation";
import { deskTabFromSlug } from "../lib/desk-navigation";
import OwnerAnalytics from "./analytics/owner-analytics";

export const dynamic = "force-dynamic";
export default async function Page({ searchParams }: { searchParams: Promise<{ tab?: string | string[]; month?: string | string[] }> }) {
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
  const { tab: requested, month } = await searchParams;
  const tab = deskTabFromSlug(typeof requested === "string" ? requested : undefined);
  const initialTab = actor.role === "finance" ? "Finance"
    : actor.role === "front_desk" && (tab === "Finance" || tab === "Staff & backup" || tab === "Analytics") ? "Overview"
    : tab;
  if (actor.role === "owner" && initialTab === "Analytics") {
    return <DeskApp role="owner" initialTab="Analytics" analytics={<OwnerAnalytics requestedMonth={month} />} />;
  }
  return <DeskApp role={actor.role} initialTab={initialTab} />;
}
