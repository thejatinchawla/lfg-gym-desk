"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "../../../db/gateway";
import { gymDay } from "../../../lib/gym";
import { monthlyFinanceFields, parseMonthlyFinanceAmount, validFinanceMonth } from "../../../lib/monthly-finance";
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

  const values: number[] = [];
  for (const [name, label] of monthlyFinanceFields) {
    const amount = parseMonthlyFinanceAmount(form.get(name));
    if (amount === null) return { error: `${label} must be a positive rupee amount or zero, with up to two decimal places.` };
    values.push(amount);
  }

  const columns = monthlyFinanceFields.map(([name]) => name);
  const newRevision = crypto.randomUUID();
  try {
    const db = getDb();
    const saved = revision
      ? await db.prepare(`UPDATE monthly_finances SET ${columns.map((column) => `${column}=?`).join(", ")}, revision=?
          WHERE month=? AND revision=? RETURNING revision`).bind(...values, newRevision, month, revision).first()
      : await db.prepare(`INSERT INTO monthly_finances (month, ${columns.join(", ")}, revision)
          VALUES (?, ${columns.map(() => "?").join(", ")}, ?) ON CONFLICT (month) DO NOTHING RETURNING revision`)
          .bind(month, ...values, newRevision).first();
    if (!saved) return { error: "This month was updated elsewhere. Reload the report before saving again." };
  } catch (error) {
    console.error("Could not save monthly finance report:", error);
    return { error: "Could not save these amounts. Try again." };
  }

  revalidatePath("/finance/monthly");
  return { saved: true };
}
