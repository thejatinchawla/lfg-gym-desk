export const plans = [
  ...[1, 3, 6, 12].flatMap((months, i) => [
    {
      id: "weights-" + months,
      name: "Weights",
      months,
      price: [1000, 3000, 4000, 6000][i],
    },
    {
      id: "cardio-" + months,
      name: "Weights + cardio",
      months,
      price: [1200, 3300, 4500, 6500][i],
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
  paused: number;
};
export type Term = {
  id: string;
  member: number;
  plan: string;
  start: string;
  end: string;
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
export type Desk = {
  members: Member[];
  terms: Term[];
  entries: Entry[];
  payments: Payment[];
  today: string;
};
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
export function membership(member: Member, terms: Term[], day: string) {
  if (member.paused) return "Paused";
  const own = terms.filter((t) => t.member === member.id);
  if (own.some((t) => t.start <= day && day < t.end)) return "Active";
  if (own.some((t) => t.start > day)) return "Scheduled";
  return own.length ? "Expired" : "No subscription";
}
export const memberCode = (id: number) => "LFG-" + String(id).padStart(4, "0");
export const dateLabel = (day: string) =>
  new Date(day + "T12:00:00Z").toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });
