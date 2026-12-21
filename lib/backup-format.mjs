// Parent tables must come before dependent tables when restoring.
export const backupTables = {
  members: ["id", "createKey", "name", "phone", "birthDate", "whatsappOptIn", "birthdayOptIn", "role", "paused", "archivedAt", "fingerprintEnrolled", "fingerprintCheckedAt"],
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
  whatsapp_welcomes: ["member", "status", "attemptedAt", "sentAt", "providerId", "error"],
  whatsapp_birthdays: ["member", "birthdayYear", "status", "attemptedAt", "sentAt", "providerId", "error"],
  whatsapp_tests: ["member", "status", "attemptedAt", "sentAt", "providerId", "error"],
  supplement_suppliers: ["id", "name", "loginEmail", "active"],
  supplement_products: ["id", "supplier", "name", "sku", "sellPricePaise", "supplierPricePaise", "active", "createdAt"],
  supplement_product_images: ["product", "imageBase64", "updatedAt"],
  supplement_stock_movements: ["id", "product", "kind", "delta", "note", "recordedAt", "recordedBy"],
  supplement_sales: ["id", "product", "quantity", "sellUnitPaise", "supplierUnitPaise", "soldOn", "recordedAt", "recordedBy", "voidedAt", "voidReason", "kind", "recipientType", "recipientName"],
  supplement_settlements: ["id", "supplier", "amountPaise", "paidOn", "method", "note", "recordedAt", "recordedBy", "voidedAt", "voidReason"],
};
export const backupVersion = 10;
