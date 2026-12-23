
type Result<T> = { results: T[]; meta: { changes: number } };

async function broadcastChanges(accessChanged: boolean) {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!base || !key) return;
  const messages: { topic: string; event: string; payload: Record<string, unknown> }[] = [
    { topic: "gym-desk-ui", event: "changed", payload: {} },
  ];
  if (accessChanged && process.env.K30_BRIDGE_TOKEN) {
    const at = new Date().toISOString();
    const secret = await crypto.subtle.importKey(
      "raw", new TextEncoder().encode(process.env.K30_BRIDGE_TOKEN),
      { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
    );
    const bytes = new Uint8Array(await crypto.subtle.sign("HMAC", secret, new TextEncoder().encode(at)));
    const signature = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
    messages.push({ topic: "gym-desk-k30", event: "changed", payload: { at, signature } });
  }
  const response = await fetch(`${base.replace(/\/$/, "")}/realtime/v1/api/broadcast`, {
    method: "POST",
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messages }),
  });
  if (!response.ok) throw new Error(`Realtime broadcast failed (${response.status}).`);
}

const columnNames: Record<string, string> = {
  createkey: "createKey",
  archivedat: "archivedAt",
  fingerprintenrolled: "fingerprintEnrolled",
  fingerprintcheckedat: "fingerprintCheckedAt",
  fingerprintresetpending: "fingerprintResetPending",
  readerid: "readerId",
  requestedat: "requestedAt",
  termid: "termId",
  amountpaise: "amountPaise",
  paidon: "paidOn",
  recordedby: "recordedBy",
  recordedat: "recordedAt",
  paidpaise: "paidPaise",
  agreedpricepaise: "agreedPricePaise",
  listpricepaise: "listPricePaise",
  fingerprintaccessapprovedat: "fingerprintAccessApprovedAt",
  fingerprintaccessapprovedby: "fingerprintAccessApprovedBy",
  photoupdatedat: "photoUpdatedAt",
  imagebase64: "imageBase64",
  whatsappoptin: "whatsappOptIn",
  birthdayoptin: "birthdayOptIn",
  birthdate: "birthDate",
  birthdayyear: "birthdayYear",
  attemptedat: "attemptedAt",
  sentat: "sentAt",
  providerid: "providerId",
  updatedat: "updatedAt",
  loginemail: "loginEmail",
  sellpricepaise: "sellPricePaise",
  supplierpricepaise: "supplierPricePaise",
  sellunitpaise: "sellUnitPaise",
  supplierunitpaise: "supplierUnitPaise",
  soldon: "soldOn",
  voidedat: "voidedAt",
  voidreason: "voidReason",
  recipienttype: "recipientType",
  recipientname: "recipientName",
};

function convertRow(row: Record<string, unknown>) {
  return Object.fromEntries(Object.entries(row).map(([key, value]) => [
    columnNames[key] ?? key,
    typeof value === "string" && (key === "total" || key === "paidpaise") ? Number(value) : value,
  ]));
}

function parameters(sql: string) {
  let index = 0;
  return sql.replace(/\?/g, () => `$${++index}`);
}

export class GymStatement {
  private values: unknown[] = [];
  constructor(private readonly db: GymDatabase, private readonly sql: string) {}

  bind(...values: unknown[]) {
    this.values = values;
    return this;
  }

  toRequest() {
    return { sql: parameters(this.sql), values: this.values };
  }

  async all<T>() {
    return (await this.db.batch([this]))[0] as Result<T>;
  }

  async first<T>() {
    const result = await this.all<T>();
    return result.results[0] ?? null;
  }

  async run() {
    return this.all<unknown>();
  }
}

export class GymDatabase {
  constructor(private readonly url: string, private readonly token: string) {}

  prepare(sql: string) {
    return new GymStatement(this, sql);
  }

  async batch(statements: GymStatement[]): Promise<Result<unknown>[]> {
    const response = await fetch(this.url, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${this.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ statements: statements.map((statement) => statement.toRequest()) }),
    });
    const body = await response.json() as { results?: Result<Record<string, unknown>>[]; error?: string };
    if (!response.ok || !body.results) throw new Error(body.error ?? `Database request failed (${response.status}).`);
    const results = body.results.map((result) => ({
      results: result.results.map(convertRow),
      meta: result.meta,
    }));
    const changed = statements.some((statement, index) =>
      /^\s*(INSERT|UPDATE|DELETE)\b/i.test(statement.toRequest().sql) && results[index].meta.changes > 0,
    );
    if (changed) {
      const accessChanged = statements.some((statement, index) =>
        /^\s*(INSERT|UPDATE|DELETE)\b/i.test(statement.toRequest().sql) &&
        /\b(members|terms|payments|k30_pending_deletions)\b/i.test(statement.toRequest().sql) &&
        !/^\s*UPDATE\s+members\s+SET\s+fingerprintEnrolled\s*=/i.test(statement.toRequest().sql) &&
        results[index].meta.changes > 0,
      );
      try {
        await broadcastChanges(accessChanged);
      } catch (error) {
        console.error("Gym Desk live update failed:", error);
      }
    }
    return results;
  }
}

let cached: { url: string; token: string; db: GymDatabase } | undefined;

export function getDb() {
  const url = process.env.SUPABASE_GATEWAY_URL;
  const token = process.env.SUPABASE_GATEWAY_TOKEN;
  if (!url || !token) throw new Error("Supabase gateway is not configured.");
  if (!cached || cached.url !== url || cached.token !== token)
    cached = { url, token, db: new GymDatabase(url, token) };
  return cached.db;
}
