export const plans = [
  ...[1, 3, 6, 12].flatMap((months, i) => [
    {
      id: "weights-" + months,
      name: "Weights",
      months,
      price: [1000, 2800, 4000, 6000][i],
    },
    {
      id: "cardio-" + months,
      name: "Weights + cardio",
      months,
      price: [1200, 3200, 4500, 6500][i],
    },
  ]),
  {
    id: "early-12",
    name: "Early bird · weights + cardio",
    months: 12,
    price: 6000,
  },
];
export type Member = {
  id: number;
  name: string;
  phone: string;
  birthDate: string | null;
  whatsappOptIn: number;
  birthdayOptIn: number;
  role: MemberRole;
  paused: number;
  archivedAt: string | null;
  fingerprintEnrolled: number;
  fingerprintCheckedAt: string | null;
  fingerprintResetPending?: boolean | number;
  photoUpdatedAt: string | null;
};
export const memberRoles = ["member", "owner", "trainer", "employee"] as const;
export type MemberRole = (typeof memberRoles)[number];
export const memberRoleLabels: Record<MemberRole, string> = {
  member: "Member",
  owner: "Owner",
  trainer: "Trainer",
  employee: "Staff / employee",
};
export const feeExempt = (role: MemberRole) =>
  role === "owner" || role === "trainer" || role === "employee";
export type Term = {
  id: string;
  member: number;
  plan: string;
  start: string;
  end: string;
  listPricePaise: number | null;
  agreedPricePaise: number | null;
  fingerprintAccessApprovedAt: string | null;
  fingerprintAccessApprovedBy: string | null;
};
export type Entry = {
  id: string;
  readerId: number;
  name: string;
  source: "manual" | "simulated" | "k30";
  decision: string;
  at: string;
  day: string;
};
export const paymentMethods = [
  "Cash",
  "UPI",
  "Bank transfer",
  "Card",
  "Other",
  "Unknown",
] as const;
export type Payment = {
  id: string;
  termId: string;
  amountPaise: number;
  method: string;
  paidOn: string;
};
export type DeviceSync = {
  state: "current" | "pending" | "failed" | "unseen" | "disabled";
  confirmedAt: string | null;
};
export type Desk = {
  members: Member[];
  terms: Term[];
  entries: Entry[];
  payments: Payment[];
  paidByTerm: Record<string, number>;
  paidTermIds: string[];
  deviceSync: Record<number, DeviceSync>;
  today: string;
};
export const planPricePaise = (planId: string) =>
  (plans.find((plan) => plan.id === planId)?.price ?? Infinity) * 100;
export const newTermPricePaise = (planId: string, saleDay: string) =>
  planId === "cardio-12" && saleDay >= "2026-12-01" && saleDay <= "2026-12-31"
    ? 600000
    : planPricePaise(planId);
export const termListPricePaise = (term: Term) =>
  term.listPricePaise ?? planPricePaise(term.plan);
export const termPricePaise = (term: Term) =>
  term.agreedPricePaise ?? termListPricePaise(term);
export const paidPaise = (termId: string, payments: Payment[]) =>
  payments.filter((payment) => payment.termId === termId)
    .reduce((total, payment) => total + payment.amountPaise, 0);
export const termPaid = (term: Term, payments: Payment[]) =>
  paidPaise(term.id, payments) >= termPricePaise(term);
export const termSettled = (term: Term, payments: Payment[], paidTermIds: string[]) =>
  paidTermIds.includes(term.id) || termPaid(term, payments);
// Plan IDs and prices are static application constants, not request data.
export const planPriceSql = (column: string) =>
  `CASE ${column} ${plans.map((plan) => `WHEN '${plan.id}' THEN ${plan.price * 100}`).join(" ")} ELSE 9223372036854775807 END`;
export const termPriceSql = (alias: string) =>
  `COALESCE(${alias}.agreedPricePaise, ${alias}.listPricePaise, ${planPriceSql(`${alias}.plan`)})`;
export const termListPriceSql = (alias: string) =>
  `COALESCE(${alias}.listPricePaise, ${planPriceSql(`${alias}.plan`)})`;
export const gymDay = (now = new Date()) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
export function shiftDay(day: string, offset: number) {
  const date = new Date(day + "T00:00:00Z");
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}
// A month starting on the 31st covers the whole shorter final month.
export function endOfTerm(start: string, months: number) {
  const date = new Date(start + "T00:00:00Z");
  const target = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1),
  );
  const last = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
  ).getUTCDate();
  target.setUTCDate(Math.min(date.getUTCDate(), last + 1));
  return target.toISOString().slice(0, 10);
}
export function membership(member: Pick<Member, "id" | "role" | "paused" | "archivedAt">, terms: Term[], payments: Payment[], day: string, paidTermIds: string[] = []) {
  if (member.archivedAt) return "Archived";
  if (member.paused) return "Paused";
  if (feeExempt(member.role)) return "Free access";
  const own = terms.filter((t) => t.member === member.id);
  const active = own.filter((t) => t.start <= day && day < t.end);
  if (active.some((term) => termSettled(term, payments, paidTermIds))) return "Active";
  if (active.length) return "Payment due";
  if (own.some((t) => t.start > day)) return "Scheduled";
  return own.length ? "Expired" : "No subscription";
}
export const memberCode = (id: number) => "LFG-" + String(id).padStart(3, "0");
export const dateLabel = (day: string) =>
  new Date(day + "T12:00:00Z").toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });
