import { getDb } from "../../../../../db/gateway";
import { getSupplementActor } from "../../../../../lib/supplements";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const privateHeaders = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
type Context = { params: Promise<{ id: string }> };
async function productId(context: Context) {
  const { id } = await context.params;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) ? id : null;
}
function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  return !origin || origin === new URL(request.url).origin;
}

export async function GET(_request: Request, context: Context) {
  const actor = await getSupplementActor();
  if (!actor) return new Response(null, { status: 403, headers: privateHeaders });
  const id = await productId(context);
  if (!id) return new Response(null, { status: 404, headers: privateHeaders });
  const image = await getDb().prepare(`
    SELECT i.imageBase64 FROM supplement_product_images i
    JOIN supplement_products p ON p.id=i.product
    WHERE i.product=? AND p.supplier=?
  `).bind(id, actor.supplier).first<{ imageBase64: string }>();
  if (!image) return new Response(null, { status: 404, headers: privateHeaders });
  return new Response(Buffer.from(image.imageBase64, "base64"), {
    headers: { ...privateHeaders, "Content-Type": "image/jpeg" },
  });
}

export async function PUT(request: Request, context: Context) {
  const actor = await getSupplementActor();
  if (actor?.role !== "owner") return Response.json({ error: "Owner access required." }, { status: 403, headers: privateHeaders });
  if (!sameOrigin(request) || request.headers.get("content-type") !== "image/jpeg")
    return Response.json({ error: "Upload a JPEG image from LFG Fitness." }, { status: 400, headers: privateHeaders });
  const id = await productId(context);
  if (!id) return Response.json({ error: "Invalid product ID." }, { status: 400, headers: privateHeaders });
  if (Number(request.headers.get("content-length") ?? 0) > 48000)
    return Response.json({ error: "Image is too large." }, { status: 413, headers: privateHeaders });
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.length < 100 || bytes.length > 48000 || bytes[0] !== 0xff || bytes[1] !== 0xd8 ||
      bytes.at(-2) !== 0xff || bytes.at(-1) !== 0xd9)
    return Response.json({ error: "Choose a valid image under 48 KB." }, { status: 400, headers: privateHeaders });
  const updatedAt = new Date().toISOString();
  const saved = await getDb().prepare(`
    INSERT INTO supplement_product_images (product,imageBase64,updatedAt)
    SELECT p.id,?,? FROM supplement_products p WHERE p.id=? AND p.supplier=?
    ON CONFLICT(product) DO UPDATE SET imageBase64=excluded.imageBase64,updatedAt=excluded.updatedAt
    RETURNING product
  `).bind(Buffer.from(bytes).toString("base64"), updatedAt, id, actor.supplier).first();
  return saved
    ? Response.json({ updatedAt }, { headers: privateHeaders })
    : Response.json({ error: "Product not found." }, { status: 404, headers: privateHeaders });
}

export async function DELETE(request: Request, context: Context) {
  const actor = await getSupplementActor();
  if (actor?.role !== "owner") return Response.json({ error: "Owner access required." }, { status: 403, headers: privateHeaders });
  if (!sameOrigin(request)) return Response.json({ error: "Invalid request origin." }, { status: 403, headers: privateHeaders });
  const id = await productId(context);
  if (!id) return Response.json({ error: "Invalid product ID." }, { status: 400, headers: privateHeaders });
  await getDb().prepare(`
    DELETE FROM supplement_product_images i USING supplement_products p
    WHERE i.product=p.id AND i.product=? AND p.supplier=?
  `).bind(id, actor.supplier).run();
  return Response.json({ removed: true }, { headers: privateHeaders });
}
