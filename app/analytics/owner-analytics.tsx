import Link from "next/link";
import { ArrowUpRight, CalendarDays, IndianRupee, Users, Wallet } from "lucide-react";
import { dateLabel, gymDay } from "../../lib/gym";
import { monthlyExpenseFields, validFinanceMonth } from "../../lib/monthly-finance";
import { getOwnerAnalytics } from "../../lib/owner-analytics";
import AttendanceChart from "./attendance-chart";

const currency = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 0, maximumFractionDigits: 2 });
const money = (paise: number) => currency.format(paise / 100);
const count = (value: number) => value.toLocaleString("en-IN");
const monthLabel = new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });

function Breakdown({ rows }: { rows: [string, number][] }) {
  return <dl className="analytics-breakdown">
    {rows.map(([label, amount]) => <div key={label}><dt>{label}</dt><dd>{money(amount)}</dd></div>)}
  </dl>;
}

export default async function OwnerAnalytics({ requestedMonth }: { requestedMonth?: string | string[] }) {
  const today = gymDay();
  const currentMonth = today.slice(0, 7);
  const month = validFinanceMonth(requestedMonth, today) ? requestedMonth : currentMonth;
  const { finance, membership, attendance, supplements } = await getOwnerAnalytics(month, today);
  const title = monthLabel.format(new Date(`${month}-01T00:00:00Z`));
  const busiest = attendance.dailyVisits.reduce((best, day) => day.visits > best.visits ? day : best, attendance.dailyVisits[0]);
  const income: [string, number][] = [
    ["Membership payments", finance.membershipPaise],
    ["Personal training", finance.trainingPaymentsPaise + finance.amounts.pt_paise],
    ["Protein and supplement sales", finance.proteinPaise],
  ];
  const expenses: [string, number][] = [
    ...monthlyExpenseFields.map(([key, label]): [string, number] => [label, finance.amounts[key]]),
    ["Protein supplier payments", finance.supplierPaymentsPaise],
  ];

  return <div className="owner-analytics">
    <div className="card analytics-period">
      <div><h2>{title}</h2><p>{month === currentMonth ? `Month to date through ${dateLabel(today)}` : "Full month"}</p></div>
      <form action="/" method="get">
        <input type="hidden" name="tab" value="analytics" />
        <label htmlFor="analytics-month">Report month</label>
        <div><input key={month} id="analytics-month" type="month" name="month" defaultValue={month} min="2000-01" max={currentMonth}
          pattern="20[0-9]{2}-(0[1-9]|1[0-2])" placeholder="YYYY-MM" required /><button type="submit">View month</button></div>
      </form>
    </div>

    <div className="analytics-kpis">
      <div className="stat"><IndianRupee aria-hidden="true" /><span>Income received</span><strong>{money(finance.incomePaise)}</strong></div>
      <div className="stat"><Wallet aria-hidden="true" /><span>Expenses paid</span><strong>{money(finance.expensesPaise)}</strong></div>
      <div className={`stat analytics-net${finance.netPaise < 0 ? " deficit" : ""}`}><IndianRupee aria-hidden="true" /><span>Cash balance for period</span><strong>{money(finance.netPaise)}</strong></div>
      <div className="stat"><CalendarDays aria-hidden="true" /><span>Recorded check-ins</span><strong>{count(attendance.total)}</strong></div>
    </div>

    <div className="analytics-grid">
      <section className="card pad">
        <div className="analytics-card-heading"><h2>Cash flow</h2><Link href={`/finance/monthly?month=${month}`}>Monthly report <ArrowUpRight size={15} aria-hidden="true" /></Link></div>
        <div className="analytics-finance-grid">
          <div><h3>Income</h3><Breakdown rows={income} /></div>
          <div><h3>Expenses</h3><Breakdown rows={expenses} /></div>
        </div>
        {!finance.amounts.revision && <p className="analytics-note">Manual expense totals haven’t been entered for this month.</p>}
      </section>

      <section className="card pad">
        <div className="analytics-card-heading"><h2>Attendance</h2><Link href="/?tab=attendance">Check-in history <ArrowUpRight size={15} aria-hidden="true" /></Link></div>
        <div className="analytics-inline-stats">
          <div><strong>{count(attendance.unique)}</strong><span>Unique visitors</span></div>
          <div><strong>{busiest.visits ? count(busiest.visits) : "—"}</strong><span>{busiest.visits ? `Busiest day · ${dateLabel(busiest.day)}` : "Busiest day"}</span></div>
        </div>
        <AttendanceChart key={month} dailyVisits={attendance.dailyVisits} />
      </section>

      <section className="card pad">
        <div className="analytics-card-heading"><h2>Membership today</h2><Link href="/?tab=subscriptions">Subscriptions <ArrowUpRight size={15} aria-hidden="true" /></Link></div>
        <div className="analytics-inline-stats">
          <div><strong>{count(membership.activeMembers)}</strong><span>Active paid memberships</span></div>
          <div><strong>{count(membership.total)}</strong><span>Current member records</span></div>
          <div><strong>{count(membership.expiring)}</strong><span>Ending in the next 7 days without a paid renewal</span></div>
          <div><strong>{money(membership.pendingPaise)}</strong><span>Due across {count(membership.pendingMembers)} members</span></div>
        </div>
        <h3 className="analytics-subheading"><Users size={16} aria-hidden="true" /> Active plan lengths</h3>
        <ul className="analytics-plan-list">{membership.plans.map(([length, total]) => <li key={length}>
          <span>{length === 12 ? "Yearly" : `${length} ${length === 1 ? "month" : "months"}`}</span>
          <div className="analytics-plan-track" aria-hidden="true"><i style={{ width: `${membership.activeMembers ? total / membership.activeMembers * 100 : 0}%` }} /></div>
          <strong>{count(total)}</strong>
        </li>)}</ul>
      </section>

      <section className="card pad">
        <div className="analytics-card-heading"><h2>Supplements</h2><Link href="/supplements">Stock and sales <ArrowUpRight size={15} aria-hidden="true" /></Link></div>
        <div className="analytics-inline-stats">
          <div><strong>{count(supplements.unitsSold)}</strong><span>Units sold this period</span></div>
          <div><strong>{money(supplements.commission)}</strong><span>Sales commission this period</span></div>
          <div><strong>{money(supplements.stockRetail)}</strong><span>Retail value of {count(supplements.stockUnits)} units on hand</span></div>
          <div><strong>{count(supplements.lowStock)}</strong><span>Active products with 3 or fewer units</span></div>
        </div>
        <h3 className="analytics-subheading">Top products by sales revenue</h3>
        {supplements.top.length ? <ol className="analytics-products">{supplements.top.map((product, index) => <li key={index}>
          <span>{product.name}<small>{count(product.units)} sold</small></span><strong>{money(product.revenue)}</strong>
        </li>)}</ol> : <p className="analytics-empty">No supplement sales in this period.</p>}
      </section>
    </div>
  </div>;
}
