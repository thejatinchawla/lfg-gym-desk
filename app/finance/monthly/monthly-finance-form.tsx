"use client";

import { useActionState, useState } from "react";
import { monthlyExpenseFields, monthlyFinanceFields, type MonthlyFinanceInputs } from "../../../lib/monthly-finance";
import { saveMonthlyFinance } from "./actions";

export default function MonthlyFinanceForm({ month, amounts }: { month: string; amounts: MonthlyFinanceInputs }) {
  const [state, save, pending] = useActionState(saveMonthlyFinance, {});
  const [fields, setFields] = useState(() => Object.fromEntries(monthlyFinanceFields.map(([key]) =>
    [key, amounts[key] ? (amounts[key] / 100).toFixed(2) : ""],
  )));
  const [edited, setEdited] = useState(false);
  const hasPreviousTraining = amounts.pt_paise > 0;

  return (
    <form className="card pad monthly-finance-form" action={save} onSubmit={() => setEdited(false)} aria-busy={pending}>
      <h2>Enter monthly amounts</h2>
      <p>Enter the total paid for each expense this month. Blank amounts count as zero.</p>
      {hasPreviousTraining && <p>If you record payments that were already included in your previous personal training total, reduce that total here to avoid counting them twice.</p>}
      <input type="hidden" name="month" value={month} />
      <input type="hidden" name="revision" value={amounts.revision} />
      <div className="monthly-finance-fields">
        {(hasPreviousTraining ? monthlyFinanceFields : monthlyExpenseFields).map(([name, label]) => <label key={name}>
          {label} (₹)
          <input type="number" inputMode="decimal" step="0.01" min="0" max="9999999.99" name={name}
            placeholder="0.00" value={fields[name]} disabled={pending}
            onChange={(event) => { setFields({ ...fields, [name]: event.target.value }); setEdited(true); }} />
        </label>)}
      </div>
      {state.error && !edited && !pending && <p className="notice error" role="alert">{state.error}</p>}
      {state.saved && !edited && !pending && <p className="notice" role="status">Monthly amounts saved.</p>}
      <button className="primary" type="submit" disabled={pending}>{pending ? "Saving…" : "Save monthly amounts"}</button>
    </form>
  );
}
