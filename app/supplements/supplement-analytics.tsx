import { useState } from "react";
import type { SupplementDesk } from "../../lib/supplements";

const monthShort = new Intl.DateTimeFormat("en-IN", { month: "short", timeZone: "UTC" });
const monthLong = new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });
const units = new Intl.NumberFormat("en-IN");
const rupees = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });

export default function SupplementAnalytics({ desk }: { desk: SupplementDesk }) {
  const [metric, setMetric] = useState<"units" | "amount">("units");
  const [selectedMonth, setSelectedMonth] = useState<string>();
  const owner = desk.role === "owner";
  const unitLabel = owner ? "Units sold" : "Units supplied";
  const amountLabel = owner ? "Sales revenue" : "Supplier earnings";
  const metricLabel = metric === "units" ? unitLabel : amountLabel;
  const amounts = desk.role === "owner"
    ? desk.activity.map((row) => metric === "units" ? row.soldUnits : row.revenuePaise)
    : desk.activity.map((row) => metric === "units" ? row.suppliedUnits : row.supplierPaise);
  const high = Math.max(0, ...amounts);
  const chosenIndex = desk.activity.findIndex((row) => row.month === selectedMonth);
  const activeIndex = chosenIndex < 0 ? desk.activity.length - 1 : chosenIndex;
  const activeMonth = desk.activity[activeIndex];
  const format = (value: number) => metric === "units" ? units.format(value) : rupees.format(value / 100);
  const lowStock = desk.products.filter((product) => product.active && product.stock <= 3)
    .sort((a, b) => a.stock - b.stock || a.name.localeCompare(b.name));

  return (
    <section className="supplement-analytics" aria-labelledby="supplement-analytics-title">
      <h2 id="supplement-analytics-title">Analytics</h2>
      <div className="supplement-analytics-grid">
        <section className="card pad supplement-trend" aria-labelledby="supplement-trend-title">
          <div className="supplement-chart-heading">
            <div>
              <h3 id="supplement-trend-title">{owner ? "Sales activity" : "Supply activity"}</h3>
              <p>Current month and previous five months</p>
            </div>
            <div className="supplement-metric-options" role="group" aria-label="Activity metric">
              <button type="button" aria-pressed={metric === "units"} onClick={() => setMetric("units")}>{unitLabel}</button>
              <button type="button" aria-pressed={metric === "amount"} onClick={() => setMetric("amount")}>{amountLabel}</button>
            </div>
          </div>
          {activeMonth && <>
            <div className="supplement-chart-detail" aria-live="polite">
              <strong>{format(amounts[activeIndex])}</strong>
              <span>{metricLabel} · {monthLong.format(new Date(`${activeMonth.month}-01T00:00:00Z`))}</span>
            </div>
            {high > 0 ? <div className="supplement-chart" role="group" aria-label={`${metricLabel} by month`}>
              {desk.activity.map(({ month }, index) => {
                const date = new Date(`${month}-01T00:00:00Z`);
                return <button key={month} type="button" className="supplement-chart-month"
                  aria-label={`${monthLong.format(date)}: ${format(amounts[index])}`}
                  aria-pressed={index === activeIndex} onClick={() => setSelectedMonth(month)}>
                  <span className="supplement-chart-track" aria-hidden="true">
                    <span className="supplement-chart-bar" style={{ height: `${amounts[index] / high * 100}%` }} />
                  </span>
                  <span>{monthShort.format(date)}</span>
                </button>;
              })}
            </div> : <p className="supplement-analytics-empty">No {metricLabel.toLowerCase()} in this period.</p>}
          </>}
        </section>
        <section className="card pad supplement-stock-watch" aria-labelledby="supplement-stock-watch-title">
          <div className="supplement-chart-heading">
            <div><h3 id="supplement-stock-watch-title">Low stock</h3><p>Active products with 3 units or fewer</p></div>
            <strong className="supplement-stock-count">{lowStock.length}</strong>
          </div>
          {lowStock.length > 0 ? <>
            <ul className="supplement-stock-list">
              {lowStock.slice(0, 5).map((product) => <li key={product.id}>
                <span>{product.name}</span>
                <strong className={product.stock === 0 ? "out-of-stock" : undefined}>{product.stock === 0 ? "Out of stock" : `${product.stock} left`}</strong>
              </li>)}
            </ul>
            {lowStock.length > 5 && <small className="muted">{lowStock.length - 5} more in Products and stock</small>}
          </> : <p className="supplement-analytics-empty">{desk.products.some((product) => product.active) ? "No active products are low on stock." : "No active products to track yet."}</p>}
        </section>
      </div>
    </section>
  );
}
