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
if (
  snapshot?.format !== "lfg-gym-desk" ||
  snapshot.version !== backupVersion ||
  !Number.isFinite(Date.parse(snapshot.exportedAt)) ||
  !snapshot.tables ||
  Object.keys(snapshot.tables).length !== Object.keys(backupTables).length
) {
  throw new Error("Unsupported Gym Desk backup.");
}
for (const [table, columns] of Object.entries(backupTables)) {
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
  for (const [table, columns] of Object.entries(backupTables)) {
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
