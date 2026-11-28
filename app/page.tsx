import DeskApp from "./desk";
import { requireChatGPTUser } from "./chatgpt-auth";

import { getDeskActor } from "./staff-auth";

export const dynamic = "force-dynamic";
export default async function Page() {
  await requireChatGPTUser("/");
  const actor = await getDeskActor();
  if (!actor)
    return (
      <main className="content">
        <h1>Gym Desk access required</h1>
        <p>Ask the gym owner to enable your staff account.</p>
      </main>
    );
  return <DeskApp role={actor.role} />;
}
