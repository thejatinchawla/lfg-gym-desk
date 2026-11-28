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
  paused: integer().notNull().default(0),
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
