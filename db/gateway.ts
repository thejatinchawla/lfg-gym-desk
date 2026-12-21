
type Result<T> = { results: T[]; meta: { changes: number } };

const columnNames: Record<string, string> = {
  createkey: "createKey",
  archivedat: "archivedAt",
  fingerprintenrolled: "fingerprintEnrolled",
  fingerprintcheckedat: "fingerprintCheckedAt",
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
    return body.results.map((result) => ({
      results: result.results.map(convertRow),
      meta: result.meta,
    }));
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
