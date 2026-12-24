import { getGymUser } from "../app/gym-auth";
import { getDb } from "../db/gateway";
import { gymDay } from "./gym";

export const supplierId = "protein-world";

export type SupplementProduct = {
  id: string;
  name: string;
  sku: string | null;
  sellPricePaise: number;
  supplierPricePaise: number;
  active: number;
  stock: number;
  imageUpdatedAt: string | null;
};

export type SupplementSale = {
  id: string;
  product: string;
  productName: string;
  quantity: number;
  sellUnitPaise: number;
  supplierUnitPaise: number;
  kind: "sale" | "free";
  recipientType: "me" | "family" | null;
  recipientName: string | null;
  soldOn: string;
  recordedAt: string;
  voidedAt: string | null;
  voidReason: string | null;
};

export type SupplementSettlement = {
  id: string;
  amountPaise: number;
  paidOn: string;
  method: string;
  note: string;
  recordedAt: string;
  voidedAt: string | null;
  voidReason: string | null;
};

export type StockMovement = {
  id: string;
  product: string;
  productName: string;
  kind: "received" | "returned" | "adjustment";
  delta: number;
  note: string;
  recordedAt: string;
};

type SupplementSummary = { soldUnits: number; freeUnits: number; revenuePaise: number; supplierEarnedPaise: number; commissionPaise: number; paidPaise: number; payablePaise: number };
type SupplierActivity = { month: string; suppliedUnits: number; supplierPaise: number };
type OwnerActivity = SupplierActivity & { soldUnits: number; revenuePaise: number };
type ActivityRow = { month: string } & Record<Exclude<keyof OwnerActivity, "month">, number | string>;

export type OwnerSupplementDesk = {
  role: "owner";
  supplierName: string;
  products: SupplementProduct[];
  sales: SupplementSale[];
  settlements: SupplementSettlement[];
  movements: StockMovement[];
  activity: OwnerActivity[];
  summary: SupplementSummary;
};

export type SupplierSupplementDesk = {
  role: "supplier";
  supplierName: string;
  products: Pick<SupplementProduct, "id" | "name" | "sku" | "supplierPricePaise" | "active" | "stock" | "imageUpdatedAt">[];
  sales: Pick<SupplementSale, "id" | "productName" | "quantity" | "supplierUnitPaise" | "soldOn" | "voidedAt">[];
  settlements: Pick<SupplementSettlement, "id" | "amountPaise" | "paidOn" | "method" | "voidedAt">[];
  activity: SupplierActivity[];
  summary: Pick<SupplementSummary, "supplierEarnedPaise" | "paidPaise" | "payablePaise"> & { suppliedUnits: number };
};

export type SupplementDesk = OwnerSupplementDesk | SupplierSupplementDesk;

function supplierView(desk: OwnerSupplementDesk): SupplierSupplementDesk {
  return {
    role: "supplier",
    supplierName: desk.supplierName,
    products: desk.products.map(({ id, name, sku, supplierPricePaise, active, stock, imageUpdatedAt }) =>
      ({ id, name, sku, supplierPricePaise, active, stock, imageUpdatedAt })),
    sales: desk.sales.map(({ id, productName, quantity, supplierUnitPaise, soldOn, voidedAt }) =>
      ({ id, productName, quantity, supplierUnitPaise, soldOn, voidedAt })),
    settlements: desk.settlements.map(({ id, amountPaise, paidOn, method, voidedAt }) =>
      ({ id, amountPaise, paidOn, method, voidedAt })),
    activity: desk.activity.map(({ month, suppliedUnits, supplierPaise }) => ({ month, suppliedUnits, supplierPaise })),
    summary: {
      suppliedUnits: desk.summary.soldUnits + desk.summary.freeUnits,
      supplierEarnedPaise: desk.summary.supplierEarnedPaise,
      paidPaise: desk.summary.paidPaise,
      payablePaise: desk.summary.payablePaise,
    },
  };
}

export async function getSupplementActor() {
  const user = await getGymUser();
  if (!user || !process.env.SUPABASE_GATEWAY_URL || !process.env.SUPABASE_GATEWAY_TOKEN || !process.env.GYM_OWNER_EMAIL) return null;
  const email = user.email.trim().toLowerCase();
  if (email === process.env.GYM_OWNER_EMAIL.trim().toLowerCase())
    return { user, role: "owner" as const, supplier: supplierId };
  const supplier = await getDb().prepare(`
    SELECT s.id FROM supplement_suppliers s WHERE s.active=1 AND
      (s.loginEmail=? OR EXISTS (
        SELECT 1 FROM supplement_supplier_logins l
        WHERE l.supplier=s.id AND l.email=? AND l.active=1
      ))
    ORDER BY s.id LIMIT 1
  `).bind(email,email).first<{ id: string }>();
  return supplier ? { user, role: "supplier" as const, supplier: supplier.id } : null;
}

