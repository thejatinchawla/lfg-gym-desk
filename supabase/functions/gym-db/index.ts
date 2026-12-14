import postgres from "npm:postgres@3.4.7";

type Statement = { sql: string; values: unknown[] };

const databaseUrl = Deno.env.get("SUPABASE_DB_URL");
const token = Deno.env.get("GYM_DB_TOKEN");
if (!databaseUrl || !token) throw new Error("Gym database function is not configured.");
const sql = postgres(databaseUrl, { prepare: false, max: 2, idle_timeout: 10 });

const reply = (body: unknown, status = 200) => Response.json(body, {
  status,
  headers: { "Cache-Control": "no-store" },
});

async function authorized(header: string | null) {
  const given = header?.startsWith("Bearer ") ? header.slice(7) : "";
  const digest = async (value: string) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
  const [a, b] = await Promise.all([digest(given), digest(token!)]);
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a[i] ^ b[i];
  return difference === 0;
}

Deno.serve(async (request) => {
  if (request.method !== "POST") return reply({ error: "Method not allowed." }, 405);
  if (!(await authorized(request.headers.get("authorization")))) return reply({ error: "Unauthorized." }, 401);
  if (Number(request.headers.get("content-length") ?? 0) > 100_000) return reply({ error: "Request too large." }, 413);
  const raw = await request.text();
  if (raw.length > 100_000) return reply({ error: "Request too large." }, 413);
  let statements: Statement[];
  try {
    statements = (JSON.parse(raw) as { statements: Statement[] }).statements;
  } catch {
    return reply({ error: "Invalid JSON." }, 400);
  }
  if (!Array.isArray(statements) || statements.length < 1 || statements.length > 100 ||
      statements.some((statement) => !statement || typeof statement.sql !== "string" ||
        statement.sql.length > 20_000 || !Array.isArray(statement.values) || statement.values.length > 100)) {
    return reply({ error: "Invalid database request." }, 400);
  }
  const writes = statements.some((statement) => !/^\s*SELECT\b/i.test(statement.sql));
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const results: { results: Record<string, unknown>[]; meta: { changes: number } }[] = [];
      await sql.begin(async (transaction) => {
        if (writes) await transaction.unsafe("SET TRANSACTION ISOLATION LEVEL SERIALIZABLE");
        else await transaction.unsafe("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY");
        for (const statement of statements) {
          const rows = await transaction.unsafe(statement.sql, statement.values as string[]);
          results.push({ results: Array.from(rows), meta: { changes: rows.count } });
        }
      });
      return reply({ results });
    } catch (error) {
      if (attempt < 2 && (error as { code?: string }).code === "40001") continue;
      console.error("Gym DB query failed:", error);
      return reply({ error: error instanceof Error ? error.message : "Database query failed." }, 500);
    }
  }
  return reply({ error: "Database request failed." }, 500);
});
