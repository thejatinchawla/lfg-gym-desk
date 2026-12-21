import DeskApp from "./desk";
import { requireGymUser } from "./gym-auth";

import { getDeskActor } from "./staff-auth";
import { getSupplementActor } from "../lib/supplements";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";
export default async function Page() {
  await requireGymUser();
  const actor = await getDeskActor();
  if (!actor) {
    if ((await getSupplementActor())?.role === "supplier") redirect("/supplements");
    return (
      <main className="content">
        <h1>Gym Desk access required</h1>
        <p>Ask the gym owner to enable your staff account.</p>
      </main>
    );
  }
  return <DeskApp role={actor.role} />;
}
