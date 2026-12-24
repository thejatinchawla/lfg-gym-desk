import { getDb } from "../db/gateway";
import { membership, plans, shiftDay, termPricePaise, type Member, type Term } from "./gym";
import { monthlyFinanceDateRange } from "./monthly-finance";
import { getMonthlyFinanceReport } from "./monthly-finance-report";

type AttendanceCount = { day: string | null; visits: string | number; people: string | number };
type PaidTerm = Term & { paid: string | number };
type ProductSales = { name: string; units: string | number; revenue: string | number; commission: string | number };
type StockSummary = { units: string | number; retail: string | number; low: string | number };

export async function getOwnerAnalytics(month: string, today: string) {
  const db = getDb();
  const { firstDay, lastDay, end } = monthlyFinanceDateRange(month, today);
  const [finance, [members, terms, attendance, productSales, stock]] = await Promise.all([
    getMonthlyFinanceReport(month, today),
    db.batch([
      db.prepare("SELECT id,role,paused,archivedat FROM members WHERE role='member' AND archivedat IS NULL"),
      db.prepare(`SELECT t.*, COALESCE(sum(p.amountpaise),0) AS paid FROM terms t
        JOIN members m ON m.id=t.member AND m.role='member' AND m.archivedat IS NULL
        LEFT JOIN payments p ON p.termid=t.id GROUP BY t.id ORDER BY t.start DESC,t.id`),
      db.prepare(`SELECT day,count(*) AS visits,count(DISTINCT readerid) AS people FROM entries
        WHERE day>=? AND day<? AND ((source='k30' AND decision='Recorded') OR (source='manual' AND decision='Granted'))
        GROUP BY GROUPING SETS ((day), ())`).bind(firstDay, end),
      db.prepare(`SELECT p.name,sum(s.quantity) AS units,sum(s.quantity::bigint*s.sellunitpaise) AS revenue,
        sum(s.quantity::bigint*(s.sellunitpaise-s.supplierunitpaise)) AS commission
        FROM supplement_sales s JOIN supplement_products p ON p.id=s.product
        WHERE s.soldon>=? AND s.soldon<? AND s.kind='sale' AND s.voidedat IS NULL
        GROUP BY p.id,p.name ORDER BY revenue DESC, p.name, p.id`).bind(firstDay, end),
      db.prepare(`SELECT COALESCE(sum(units),0) AS units, COALESCE(sum(units*price),0) AS retail,
          count(*) FILTER (WHERE active=1 AND units<=3) AS low
        FROM (SELECT p.active,p.sellpricepaise AS price,
          COALESCE((SELECT sum(delta) FROM supplement_stock_movements WHERE product=p.id),0)
          - COALESCE((SELECT sum(quantity) FROM supplement_sales WHERE product=p.id AND voidedat IS NULL),0) AS units
          FROM supplement_products p) inventory`),
    ]),
  ]);

  const memberRows = members.results as Pick<Member, "id" | "role" | "paused" | "archivedAt">[];
  const termRows = terms.results as PaidTerm[];
  const byMember = new Map<number, PaidTerm[]>();
  for (const term of termRows) {
    const group = byMember.get(term.member) ?? [];
    group.push(term);
    byMember.set(term.member, group);
  }
  const planLengths = new Map([1, 3, 6, 12].map((months) => [months, 0]));
  const monthsByPlan = new Map(plans.map((plan) => [plan.id, plan.months]));
  let activeMembers = 0;
  let expiring = 0;
  let pendingMembers = 0;
  let pendingPaise = 0;
  const expiryLimit = shiftDay(today, 7);
  for (const member of memberRows) {
    const own = byMember.get(member.id) ?? [];
    const paidIds = own.filter((term) => Number(term.paid) >= termPricePaise(term)).map((term) => term.id);
    if (membership(member, own, [], today, paidIds) === "Active") {
      activeMembers++;
      const current = own.find((term) => term.start <= today && today < term.end && paidIds.includes(term.id));
      if (current) {
        const months = monthsByPlan.get(current.plan);
        if (months) planLengths.set(months, (planLengths.get(months) ?? 0) + 1);
        const renewed = own.some((term) => term.start === current.end && paidIds.includes(term.id));
        if (current.end <= expiryLimit && !renewed) expiring++;
      }
    }
    const outstanding = own.reduce((sum, term) => {
      const balance = termPricePaise(term) - Number(term.paid);
      return sum + (Number.isFinite(balance) ? Math.max(0, balance) : 0);
    }, 0);
    if (outstanding > 0) pendingMembers++;
    pendingPaise += outstanding;
  }

  const attendanceRows = attendance.results as AttendanceCount[];
  const attendanceTotal = attendanceRows.find((row) => row.day === null);
  const visitsByDay = new Map(attendanceRows.map((row) => [row.day, Number(row.visits)]));
  const dailyVisits = Array.from({ length: Number(lastDay.slice(-2)) }, (_, index) => {
    const day = shiftDay(firstDay, index);
    return { day, visits: visitsByDay.get(day) ?? 0 };
  });
  const sales = productSales.results as ProductSales[];
  const inventory = stock.results[0] as StockSummary;
  return {
    finance,
    membership: { total: memberRows.length, activeMembers, expiring, pendingMembers, pendingPaise, plans: [...planLengths] },
    attendance: { total: Number(attendanceTotal?.visits ?? 0), unique: Number(attendanceTotal?.people ?? 0), dailyVisits },
    supplements: {
      unitsSold: sales.reduce((sum, row) => sum + Number(row.units), 0),
      commission: sales.reduce((sum, row) => sum + Number(row.commission), 0),
      top: sales.slice(0, 5).map((row) => ({ name: row.name, units: Number(row.units), revenue: Number(row.revenue) })),
      stockUnits: Number(inventory.units), stockRetail: Number(inventory.retail), lowStock: Number(inventory.low),
    },
  };
}
