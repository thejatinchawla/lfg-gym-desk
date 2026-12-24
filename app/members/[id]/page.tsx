import { notFound } from "next/navigation";
import DeskApp from "../../desk";
import { requireGymUser } from "../../gym-auth";
import { getDeskActor } from "../../staff-auth";

export const dynamic = "force-dynamic";

export default async function MemberPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ setup?: string; term?: string }> }) {
  await requireGymUser();
  const actor = await getDeskActor();
  if (!actor) return <main className="content"><h1>LFG Fitness access required</h1></main>;
  const { id: rawId } = await params;
  const id = Number(rawId);
  if (!/^\d+$/.test(rawId) || !Number.isSafeInteger(id) || id < 1 || id > 2147483647) notFound();
  const { setup, term } = await searchParams;
  const initialTermId = term && /^[a-f0-9-]{36}$/i.test(term) ? term : undefined;
  const initialAction = setup === "payment" && actor.role !== "front_desk" && initialTermId ? setup
    : setup === "delete" && actor.role === "owner" ? setup
    : actor.role !== "finance" && (setup === "edit" || setup === "term" || setup === "enroll") ? setup
    : undefined;
  return <DeskApp role={actor.role} memberPageId={id} initialAction={initialAction} initialTermId={initialTermId} />;
}
