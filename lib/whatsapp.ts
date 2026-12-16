import { type GymDatabase } from "../db/gateway";
import { termPriceSql } from "./gym";

export type WelcomeResult = "sent" | "failed" | "skipped" | "unconfigured";

function whatsappNumber(phone: string) {
  const digits = phone.replace(/\D/g, "");
  if (/^[6-9]\d{9}$/.test(digits)) return `91${digits}`;
  if (/^91[6-9]\d{9}$/.test(digits)) return digits;
  return null;
}

export async function sendWelcomeIfEligible(db: GymDatabase, memberId: number, termId: string): Promise<WelcomeResult> {
  try {
    return await sendWelcome(db, memberId, termId);
  } catch (cause) {
    console.error("Welcome WhatsApp processing failed:", cause);
    return "failed";
  }
}

async function sendWelcome(db: GymDatabase, memberId: number, termId: string): Promise<WelcomeResult> {
  const eligible = await db.prepare(`
    SELECT m.name, m.phone FROM members m
    WHERE m.id=? AND m.role='member' AND m.archivedAt IS NULL AND m.whatsappOptIn=1
      AND EXISTS (
        SELECT 1 FROM terms t WHERE t.member=m.id AND t.id=?
          AND COALESCE((SELECT SUM(p.amountPaise) FROM payments p WHERE p.termId=t.id),0)>=${termPriceSql("t")}
          AND NOT EXISTS (SELECT 1 FROM terms earlier WHERE earlier.member=m.id AND (earlier.start<t.start OR (earlier.start=t.start AND earlier.id<t.id)))
      )
  `).bind(memberId, termId).first<{ name: string; phone: string }>();
  const to = eligible && whatsappNumber(eligible.phone);
  if (!eligible || !to) return "skipped";
  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const template = process.env.WHATSAPP_TEMPLATE_NAME;
  const version = process.env.WHATSAPP_API_VERSION;
  if (!token || !phoneNumberId || !template || !version) return "unconfigured";

  // The member key prevents a renewal or a repeated payment request from sending twice.
  const claimed = await db.prepare(`
    INSERT INTO whatsapp_welcomes (member,status,attemptedAt) VALUES (?,'sending',?)
    ON CONFLICT(member) DO NOTHING RETURNING member
  `).bind(memberId, new Date().toISOString()).first();
  if (!claimed) return "skipped";

  try {
    const response = await fetch(`https://graph.facebook.com/${encodeURIComponent(version)}/${encodeURIComponent(phoneNumberId)}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to,
        type: "template",
        template: {
          name: template,
          language: { code: process.env.WHATSAPP_TEMPLATE_LANGUAGE || "en_US" },
          components: [{ type: "body", parameters: [{ type: "text", text: eligible.name }] }],
        },
      }),
      signal: AbortSignal.timeout(10000),
    });
    const body = await response.json() as { messages?: { id?: string }[]; error?: { message?: string } };
    if (!response.ok || !body.messages?.[0]?.id) throw new Error(body.error?.message || `WhatsApp API returned ${response.status}`);
    await db.prepare("UPDATE whatsapp_welcomes SET status='sent',sentAt=?,providerId=?,error=NULL WHERE member=?")
      .bind(new Date().toISOString(), body.messages[0].id, memberId).run();
    return "sent";
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : "Unknown WhatsApp error";
    console.error("Welcome WhatsApp failed:", message);
    await db.prepare("UPDATE whatsapp_welcomes SET status='failed',error=? WHERE member=?")
      .bind(message.slice(0, 500), memberId).run();
    return "failed";
  }
}
