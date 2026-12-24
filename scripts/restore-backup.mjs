import {
  openSync,
  closeSync,
  readFileSync,
  readdirSync,
  rmSync,
} from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { backupTables, backupVersion } from "../lib/backup-format.mjs";

const [source, target] = process.argv.slice(2);
if (!source || !target)
  throw new Error(
    "Usage: node scripts/restore-backup.mjs BACKUP.json NEW-LOCAL.sqlite",
  );

const snapshot = JSON.parse(readFileSync(source, "utf8"));
const version12Tables = Object.fromEntries(Object.entries(backupTables).filter(([name]) => name !== "personal_training_payments"));
const version11Tables = Object.fromEntries(Object.entries(version12Tables).filter(([name]) => name !== "monthly_finances"));
const version10Tables = Object.fromEntries(Object.entries(version11Tables).filter(([name]) => name !== "supplement_supplier_logins"));
version10Tables.terms = version10Tables.terms.filter((column) => !["fingerprintAccessApprovedAt", "fingerprintAccessApprovedBy"].includes(column));
const version7Tables = Object.fromEntries(Object.entries(version10Tables).filter(([name]) => !name.startsWith("supplement_")));
const version8Tables = Object.fromEntries(Object.entries(version10Tables).filter(([name]) => name !== "supplement_product_images"));
const version9Tables = { ...version10Tables, supplement_sales: version10Tables.supplement_sales.filter((column) => !["kind", "recipientType", "recipientName"].includes(column)) };
version8Tables.supplement_sales = version9Tables.supplement_sales;
const version5Terms = ["id", "member", "plan", "start", "end"];
const version5Tables = Object.fromEntries(Object.entries(version7Tables).filter(([name]) => name !== "member_photos"));
version5Tables.terms = snapshot?.tables?.terms?.[0] && Object.hasOwn(snapshot.tables.terms[0], "listPricePaise")
  ? version10Tables.terms
  : snapshot?.tables?.terms?.[0] && Object.hasOwn(snapshot.tables.terms[0], "agreedPricePaise")
    ? [...version5Terms, "agreedPricePaise"]
    : version5Terms;
const legacyTables = Object.fromEntries(Object.entries(version5Tables).filter(([name]) => name !== "k30_pending_deletions"));
const withoutFingerprint = backupTables.members.filter((column) =>
  !["fingerprintEnrolled", "fingerprintCheckedAt"].includes(column),
);
const columnsByTable = snapshot?.version === 1
  ? { ...legacyTables, members: withoutFingerprint.filter((column) => !["role", "archivedAt"].includes(column)) }
  : snapshot?.version === 2
    ? { ...legacyTables, members: withoutFingerprint.filter((column) => column !== "archivedAt") }
    : snapshot?.version === 3
      ? { ...legacyTables, members: withoutFingerprint }
      : snapshot?.version === 4 ? legacyTables
      : snapshot?.version === 5 ? version5Tables
      : snapshot?.version === 7 ? version7Tables
      : snapshot?.version === 8 ? version8Tables
      : snapshot?.version === 9 ? version9Tables
      : snapshot?.version === 10 ? version10Tables
      : snapshot?.version === 11 ? version11Tables
      : snapshot?.version === 12 ? version12Tables : backupTables;
if (
  snapshot?.format !== "lfg-gym-desk" ||
  ![1, 2, 3, 4, 5, 7, 8, 9, 10, 11, 12, backupVersion].includes(snapshot.version) ||
  !Number.isFinite(Date.parse(snapshot.exportedAt)) ||
  !snapshot.tables ||
  Object.keys(snapshot.tables).length !== Object.keys(columnsByTable).length
) {
  throw new Error("Unsupported Gym Desk backup.");
}
for (const [table, columns] of Object.entries(columnsByTable)) {
  const rows = snapshot.tables[table];
  if (
    !Array.isArray(rows) ||
    rows.some(
      (row) =>
        !row ||
        Object.keys(row).length !== columns.length ||
        columns.some(
          (column) =>
            !Object.hasOwn(row, column) ||
            !(
              row[column] === null ||
              typeof row[column] === "string" ||
              Number.isSafeInteger(row[column])
            ),
        ),
    )
  ) {
    throw new Error("Invalid " + table + " rows.");
  }
}
if (
  (snapshot.version >= 2 && snapshot.tables.members.some((row) =>
    !["member", "owner", "trainer", "employee"].includes(row.role),
  )) ||
  (snapshot.version >= 3 && snapshot.tables.members.some((row) =>
    row.archivedAt !== null && (typeof row.archivedAt !== "string" || !Number.isFinite(Date.parse(row.archivedAt))),
  )) ||
  (snapshot.version >= 4 && snapshot.tables.members.some((row) =>
    ![0, 1].includes(row.fingerprintEnrolled) ||
    (row.fingerprintCheckedAt !== null &&
      (typeof row.fingerprintCheckedAt !== "string" || !Number.isFinite(Date.parse(row.fingerprintCheckedAt)))),
  )) ||
  snapshot.tables.staff.some(
    (row) =>
      !["front_desk", "finance"].includes(row.role) ||
      ![0, 1].includes(row.enabled),
  )
) {
  throw new Error("Invalid staff permissions.");
}

// Exclusive creation also protects existing backups and databases.
closeSync(openSync(target, "wx", 0o600));
let db;
try {
  db = new DatabaseSync(target);
  const drizzle = new URL("../drizzle/", import.meta.url);
  for (const migration of readdirSync(drizzle)
    .filter((file) => file.endsWith(".sql"))
    .sort()) {
    db.exec(readFileSync(new URL(migration, drizzle), "utf8"));
  }
  db.exec("BEGIN");
  for (const [table, columns] of Object.entries(columnsByTable)) {
    const insert = db.prepare(
      `INSERT INTO "${table}" (${columns.map((column) => '"' + column + '"').join(",")}) VALUES (${columns.map(() => "?").join(",")})`,
    );
    for (const row of snapshot.tables[table])
      insert.run(...columns.map((column) => row[column]));
  }
  if (
    db.prepare("PRAGMA foreign_key_check").all().length ||
    db.prepare("PRAGMA integrity_check").get().integrity_check !== "ok"
  ) {
    throw new Error("Restored database failed integrity checks.");
  }
  db.exec("COMMIT");
  console.log(
    "Restored local database:",
    Object.fromEntries(
      Object.entries(snapshot.tables).map(([table, rows]) => [
        table,
        rows.length,
      ]),
    ),
  );
} catch (error) {
  db?.close();
  db = undefined;
  rmSync(target, { force: true });
  throw error;
} finally {
  db?.close();
}
