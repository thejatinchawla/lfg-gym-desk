"use client";

import { useActionState, useState } from "react";
import { dateLabel } from "../../../lib/gym";
import { personalTrainingMethods, type PersonalTrainingPayment } from "../../../lib/monthly-finance";
import { savePersonalTrainingPayment, voidPersonalTrainingPayment } from "./actions";
import PaginatedRows from "../../paginated-rows";

const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });

function RemoveTrainingPayment({ id }: { id: string }) {
  const [state, remove, pending] = useActionState(() => voidPersonalTrainingPayment(id), { error: undefined as string | undefined });
  return (
    <form action={remove} onSubmit={(event) => {
      if (!window.confirm("Void this personal training payment? It will be excluded from monthly income.")) event.preventDefault();
    }}>
      <button className="plain" type="submit" disabled={pending}>{pending ? "Voiding…" : "Void payment"}</button>
      {state.error && <small role="alert">{state.error}</small>}
    </form>
  );
}

export default function PersonalTrainingPayments({ month, firstDay, lastDay, today, requestId, payments }: {
  month: string;
  firstDay: string;
  lastDay: string;
  today: string;
  requestId: string;
  payments: PersonalTrainingPayment[];
}) {
  const defaultDate = month === today.slice(0, 7) ? today : "";
  const initial = { clientName: "", amount: "", paidOn: defaultDate, method: "" };
  const [fields, setFields] = useState(initial);
  const [state, save, pending] = useActionState(async (previous: Awaited<ReturnType<typeof savePersonalTrainingPayment>>, form: FormData) => {
    const result = await savePersonalTrainingPayment(previous, form);
    if (result.saved) setFields(initial);
    return result;
  }, { requestId });

  return (
    <section className="card pad monthly-training" aria-labelledby="monthly-training-title">
      <h2 id="monthly-training-title">Personal training payments</h2>
      <p>Record payments when received. To enter a payment for a different month, select that month above.</p>
      <form action={save} aria-busy={pending}>
        <input type="hidden" name="month" value={month} />
        <input type="hidden" name="requestId" value={state.requestId} />
        <div className="monthly-finance-fields">
          <label>Client name<input name="clientName" value={fields.clientName} onChange={(event) => setFields({ ...fields, clientName: event.target.value })}
            maxLength={80} required disabled={pending} /></label>
          <label>Amount received (₹)<input name="amount" type="number" inputMode="decimal" min="0.01" max="9999999.99"
            step="0.01" value={fields.amount} onChange={(event) => setFields({ ...fields, amount: event.target.value })} required disabled={pending} /></label>
          <label>Date paid<input name="paidOn" type="date" min={firstDay} max={lastDay} value={fields.paidOn}
            onChange={(event) => setFields({ ...fields, paidOn: event.target.value })} required disabled={pending} /></label>
          <label>Payment method<select name="method" value={fields.method} onChange={(event) => setFields({ ...fields, method: event.target.value })} required disabled={pending}>
            <option value="">Choose method</option>
            {personalTrainingMethods.map((method) => <option key={method}>{method}</option>)}
          </select></label>
        </div>
        {state.error && !pending && <p className="notice error" role="alert">{state.error}</p>}
        {state.saved && !pending && <p className="notice" role="status">Personal training payment recorded.</p>}
        <button className="primary" type="submit" disabled={pending}>{pending ? "Recording…" : "Record payment"}</button>
      </form>
      {payments.length > 0 ? <PaginatedRows rows={payments} label="Personal training payments pages">{(pageRows) => <div className="scroll monthly-training-history">
        <table aria-label="Personal training payment history">
          <thead><tr><th>Client</th><th>Amount</th><th>Paid on</th><th>Method</th><th>Status</th></tr></thead>
          <tbody>{pageRows.map((payment) => <tr key={payment.id}>
            <td>{payment.client_name}</td>
            <td>{money.format(payment.amountPaise / 100)}</td>
            <td>{dateLabel(payment.paidOn)}</td>
            <td>{payment.method}</td>
            <td>{payment.voidedAt ? "Voided" : <RemoveTrainingPayment id={payment.id} />}</td>
          </tr>)}</tbody>
        </table>
      </div>}</PaginatedRows> : <p className="monthly-training-history">No personal training payments recorded for this month.</p>}
    </section>
  );
}
