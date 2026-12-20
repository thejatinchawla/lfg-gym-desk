import {
  sqliteTable,
  text,
  integer,
  uniqueIndex,
  index,
} from "drizzle-orm/sqlite-core";

export const members = sqliteTable("members", {
  id: integer().primaryKey({ autoIncrement: true }),
  createKey: text().unique(),
  name: text().notNull(),
  phone: text().notNull().default(""),
  role: text().notNull().default("member"),
  paused: integer().notNull().default(0),
  archivedAt: text(),
  fingerprintEnrolled: integer().notNull().default(0),
  fingerprintCheckedAt: text(),
});

export const terms = sqliteTable(
  "terms",
  {
    id: text().primaryKey(),
    member: integer()
      .notNull()
      .references(() => members.id),
    plan: text().notNull(),
    start: text().notNull(),
    end: text().notNull(), // Exclusive, in Asia/Kolkata.
    listPricePaise: integer(), // Price when sold; protects existing subscriptions from future price changes.
    agreedPricePaise: integer(), // Discounted total agreed after payment, if any.
  },
  (t) => [uniqueIndex("term_member_start").on(t.member, t.start)],
);

export const entries = sqliteTable(
  "entries",
  {
    id: text().primaryKey(),
    readerId: integer().notNull(),
    name: text().notNull(),
    source: text().notNull(),
    decision: text().notNull(),
    at: text().notNull(),
    day: text().notNull(),
  },
  (t) => [index("entry_day").on(t.day, t.source)],
);

export const k30Receipts = sqliteTable("k30_receipts", {
  id: text().primaryKey(),
  serial: text().notNull(),
  readerId: integer().notNull(),
  revision: text().notNull(),
  outcome: text().notNull(),
  at: text().notNull(),
});

export const k30PendingDeletions = sqliteTable("k30_pending_deletions", {
  readerId: integer().primaryKey(),
  requestedAt: text().notNull(),
});

export const doorUnlocks = sqliteTable("door_unlocks", {
  id: text().primaryKey(),
  serial: text().notNull(),
  requestedBy: text().notNull(),
  requestedAt: text().notNull(),
  expiresAt: text().notNull(),
  status: text().notNull(),
  completedAt: text(),
}, (t) => [index("door_unlocks_pending").on(t.serial, t.status, t.requestedAt)]);

export const payments = sqliteTable(
  "payments",
  {
    id: text().primaryKey(),
    termId: text()
      .notNull()
      .references(() => terms.id),
    amountPaise: integer().notNull(),
    method: text().notNull(),
    paidOn: text().notNull(),
    recordedBy: text().notNull(),
    recordedAt: text().notNull(),
  },
  (t) => [index("payment_term").on(t.termId)],
);

export const staff = sqliteTable("staff", {
  email: text().primaryKey(),
  name: text().notNull(),
  role: text().notNull(),
  enabled: integer().notNull().default(1),
});