export async function getSupplementDesk(actor: NonNullable<Awaited<ReturnType<typeof getSupplementActor>>>): Promise<SupplementDesk> {
  const db = getDb();
  const today = gymDay();
  const currentMonth = new Date(`${today.slice(0, 7)}-01T00:00:00Z`);
  const months = Array.from({ length: 6 }, (_, index) =>
    new Date(Date.UTC(currentMonth.getUTCFullYear(), currentMonth.getUTCMonth() + index - 5, 1))
      .toISOString().slice(0, 7),
  );
  const [supplier, products, sales, settlements, movements, totals, activity] = await db.batch([
    db.prepare("SELECT name FROM supplement_suppliers WHERE id=?").bind(actor.supplier),
    db.prepare(`
      SELECT p.id,p.name,p.sku,p.sellPricePaise,p.supplierPricePaise,p.active,
        (SELECT updatedAt FROM supplement_product_images WHERE product=p.id) AS "imageUpdatedAt",
        (COALESCE((SELECT sum(delta) FROM supplement_stock_movements WHERE product=p.id),0)
        - COALESCE((SELECT sum(quantity) FROM supplement_sales WHERE product=p.id AND voidedAt IS NULL),0))::integer AS stock
      FROM supplement_products p WHERE p.supplier=? ORDER BY p.active DESC,lower(p.name),p.id
    `).bind(actor.supplier),
    db.prepare(`
      SELECT s.id,s.product,p.name AS "productName",s.quantity,s.sellUnitPaise,s.supplierUnitPaise,
        s.kind,s.recipientType,s.recipientName,
        s.soldOn,s.recordedAt,s.voidedAt,s.voidReason
      FROM supplement_sales s JOIN supplement_products p ON p.id=s.product
      WHERE p.supplier=? ORDER BY s.recordedAt DESC,s.id DESC LIMIT 500
    `).bind(actor.supplier),
    db.prepare("SELECT id,amountPaise,paidOn,method,note,recordedAt,voidedAt,voidReason FROM supplement_settlements WHERE supplier=? ORDER BY recordedAt DESC,id DESC LIMIT 500").bind(actor.supplier),
    db.prepare(`
      SELECT m.id,m.product,p.name AS "productName",m.kind,m.delta,m.note,m.recordedAt
      FROM supplement_stock_movements m JOIN supplement_products p ON p.id=m.product
      WHERE p.supplier=? ORDER BY m.recordedAt DESC,m.id DESC LIMIT 500
    `).bind(actor.supplier),
    db.prepare(`
      SELECT
        COALESCE((SELECT sum(s.quantity) FROM supplement_sales s JOIN supplement_products p ON p.id=s.product WHERE p.supplier=? AND s.kind='sale' AND s.voidedAt IS NULL),0) AS "soldUnits",
        COALESCE((SELECT sum(s.quantity) FROM supplement_sales s JOIN supplement_products p ON p.id=s.product WHERE p.supplier=? AND s.kind='free' AND s.voidedAt IS NULL),0) AS "freeUnits",
        COALESCE((SELECT sum(s.quantity*s.sellUnitPaise) FROM supplement_sales s JOIN supplement_products p ON p.id=s.product WHERE p.supplier=? AND s.voidedAt IS NULL),0) AS "revenuePaise",
        COALESCE((SELECT sum(s.quantity*(s.sellUnitPaise-s.supplierUnitPaise)) FROM supplement_sales s JOIN supplement_products p ON p.id=s.product WHERE p.supplier=? AND s.kind='sale' AND s.voidedAt IS NULL),0) AS "commissionPaise",
        COALESCE((SELECT sum(s.quantity*s.supplierUnitPaise) FROM supplement_sales s JOIN supplement_products p ON p.id=s.product WHERE p.supplier=? AND s.voidedAt IS NULL),0) AS "supplierEarnedPaise",
        COALESCE((SELECT sum(amountPaise) FROM supplement_settlements WHERE supplier=? AND voidedAt IS NULL),0) AS "paidPaise"
    `).bind(actor.supplier,actor.supplier,actor.supplier,actor.supplier,actor.supplier,actor.supplier),
    db.prepare(`
      SELECT left(s.soldOn,7) AS month,
        sum(s.quantity) AS "suppliedUnits",
        sum(s.quantity::bigint*s.supplierUnitPaise) AS "supplierPaise",
        COALESCE(sum(s.quantity) FILTER (WHERE s.kind='sale'),0) AS "soldUnits",
        COALESCE(sum(s.quantity::bigint*s.sellUnitPaise) FILTER (WHERE s.kind='sale'),0) AS "revenuePaise"
      FROM supplement_sales s JOIN supplement_products p ON p.id=s.product
      WHERE p.supplier=? AND s.voidedAt IS NULL AND s.soldOn BETWEEN ? AND ?
      GROUP BY left(s.soldOn,7)
    `).bind(actor.supplier, `${months[0]}-01`, today),
  ]);
  const total = totals.results[0] as Record<string, string | number>;
  const revenuePaise = Number(total.revenuePaise);
  const supplierEarnedPaise = Number(total.supplierEarnedPaise);
  const paidPaise = Number(total.paidPaise);
  const activityByMonth = new Map((activity.results as ActivityRow[]).map((row) => [row.month, row]));
  const desk: OwnerSupplementDesk = {
    role: "owner",
    supplierName: (supplier.results[0] as { name: string } | undefined)?.name ?? "Supplier",
    products: products.results as SupplementProduct[],
    sales: sales.results as SupplementSale[],
    settlements: settlements.results as SupplementSettlement[],
    movements: movements.results as StockMovement[],
    activity: months.map((month) => {
      const row = activityByMonth.get(month);
      return {
        month,
        suppliedUnits: Number(row?.suppliedUnits ?? 0),
        supplierPaise: Number(row?.supplierPaise ?? 0),
        soldUnits: Number(row?.soldUnits ?? 0),
        revenuePaise: Number(row?.revenuePaise ?? 0),
      };
    }),
    summary: {
      soldUnits: Number(total.soldUnits), freeUnits: Number(total.freeUnits), revenuePaise, supplierEarnedPaise,
      commissionPaise: Number(total.commissionPaise),
      paidPaise, payablePaise: supplierEarnedPaise - paidPaise,
    },
  };
  return actor.role === "owner" ? desk : supplierView(desk);
}
