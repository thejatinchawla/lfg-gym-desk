import { getDb } from "../db/gateway";
import { monthlyExpenseFields, monthlyFinanceDateRange, type MonthlyFinanceInputs, type PersonalTrainingPayment } from "./monthly-finance";

type MonthlyReportRow = Partial<MonthlyFinanceInputs> & {
  membershipPaise: number | string;
  proteinPaise: number | string;
  supplierPaymentsPaise: number | string;
};

export async function getMonthlyFinanceReport(month: string, today: string) {
  const { firstDay, lastDay, end } = monthlyFinanceDateRange(month, today);
  const db = getDb();
  const [summary, training] = await db.batch([
    db.prepare(`
    SELECT f.*, (
      SELECT COALESCE(sum(amountpaise),0) FROM payments WHERE paidon>=? AND paidon<?
    ) AS "membershipPaise", (
      SELECT COALESCE(sum(quantity::bigint*sellunitpaise),0) FROM supplement_sales
      WHERE soldon>=? AND soldon<? AND kind='sale' AND voidedat IS NULL
    ) AS "proteinPaise", (
      SELECT COALESCE(sum(amountpaise),0) FROM supplement_settlements
      WHERE paidon>=? AND paidon<? AND voidedat IS NULL
    ) AS "supplierPaymentsPaise"
    FROM (SELECT ?::text AS month) selected
    LEFT JOIN monthly_finances f USING (month)
    `).bind(firstDay, end, firstDay, end, firstDay, end, month),
    db.prepare(`SELECT id,client_name,amountpaise,method,paidon,voidedat
      FROM personal_training_payments WHERE paidon>=? AND paidon<?
      ORDER BY paidon DESC,recordedat DESC,id DESC`).bind(firstDay, end),
  ]);
  const row = summary.results[0] as MonthlyReportRow | undefined;
  const trainingPayments = training.results as PersonalTrainingPayment[];

  const amounts: MonthlyFinanceInputs = {
    pt_paise: row?.pt_paise ?? 0,
    rent_paise: row?.rent_paise ?? 0,
    electricity_paise: row?.electricity_paise ?? 0,
    trainer_paise: row?.trainer_paise ?? 0,
    housekeeping_paise: row?.housekeeping_paise ?? 0,
    maintenance_paise: row?.maintenance_paise ?? 0,
    revision: row?.revision ?? "",
  };
  const membershipPaise = Number(row?.membershipPaise ?? 0);
  const proteinPaise = Number(row?.proteinPaise ?? 0);
  const supplierPaymentsPaise = Number(row?.supplierPaymentsPaise ?? 0);
  const trainingPaymentsPaise = trainingPayments.reduce((sum, payment) => sum + (payment.voidedAt ? 0 : payment.amountPaise), 0);
  const incomePaise = membershipPaise + proteinPaise + amounts.pt_paise + trainingPaymentsPaise;
  const expensesPaise = monthlyExpenseFields.reduce((sum, [key]) => sum + amounts[key], supplierPaymentsPaise);
  return {
    firstDay, lastDay, amounts, membershipPaise, proteinPaise, supplierPaymentsPaise,
    trainingPayments, trainingPaymentsPaise, incomePaise, expensesPaise, netPaise: incomePaise - expensesPaise,
  };
}
