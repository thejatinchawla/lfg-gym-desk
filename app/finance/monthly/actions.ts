"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "../../../db/gateway";
import { gymDay } from "../../../lib/gym";
import {
  monthlyExpenseFields, monthlyFinanceDateRange, parseMonthlyFinanceAmount, personalTrainingField,
  personalTrainingMethods, validFinanceMonth,
} from "../../../lib/monthly-finance";
import { getDeskActor } from "../../staff-auth";

export async function saveMonthlyFinance(
  _previous: { error?: string; saved?: boolean },
  form: FormData,
): Promise<{ error?: string; saved?: boolean }> {
  if ((await getDeskActor())?.role !== "owner") return { error: "Owner access required." };
  const month = form.get("month");
  if (!validFinanceMonth(month, gymDay())) return { error: "Choose a current or past month." };
  const revision = form.get("revision");
  if (typeof revision !== "string" || !/^(?:[0-9a-f-]{36})?$/.test(revision)) {
    return { error: "Reload the report and try again." };
  }

  const fields = revision && form.has(personalTrainingField[0]) ? [personalTrainingField, ...monthlyExpenseFields] : monthlyExpenseFields;
  const values: number[] = [];
  for (const [name, label] of fields) {
    const amount = parseMonthlyFinanceAmount(form.get(name));
    if (amount === null) return { error: `${label} must be a positive rupee amount or zero, with up to two decimal places.` };
    values.push(amount);
  }

  const columns = fields.map(([name]) => name);
  const newRevision = crypto.randomUUID();
  try {
    const db = getDb();
    const saved = revision
      ? await db.prepare(`UPDATE monthly_finances SET ${columns.map((column) => `${column}=?`).join(", ")}, revision=?
          WHERE month=? AND revision=? RETURNING revision`).bind(...values, newRevision, month, revision).first()
      : await db.prepare(`INSERT INTO monthly_finances (month, pt_paise, ${monthlyExpenseFields.map(([key]) => key).join(", ")}, revision)
          VALUES (?, 0, ?, ?, ?, ?, ?, ?) ON CONFLICT (month) DO NOTHING RETURNING revision`)
          .bind(month, ...values, newRevision).first();
    if (!saved) return { error: "This month was updated elsewhere. Reload the report before saving again." };
  } catch (error) {
    console.error("Could not save monthly finance report:", error);
    return { error: "Could not save these amounts. Try again." };
  }

  revalidatePath("/finance/monthly");
  return { saved: true };
}

type TrainingPaymentState = { requestId: string; error?: string; saved?: boolean };
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;

export async function savePersonalTrainingPayment(
  previous: TrainingPaymentState,
  form: FormData,
): Promise<TrainingPaymentState> {
  const id = form.get("requestId");
  const requestId = typeof id === "string" && uuid.test(id) ? id : crypto.randomUUID();
  const failure = (error: string) => ({ requestId, error });
  const actor = await getDeskActor();
  if (actor?.role !== "owner") return failure("Owner access required.");
  if (id !== requestId || previous.requestId !== requestId) return failure("Try recording the payment again.");

  const month = form.get("month");
  const today = gymDay();
  if (!validFinanceMonth(month, today)) return failure("Choose a current or past month.");
  const { firstDay, lastDay } = monthlyFinanceDateRange(month, today);
  const paidOn = form.get("paidOn");
  const paidDate = typeof paidOn === "string" ? new Date(`${paidOn}T00:00:00Z`) : null;
  if (typeof paidOn !== "string" || !paidDate || !Number.isFinite(paidDate.getTime()) ||
      paidDate.toISOString().slice(0, 10) !== paidOn || paidOn < firstDay || paidOn > lastDay) {
    return failure("Enter a valid payment date in the selected month.");
  }

  const rawName = form.get("clientName");
  const clientName = typeof rawName === "string" ? rawName.trim() : "";
  if (!clientName || clientName.length > 80) return failure("Enter a client name of up to 80 characters.");
  const amount = parseMonthlyFinanceAmount(form.get("amount"));
  if (!amount) return failure("Enter a payment amount greater than zero.");
  const method = personalTrainingMethods.find((option) => option === form.get("method"));
  if (!method) return failure("Choose a payment method.");

  try {
    const db = getDb();
    const saved = await db.prepare(`INSERT INTO personal_training_payments
      (id,client_name,amountpaise,method,paidon,recordedat,recordedby) VALUES (?,?,?,?,?,?,?)
      ON CONFLICT (id) DO NOTHING RETURNING id`)
      .bind(requestId, clientName, amount, method, paidOn, new Date().toISOString(), actor.user.email).first();
    if (!saved) {
      const existing = await db.prepare(`SELECT id FROM personal_training_payments
        WHERE id=? AND client_name=? AND amountpaise=? AND method=? AND paidon=? AND recordedby=? AND voidedat IS NULL`)
        .bind(requestId, clientName, amount, method, paidOn, actor.user.email).first();
      if (!existing) return { requestId: crypto.randomUUID(), error: "These details were not saved. Check the payment history before trying again." };
    }
  } catch (error) {
    console.error("Could not save personal training payment:", error);
    return failure("Could not record the payment. Try again.");
  }

  revalidatePath("/finance/monthly");
  return { requestId: crypto.randomUUID(), saved: true };
}

export async function voidPersonalTrainingPayment(id: string): Promise<{ error?: string }> {
  if ((await getDeskActor())?.role !== "owner") return { error: "Owner access required." };
  if (typeof id !== "string" || !uuid.test(id)) return { error: "Invalid payment." };
  try {
    const updated = await getDb().prepare(`UPDATE personal_training_payments SET voidedat=?
      WHERE id=? AND voidedat IS NULL RETURNING id`).bind(new Date().toISOString(), id).first();
    if (!updated) return { error: "This payment was already removed or could not be found." };
  } catch (error) {
    console.error("Could not void personal training payment:", error);
    return { error: "Could not remove the payment. Try again." };
  }
  revalidatePath("/finance/monthly");
  return {};
}
