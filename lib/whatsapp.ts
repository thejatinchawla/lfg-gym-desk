import { type GymDatabase } from "../db/gateway";
import { termPriceSql } from "./gym";

export type WelcomeResult = "sent" | "failed" | "skipped" | "unconfigured";
export type BirthdayResult = { sent: number; failed: number; skipped: number; unconfigured: number };

function whatsappNumber(phone: string) {
  const digits = phone.replace(/\D/g, "");
  if (/^[6-9]\d{9}$/.test(digits)) return `91${digits}`;
  if (/^91[6-9]\d{9}$/.test(digits)) return digits;
  return null;
}

export function welcomeConfigured() {
  return Boolean(process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID &&
    process.env.WHATSAPP_TEMPLATE_NAME && process.env.WHATSAPP_API_VERSION);
}

export async function sendOwnerWelcomeTest(db: GymDatabase): Promise<WelcomeResult> {
  if (!welcomeConfigured()) return "unconfigured";
  const owner = await db.prepare("SELECT name,phone FROM members WHERE id=1 AND role='owner' AND archivedAt IS NULL")
    .first<{ name: string; phone: string }>();
  const to = owner && whatsappNumber(owner.phone);
  if (!owner || !to) return "skipped";

  const claimed = await db.prepare(`
    INSERT INTO whatsapp_tests (member,status,attemptedAt) VALUES (1,'sending',?)
    ON CONFLICT(member) DO NOTHING RETURNING member
  `).bind(new Date().toISOString()).first();
  if (!claimed) return "skipped";

  try {
    const providerId = await sendTemplate(to, owner.name, process.env.WHATSAPP_TEMPLATE_NAME!,
      process.env.WHATSAPP_TEMPLATE_LANGUAGE || "en_US");
    await db.prepare("UPDATE whatsapp_tests SET status='sent',sentAt=?,providerId=?,error=NULL WHERE member=1")
      .bind(new Date().toISOString(), providerId).run();
    return "sent";
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : "Unknown WhatsApp error";
    console.error("Test WhatsApp failed:", message);
    await db.prepare("UPDATE whatsapp_tests SET status='failed',error=? WHERE member=1")
      .bind(message.slice(0, 500)).run();
    return "failed";
  }
}

async function sendTemplate(to: string, name: string, templateName: string, language: string) {
  const response = await fetch(`https://graph.facebook.com/${encodeURIComponent(process.env.WHATSAPP_API_VERSION!)}/${encodeURIComponent(process.env.WHATSAPP_PHONE_NUMBER_ID!)}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      messaging_product: "whatsapp", to, type: "template",
      template: {
        name: templateName,
        language: { code: language },
        components: [{ type: "body", parameters: [{ type: "text", text: name }] }],
      },
    }),
    signal: AbortSignal.timeout(10000),
  });
  const body = await response.json() as { messages?: { id?: string }[]; error?: { message?: string } };
  if (!response.ok || !body.messages?.[0]?.id)
    throw new Error(body.error?.message || `WhatsApp API returned ${response.status}`);
  return body.messages[0].id;
}

export async function sendBirthdayWishes(db: GymDatabase, day: string): Promise<BirthdayResult> {
  const result: BirthdayResult = { sent: 0, failed: 0, skipped: 0, unconfigured: 0 };
  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const version = process.env.WHATSAPP_API_VERSION;
  const template = process.env.WHATSAPP_BIRTHDAY_TEMPLATE_NAME;
  if (!token || !phoneNumberId || !version || !template) {
    result.unconfigured = 1;
    return result;
  }

  const candidates = await db.prepare(`
    SELECT id,name,phone FROM members
    WHERE role='member' AND archivedAt IS NULL AND birthdayOptIn=1
      AND birthDate IS NOT NULL AND birthDate<=? AND substr(birthDate,6,5)=?
    ORDER BY id
  `).bind(day, day.slice(5)).all<{ id: number; name: string; phone: string }>();

  // A claim is permanent for the birthday year: an ambiguous provider timeout cannot cause a second wish.
  for (const member of candidates.results) {
    const to = whatsappNumber(member.phone);
    if (!to) { result.skipped++; continue; }
    const claimed = await db.prepare(`
      INSERT INTO whatsapp_birthdays (member,birthdayYear,status,attemptedAt)
      VALUES (?,?,'sending',?) ON CONFLICT(member,birthdayYear) DO NOTHING RETURNING member
    `).bind(member.id, Number(day.slice(0, 4)), new Date().toISOString()).first();
    if (!claimed) { result.skipped++; continue; }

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
            language: { code: process.env.WHATSAPP_BIRTHDAY_TEMPLATE_LANGUAGE || "en_US" },
            components: [{ type: "body", parameters: [{ type: "text", text: member.name }] }],
          },
        }),
        signal: AbortSignal.timeout(10000),
      });
      const body = await response.json() as { messages?: { id?: string }[]; error?: { message?: string } };
      if (!response.ok || !body.messages?.[0]?.id)
        throw new Error(body.error?.message || `WhatsApp API returned ${response.status}`);
      await db.prepare("UPDATE whatsapp_birthdays SET status='sent',sentAt=?,providerId=?,error=NULL WHERE member=? AND birthdayYear=?")
        .bind(new Date().toISOString(), body.messages[0].id, member.id, Number(day.slice(0, 4))).run();
      result.sent++;
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Unknown WhatsApp error";
      console.error("Birthday WhatsApp failed:", message);
      await db.prepare("UPDATE whatsapp_birthdays SET status='failed',error=? WHERE member=? AND birthdayYear=?")
        .bind(message.slice(0, 500), member.id, Number(day.slice(0, 4))).run();
      result.failed++;
    }
  }
  return result;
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
    const providerId = await sendTemplate(to, eligible.name, template, process.env.WHATSAPP_TEMPLATE_LANGUAGE || "en_US");
    await db.prepare("UPDATE whatsapp_welcomes SET status='sent',sentAt=?,providerId=?,error=NULL WHERE member=?")
      .bind(new Date().toISOString(), providerId, memberId).run();
    return "sent";
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : "Unknown WhatsApp error";
    console.error("Welcome WhatsApp failed:", message);
    await db.prepare("UPDATE whatsapp_welcomes SET status='failed',error=? WHERE member=?")
      .bind(message.slice(0, 500), memberId).run();
    return "failed";
  }
}
