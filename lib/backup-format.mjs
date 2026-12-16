// Parent tables must come before dependent tables when restoring.
export const backupTables = {
  members: ["id", "createKey", "name", "phone", "role", "paused", "archivedAt", "fingerprintEnrolled", "fingerprintCheckedAt"],
  terms: ["id", "member", "plan", "start", "end", "listPricePaise", "agreedPricePaise"],
  member_photos: ["member", "imageBase64", "updatedAt"],
  entries: ["id", "readerId", "name", "source", "decision", "at", "day"],
  k30_receipts: ["id", "serial", "readerId", "revision", "outcome", "at"],
  payments: [
    "id",
    "termId",
    "amountPaise",
    "method",
    "paidOn",
    "recordedBy",
    "recordedAt",
  ],
  staff: ["email", "name", "role", "enabled"],
  k30_pending_deletions: ["readerId", "requestedAt"],
};
export const backupVersion = 6;
