import { getDb } from "../db/gateway";
import { shiftDay } from "./gym";
import { monthlyExpenseFields, type MonthlyFinanceInputs } from "./monthly-finance";

export async function getMonthlyFinanceReport(month: string, today: string) {
  const firstDay = `${month}-01`;
  const start = new Date(`${firstDay}T00:00:00Z`);
  const nextMonth = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1)).toISOString().slice(0, 10);
  const end = month === today.slice(0, 7) ? shiftDay(today, 1) : nextMonth;
  const row = await getDb().prepare(`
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
  `).bind(firstDay, end, firstDay, end, firstDay, end, month).first<
    Partial<MonthlyFinanceInputs> & {
      membershipPaise: number | string;
      proteinPaise: number | string;
      supplierPaymentsPaise: number | string;
    }
  >();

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
  const incomePaise = membershipPaise + proteinPaise + amounts.pt_paise;
  const expensesPaise = monthlyExpenseFields.reduce((sum, [key]) => sum + amounts[key], supplierPaymentsPaise);
  return { amounts, membershipPaise, proteinPaise, supplierPaymentsPaise, incomePaise, expensesPaise, netPaise: incomePaise - expensesPaise };
}
