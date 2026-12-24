export const personalTrainingField = ["pt_paise", "Personal training received"] as const;

export const monthlyExpenseFields = [
  ["rent_paise", "Rent"],
  ["electricity_paise", "Electricity bill"],
  ["trainer_paise", "Trainer salaries"],
  ["housekeeping_paise", "Housekeeping salaries"],
  ["maintenance_paise", "Equipment maintenance"],
] as const;

export const monthlyFinanceFields = [personalTrainingField, ...monthlyExpenseFields] as const;

export type MonthlyAmounts = Record<(typeof monthlyFinanceFields)[number][0], number>;
export type MonthlyFinanceInputs = MonthlyAmounts & { revision: string };

export function validFinanceMonth(value: unknown, today: string): value is string {
  return typeof value === "string" && /^20\d{2}-(0[1-9]|1[0-2])$/.test(value) && value <= today.slice(0, 7);
}

export function parseMonthlyFinanceAmount(value: FormDataEntryValue | null) {
  if (typeof value !== "string") return null;
  const amount = value.trim();
  if (!amount) return 0;
  if (!/^(?:\d{1,7}(?:\.\d{1,2})?|\.\d{1,2})$/.test(amount)) return null;
  const [rupees, paise = ""] = amount.split(".");
  return Number(rupees) * 100 + Number(paise.padEnd(2, "0"));
}
