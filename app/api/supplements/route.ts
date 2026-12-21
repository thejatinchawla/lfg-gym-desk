import { getDb } from "../../../db/gateway";
import { gymDay } from "../../../lib/gym";
import { getSupplementActor, getSupplementDesk, supplierId } from "../../../lib/supplements";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store" };
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers });
const error = (message: string, status = 400) => reply({ error: message }, status);
const money = (value: unknown) => Number.isSafeInteger(value) && Number(value) >= 0 && Number(value) <= 100_000_000;
const quantity = (value: unknown) => Number.isSafeInteger(value) && Number(value) > 0 && Number(value) <= 100_000;
const uuid = (value: unknown) => typeof value === "string" && /^[0-9a-f-]{36}$/i.test(value);

export async function GET() {
  const actor = await getSupplementActor();
  if (!actor) return error("Supplement access required.", 403);
  return reply(await getSupplementDesk(actor));
}

export async function POST(request: Request) {
  const actor = await getSupplementActor();
  if (actor?.role !== "owner") return error("Owner access required.", 403);
  const origin = request.headers.get("origin");
  if ((origin && origin !== new URL(request.url).origin) ||
      !request.headers.get("content-type")?.startsWith("application/json"))
    return error("Invalid request origin or content type.", 403);
  const raw = await request.text();
  if (raw.length > 20_000) return error("Request too large.", 413);
  let body: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return error("Invalid request.");
    body = parsed as Record<string, unknown>;
  } catch { return error("Invalid JSON."); }
  const db = getDb();
  const now = new Date().toISOString();
  const id = crypto.randomUUID();

  if (body.action === "product") {
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const sku = typeof body.sku === "string" ? body.sku.trim() : "";
    if (!name || name.length > 100 || sku.length > 50 || !money(body.sellPricePaise) ||
        !money(body.supplierPricePaise) || Number(body.sellPricePaise) < Number(body.supplierPricePaise))
      return error("Enter a name and valid selling and supplier prices. Selling price must cover the supplier amount.");
    try {
      if (body.productId) {
        if (!uuid(body.productId)) return error("Invalid product.");
        const updated = await db.prepare(`
          UPDATE supplement_products SET name=?,sku=?,sellPricePaise=?,supplierPricePaise=?,active=?
          WHERE id=? AND supplier=? RETURNING id
        `).bind(name, sku || null, body.sellPricePaise, body.supplierPricePaise,
          body.active === false ? 0 : 1, body.productId, supplierId).first();
        return updated ? reply({ id: body.productId }) : error("Product not found.", 404);
      }
      await db.prepare(`
        INSERT INTO supplement_products (id,supplier,name,sku,sellPricePaise,supplierPricePaise,createdAt)
        VALUES (?,?,?,?,?,?,?)
      `).bind(id,supplierId,name,sku || null,body.sellPricePaise,body.supplierPricePaise,now).run();
      return reply({ id });
    } catch (cause) {
      if (String(cause).includes("supplement_product_supplier_sku")) return error("That SKU is already used.", 409);
      throw cause;
    }
  }

  if (body.action === "stock") {
    if (!uuid(body.productId) || !Number.isSafeInteger(body.delta) || Number(body.delta) === 0 ||
        Math.abs(Number(body.delta)) > 100_000 ||
        !["received", "returned", "adjustment"].includes(String(body.kind)) ||
        (body.kind === "received" && Number(body.delta) < 0) ||
        (body.kind === "returned" && Number(body.delta) > 0)) return error("Invalid stock movement.");
    const note = typeof body.note === "string" ? body.note.trim() : "";
    if (note.length > 300 || (body.kind === "adjustment" && !note)) return error("Enter a short reason for stock adjustment.");
    const inserted = await db.prepare(`
      INSERT INTO supplement_stock_movements (id,product,kind,delta,note,recordedAt,recordedBy)
      SELECT ?,p.id,?,?,?,?,? FROM supplement_products p
      WHERE p.id=? AND p.supplier=? AND
        COALESCE((SELECT sum(delta) FROM supplement_stock_movements WHERE product=p.id),0)
        - COALESCE((SELECT sum(quantity) FROM supplement_sales WHERE product=p.id AND voidedAt IS NULL),0) + ? >= 0
      RETURNING id
    `).bind(id,body.kind,body.delta,note,now,actor.user.email,body.productId,supplierId,body.delta).first();
    return inserted ? reply({ id }) : error("Product not found or insufficient stock.", 409);
  }

  if (body.action === "sale") {
    const kind = body.kind === "sale" || body.kind === "free" ? body.kind : null;
    const recipientType = body.recipientType === "me" || body.recipientType === "family" ? body.recipientType : null;
    const recipientName = typeof body.recipientName === "string" ? body.recipientName.trim() : "";
    if (!uuid(body.productId) || !quantity(body.quantity) || !money(body.sellUnitPaise) ||
        !kind || recipientName.length > 80 ||
        (kind === "sale" && !money(body.supplierUnitPaise)) ||
        (kind === "sale" && (Number(body.sellUnitPaise) < Number(body.supplierUnitPaise) || body.recipientType || recipientName)) ||
        (kind === "free" && (Number(body.sellUnitPaise) !== 0 || !recipientType || !recipientName)))
      return error("Enter a valid quantity, sale type, recipient, and unit prices.");
    const inserted = await db.prepare(`
      INSERT INTO supplement_sales (id,product,quantity,sellUnitPaise,supplierUnitPaise,kind,recipientType,recipientName,soldOn,recordedAt,recordedBy)
      SELECT ?,p.id,?,?,CASE WHEN ?='free' THEN p.supplierPricePaise ELSE ? END,?,?,?,?,?,?
      FROM supplement_products p
      WHERE p.id=? AND p.supplier=? AND p.active=1 AND
        COALESCE((SELECT sum(delta) FROM supplement_stock_movements WHERE product=p.id),0)
        - COALESCE((SELECT sum(quantity) FROM supplement_sales WHERE product=p.id AND voidedAt IS NULL),0) >= ?
      RETURNING id
    `).bind(id,body.quantity,body.sellUnitPaise,kind,body.supplierUnitPaise ?? 0,kind,
      kind === "free" ? recipientType : null,kind === "free" ? recipientName || null : null,gymDay(),now,
      actor.user.email,body.productId,supplierId,body.quantity).first();
    return inserted ? reply({ id }) : error("Product unavailable or insufficient stock.", 409);
  }

  if (body.action === "settlement") {
    if (!money(body.amountPaise) || Number(body.amountPaise) === 0 ||
        !["Cash", "UPI", "Bank transfer"].includes(String(body.method)))
      return error("Enter a valid payment amount and method.");
    const note = typeof body.note === "string" ? body.note.trim() : "";
    if (note.length > 300) return error("Note is too long.");
    const inserted = await db.prepare(`
      INSERT INTO supplement_settlements (id,supplier,amountPaise,paidOn,method,note,recordedAt,recordedBy)
      SELECT ?,s.id,?,?,?,?,?,? FROM supplement_suppliers s WHERE s.id=? AND
        COALESCE((SELECT sum(x.quantity*x.supplierUnitPaise) FROM supplement_sales x
          JOIN supplement_products p ON p.id=x.product WHERE p.supplier=s.id AND x.voidedAt IS NULL),0)
        - COALESCE((SELECT sum(amountPaise) FROM supplement_settlements WHERE supplier=s.id AND voidedAt IS NULL),0) >= ?
      RETURNING id
    `).bind(id,body.amountPaise,gymDay(),body.method,note,now,actor.user.email,supplierId,body.amountPaise).first();
    return inserted ? reply({ id }) : error("Payment exceeds the current payable balance.", 409);
  }

  if (body.action === "voidSale" || body.action === "voidSettlement") {
    if (!uuid(body.recordId) || typeof body.reason !== "string" || !body.reason.trim() || body.reason.length > 300)
      return error("Select a record and enter a short correction reason.");
    if (body.action === "voidSettlement") {
      const voided = await db.prepare(`
        UPDATE supplement_settlements SET voidedAt=?,voidReason=?
        WHERE id=? AND supplier=? AND voidedAt IS NULL RETURNING id
      `).bind(now,body.reason.trim(),body.recordId,supplierId).first();
      return voided ? reply({ id: body.recordId }) : error("Payment record was already corrected.", 409);
    }
    const voided = await db.prepare(`
      UPDATE supplement_sales s SET voidedAt=?,voidReason=?
      WHERE s.id=? AND s.voidedAt IS NULL
        AND EXISTS (SELECT 1 FROM supplement_products p WHERE p.id=s.product AND p.supplier=?)
        AND COALESCE((SELECT sum(x.quantity*x.supplierUnitPaise) FROM supplement_sales x
          JOIN supplement_products p ON p.id=x.product WHERE p.supplier=? AND x.voidedAt IS NULL),0)
          - s.quantity*s.supplierUnitPaise
          >= COALESCE((SELECT sum(amountPaise) FROM supplement_settlements WHERE supplier=? AND voidedAt IS NULL),0)
      RETURNING id
    `).bind(now,body.reason.trim(),body.recordId,supplierId,supplierId,supplierId).first();
    return voided ? reply({ id: body.recordId }) : error("Sale cannot be corrected after its supplier amount was paid, or was already corrected.", 409);
  }

  return error("Unknown action.");
}
