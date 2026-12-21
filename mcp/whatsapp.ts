import { McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import * as z from "zod4";
import { resolve } from "node:path";
import { getDb } from "../db/gateway";
import { gymDay } from "../lib/gym";
import {
  sendBirthdayWishes,
  sendOwnerWelcomeTest,
  sendWelcomeIfEligible,
  welcomeConfigured,
} from "../lib/whatsapp";

// The MCP process runs on the owner's computer. Keep credentials in the ignored
// .env.local file; never pass them through tool arguments or tool results.
try {
  process.loadEnvFile(resolve(import.meta.dirname, "../.env.local"));
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
}

const server = new McpServer(
  { name: "lfg-whatsapp", version: "1.0.0" },
  { instructions: "Controls only LFG Gym Desk's existing WhatsApp welcome, birthday, and owner test workflows. Read status before sending. Send tools may contact real members and should be called only when the owner explicitly asks. Never infer member consent or retry a claimed send. The app's database records are the source of truth; Meta acceptance does not prove delivery." },
);

function result(value: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(value) }] };
}

function failure(error: unknown) {
  return {
    content: [{ type: "text" as const, text: error instanceof Error ? error.message : String(error) }],
    isError: true,
  };
}

async function guarded<T>(run: () => Promise<T>) {
  try {
    return result(await run());
  } catch (error) {
    return failure(error);
  }
}

server.registerTool("whatsapp_status", {
  description: "Check which LFG WhatsApp workflows are configured and count recorded send attempts. Does not expose secrets or send messages.",
  inputSchema: z.object({}),
}, () => guarded(async () => {
  const db = getDb();
  const counts = await db.prepare(`
    SELECT
      (SELECT count(*)::integer FROM whatsapp_welcomes) AS welcomes,
      (SELECT count(*)::integer FROM whatsapp_birthdays) AS birthdays,
      (SELECT count(*)::integer FROM whatsapp_tests) AS "ownerTests",
      (SELECT count(*)::integer FROM members WHERE whatsappOptIn=1 AND archivedAt IS NULL) AS "welcomeConsents",
      (SELECT count(*)::integer FROM members WHERE birthdayOptIn=1 AND archivedAt IS NULL) AS "birthdayConsents"
  `).first<Record<string, number>>();
  return {
    welcomeConfigured: welcomeConfigured(),
    birthdayConfigured: Boolean(process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID &&
      process.env.WHATSAPP_API_VERSION && process.env.WHATSAPP_BIRTHDAY_TEMPLATE_NAME),
    todayIndia: gymDay(),
    counts,
  };
}));

server.registerTool("list_whatsapp_members", {
  description: "List current members and their welcome and birthday consent, birth date, and recorded welcome status. No send occurs.",
  inputSchema: z.object({ limit: z.number().int().min(1).max(100).default(50) }),
}, ({ limit }) => guarded(async () => {
  const rows = await getDb().prepare(`
    SELECT m.id,m.name,m.phone,m.birthDate,m.whatsappOptIn,m.birthdayOptIn,
      (SELECT id FROM terms WHERE member=m.id ORDER BY start,id LIMIT 1) AS "firstTermId",
      w.status AS "welcomeStatus",w.attemptedAt AS "welcomeAttemptedAt"
    FROM members m LEFT JOIN whatsapp_welcomes w ON w.member=m.id
    WHERE m.archivedAt IS NULL ORDER BY m.id LIMIT ?
  `).bind(limit).all();
  return rows.results;
}));

server.registerTool("list_whatsapp_attempts", {
  description: "List recent LFG WhatsApp welcome, birthday, and owner test attempts with their stored status and provider response. No send occurs.",
  inputSchema: z.object({ limit: z.number().int().min(1).max(100).default(30) }),
}, ({ limit }) => guarded(async () => {
  const rows = await getDb().prepare(`
    SELECT 'welcome' AS kind,w.member,m.name,w.status,w.attemptedAt,w.sentAt,w.providerId,w.error
      FROM whatsapp_welcomes w JOIN members m ON m.id=w.member
    UNION ALL
    SELECT 'birthday',b.member,m.name,b.status,b.attemptedAt,b.sentAt,b.providerId,b.error
      FROM whatsapp_birthdays b JOIN members m ON m.id=b.member
    UNION ALL
    SELECT 'owner_test',t.member,m.name,t.status,t.attemptedAt,t.sentAt,t.providerId,t.error
      FROM whatsapp_tests t JOIN members m ON m.id=t.member
    ORDER BY attemptedAt DESC LIMIT ?
  `).bind(limit).all();
  return rows.results;
}));

server.registerTool("set_whatsapp_consent", {
  description: "Record a member's explicit agreement or withdrawal for welcome or birthday messages. Requires confirmation that the member gave this choice. Does not send a message or alter their phone or birth date.",
  inputSchema: z.object({
    memberId: z.number().int().positive(),
    kind: z.enum(["welcome", "birthday"]),
    enabled: z.boolean(),
    confirmedByMember: z.literal(true),
  }),
}, ({ memberId, kind, enabled }) => guarded(async () => {
  const db = getDb();
  const member = await db.prepare("SELECT id,phone,birthDate,archivedAt FROM members WHERE id=?")
    .bind(memberId).first<{ id: number; phone: string; birthDate: string | null; archivedAt: string | null }>();
  if (!member || member.archivedAt) throw new Error("Current member not found.");
  if (enabled && !/^(?:\+?91)?[6-9]\d{9}$/.test(member.phone.replace(/[() -]/g, "")))
    throw new Error("A valid Indian mobile number is required before enabling WhatsApp consent.");
  if (enabled && kind === "birthday" && !member.birthDate)
    throw new Error("A birth date is required before enabling birthday consent.");
  const column = kind === "welcome" ? "whatsappOptIn" : "birthdayOptIn";
  await db.prepare(`UPDATE members SET ${column}=? WHERE id=?`).bind(Number(enabled), memberId).run();
  return { memberId, kind, enabled };
}));

server.registerTool("send_eligible_welcome", {
  description: "Attempt the approved welcome template for a member's first fully paid subscription. Existing eligibility, consent, and one-time claim rules apply. This can send a real WhatsApp message.",
  inputSchema: z.object({ memberId: z.number().int().positive(), termId: z.string().min(1) }),
}, ({ memberId, termId }) => guarded(async () => ({
  memberId, termId, result: await sendWelcomeIfEligible(getDb(), memberId, termId),
})));

server.registerTool("send_owner_welcome_test", {
  description: "Send the one-time approved welcome test to LFG-001 if configured and not already claimed. This can send a real WhatsApp message.",
  inputSchema: z.object({}),
}, () => guarded(async () => ({ result: await sendOwnerWelcomeTest(getDb()) })));

server.registerTool("send_birthday_wishes_today", {
  description: "Run today's India-time birthday workflow for all eligible, consenting members. One claim per member per year prevents duplicate sends. This can send real WhatsApp messages.",
  inputSchema: z.object({}),
}, () => guarded(async () => {
  const day = gymDay();
  return { day, ...await sendBirthdayWishes(getDb(), day) };
}));

void serveStdio(() => server);
