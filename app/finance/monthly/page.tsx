import Link from "next/link";
import { redirect } from "next/navigation";
import { gymDay } from "../../../lib/gym";
import { monthlyExpenseFields, validFinanceMonth } from "../../../lib/monthly-finance";
import { getMonthlyFinanceReport } from "../../../lib/monthly-finance-report";
import { requireGymUser } from "../../gym-auth";
import { getDeskActor } from "../../staff-auth";
import MonthlyFinanceForm from "./monthly-finance-form";
import PersonalTrainingPayments from "./personal-training-payments";

const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
const rupees = (paise: number) => money.format(paise / 100);
const monthFormat = new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });

export default async function MonthlyFinancePage({ searchParams }: { searchParams: Promise<{ month?: string | string[] }> }) {
  await requireGymUser();
  if ((await getDeskActor())?.role !== "owner") redirect("/");
  const today = gymDay();
  const currentMonth = today.slice(0, 7);
  const requested = (await searchParams).month;
  const month = validFinanceMonth(requested, today) ? requested : currentMonth;
  const monthLabel = monthFormat.format(new Date(`${month}-01T00:00:00Z`));
  const report = await getMonthlyFinanceReport(month, today);

  return (
    <main className="content monthly-finance">
      <Link href="/?tab=finance">← Back to Finance</Link>
      <header className="monthly-finance-header">
        <div><h1>Monthly finances</h1><p>{monthLabel}{month === currentMonth ? " · Month to date" : ""}</p></div>
        <form method="get" className="monthly-finance-month">
          <label htmlFor="report-month">Report month</label>
          <div><input id="report-month" type="month" name="month" min="2000-01" max={currentMonth}
            pattern="20[0-9]{2}-(0[1-9]|1[0-2])" placeholder="YYYY-MM" defaultValue={month} required />
            <button type="submit">View month</button></div>
        </form>
      </header>

      <div className="monthly-finance-summary">
        <div className="stat"><span>Total income</span><strong>{rupees(report.incomePaise)}</strong></div>
        <div className="stat"><span>Total expenses</span><strong>{rupees(report.expensesPaise)}</strong></div>
        <div className={`stat monthly-finance-net${report.netPaise < 0 ? " deficit" : ""}`}>
          <span>{report.netPaise < 0 ? "Shortfall after listed expenses" : "Balance after listed expenses"}</span>
          <strong>{rupees(report.netPaise)}</strong>
        </div>
      </div>

      <div className="monthly-finance-breakdown">
        <section className="card pad">
          <h2>Income</h2>
          <dl>
            <div><dt>Membership payments received</dt><dd>{rupees(report.membershipPaise)}</dd></div>
            <div><dt>Personal training payments</dt><dd>{rupees(report.trainingPaymentsPaise)}</dd></div>
            {report.amounts.pt_paise > 0 && <div><dt>Previously entered personal training total</dt><dd>{rupees(report.amounts.pt_paise)}</dd></div>}
            <div><dt>Protein and supplement sales</dt><dd>{rupees(report.proteinPaise)}</dd></div>
          </dl>
        </section>
        <section className="card pad">
          <h2>Expenses</h2>
          {!report.amounts.revision && <p>No manual expenses have been entered for this month.</p>}
          <dl>
            {monthlyExpenseFields.map(([name, label]) => <div key={name}><dt>{label}</dt><dd>{rupees(report.amounts[name])}</dd></div>)}
            <div><dt>Protein supplier payments</dt><dd>{rupees(report.supplierPaymentsPaise)}</dd></div>
          </dl>
          <small>Supplier payments come from Supplements and count on the date paid.</small>
        </section>
      </div>

      <PersonalTrainingPayments key={month} month={month} firstDay={report.firstDay} lastDay={report.lastDay}
        today={today} requestId={crypto.randomUUID()} payments={report.trainingPayments} />
      <MonthlyFinanceForm key={`expenses-${month}`} month={month} amounts={report.amounts} />
    </main>
  );
}
