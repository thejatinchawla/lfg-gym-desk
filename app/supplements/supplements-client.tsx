"use client";

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { browserAuth } from "../../lib/supabase-browser";
import { jpegImageBlob } from "../../lib/client-image";
import type { SupplementDesk, SupplementProduct } from "../../lib/supplements";
import { Menu, X } from "lucide-react";
import { useMobileMenuFocus } from "../use-mobile-menu-focus";
import LoadingIndicator from "../loading-indicator";
import LfgBrand from "../lfg-brand";
import PaginatedRows from "../paginated-rows";
import SupplementAnalytics from "./supplement-analytics";

const rupees = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const date = (value: string) => new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
function paise(value: string) {
  if (!/^\d+(?:\.\d{1,2})?$/.test(value)) throw new Error("Enter a valid rupee amount with up to two decimals.");
  const [whole, fraction = ""] = value.split(".");
  const amount = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(amount)) throw new Error("Amount is too large.");
  return amount;
}
const moneyInput = (value: number) => (value / 100).toFixed(2);
type ActionForm = "product" | "stock" | "sale" | "settlement";

export default function SupplementsClient({ initial }: { initial: SupplementDesk }) {
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuTriggerRef = useRef<HTMLButtonElement>(null);
  const menuCloseRef = useRef<HTMLButtonElement>(null);
  const menuSidebarRef = useRef<HTMLElement>(null);
  const onMenuKeyDown = useMobileMenuFocus(menuSidebarRef, setMenuOpen);
  useEffect(() => {
    if (!menuOpen) return;
    const previousOverflow = document.body.style.overflow;
    const trigger = menuTriggerRef.current;
    document.body.style.overflow = "hidden";
    menuCloseRef.current?.focus();
    const media = window.matchMedia("(max-width: 700px)");
    const onResize = () => { if (!media.matches) setMenuOpen(false); };
    media.addEventListener("change", onResize);
    return () => { document.body.style.overflow = previousOverflow; media.removeEventListener("change", onResize); trigger?.focus(); };
  }, [menuOpen]);
  const [desk, setDesk] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [failure, setFailure] = useState("");
  const [activeForm, setActiveForm] = useState<ActionForm | null>(null);
  const actionDialog = useRef<HTMLDivElement>(null);
  const [editing, setEditing] = useState<SupplementProduct | null>(null);
  const [productName, setProductName] = useState("");
  const [sku, setSku] = useState("");
  const [sellPrice, setSellPrice] = useState("");
  const [supplierPrice, setSupplierPrice] = useState("");
  const [productActive, setProductActive] = useState(true);
  const [productImage, setProductImage] = useState<File | null>(null);
  const productImageInput = useRef<HTMLInputElement>(null);
  const [stockProduct, setStockProduct] = useState("");
  const [stockKind, setStockKind] = useState<"received" | "returned" | "adjustment">("received");
  const [stockQuantity, setStockQuantity] = useState("");
  const [stockNote, setStockNote] = useState("");
  const [saleProduct, setSaleProduct] = useState("");
  const [saleKind, setSaleKind] = useState<"sale" | "free">("sale");
  const [recipientType, setRecipientType] = useState<"me" | "family">("me");
  const [recipientName, setRecipientName] = useState("");
  const [saleQuantity, setSaleQuantity] = useState("1");
  const [salePrice, setSalePrice] = useState("");
  const [saleSupplierAmount, setSaleSupplierAmount] = useState("");
  const [settlementAmount, setSettlementAmount] = useState("");
  const [settlementMethod, setSettlementMethod] = useState("UPI");
  const [settlementNote, setSettlementNote] = useState("");
  const [correction, setCorrection] = useState<{ action: "voidSale" | "voidSettlement"; recordId: string; free?: boolean } | null>(null);
  const [correctionReason, setCorrectionReason] = useState("");
  const ownerDesk = desk.role === "owner" ? desk : null;
  const activeProducts = ownerDesk?.products.filter((product) => product.active) ?? [];
  const selectedSale = activeProducts.find((product) => product.id === saleProduct) ?? activeProducts[0];
  const selectedStock = ownerDesk?.products.find((product) => product.id === stockProduct) ?? ownerDesk?.products[0];
  const stockUnits = desk.products.reduce((sum, product) => sum + product.stock, 0);
  const supplierStockPaise = desk.products.reduce(
    (sum, product) => sum + product.stock * product.supplierPricePaise,
    0,
  );
  const retailStockPaise = ownerDesk?.products.reduce(
    (sum, product) => sum + product.stock * product.sellPricePaise,
    0,
  );

  useEffect(() => {
    if (!activeForm) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    actionDialog.current?.querySelector<HTMLElement>("input:not([type=file]), select")?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus();
    };
  }, [activeForm]);

  async function refresh() {
    const response = await fetch("/api/supplements", { cache: "no-store" });
    const body = await response.json() as SupplementDesk & { error?: string };
    if (!response.ok) throw new Error(body.error || "Could not load supplements.");
    setDesk(body);
    return body;
  }
  async function save(body: Record<string, unknown>, success: string, imageFile?: File | null) {
    setBusy(true); setFailure(""); setMessage("");
    let savedProductId: string | undefined;
    try {
      const imageBlob = imageFile ? await jpegImageBlob(imageFile) : null;
      const response = await fetch("/api/supplements", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const result = await response.json() as { error?: string; id?: string };
      if (!response.ok) throw new Error(result.error || "Could not save.");
      savedProductId = result.id;
      if (imageBlob && savedProductId) {
        const upload = await fetch(`/api/supplements/${savedProductId}/image`, { method: "PUT", headers: { "Content-Type": "image/jpeg" }, body: imageBlob });
        if (!upload.ok) {
          const details = await upload.json() as { error?: string };
          throw new Error(details.error || "Could not upload the image.");
        }
      }
      await refresh();
      setMessage(success);
      return true;
    } catch (cause) {
      if (imageFile && savedProductId) {
        const latest = await refresh().catch(() => null);
        setEditing(latest?.role === "owner" ? latest.products.find((product) => product.id === savedProductId) ?? null : null);
      }
      const detail = cause instanceof Error ? cause.message : "Could not save.";
      setFailure(imageFile && savedProductId ? `Product saved, but its image was not uploaded: ${detail}` : detail);
      return false;
    } finally { setBusy(false); }
  }
  function resetProduct() {
    setEditing(null); setProductName(""); setSku(""); setSellPrice(""); setSupplierPrice(""); setProductActive(true); setProductImage(null);
    if (productImageInput.current) productImageInput.current.value = "";
  }
  function editProduct(product: SupplementProduct) {
    setEditing(product); setProductName(product.name); setSku(product.sku ?? "");
    setSellPrice(moneyInput(product.sellPricePaise)); setSupplierPrice(moneyInput(product.supplierPricePaise));
    setProductActive(Boolean(product.active));
    setProductImage(null);
    if (productImageInput.current) productImageInput.current.value = "";
    setFailure(""); setMessage(""); setActiveForm("product");
  }
  function openForm(form: ActionForm) {
    if (form === "product") resetProduct();
    setFailure(""); setMessage(""); setActiveForm(form);
  }
  function closeForm() {
    if (busy) return;
    if (activeForm === "product") resetProduct();
    setFailure(""); setActiveForm(null);
  }
  function dialogKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      event.stopPropagation();
      closeForm();
      return;
    }
    if (event.key !== "Tab" || !actionDialog.current) return;
    const focusable = Array.from(actionDialog.current.querySelectorAll<HTMLElement>(
      "button:not(:disabled), input:not(:disabled), select:not(:disabled)",
    )).filter((element) => element.getClientRects().length > 0);
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault(); last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault(); first.focus();
    }
  }
  async function removeProductImage() {
    if (!editing) return;
    setBusy(true); setFailure(""); setMessage("");
    try {
      const response = await fetch(`/api/supplements/${editing.id}/image`, { method: "DELETE" });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error || "Could not remove the image.");
      const latest = await refresh();
      setEditing(latest.role === "owner" ? latest.products.find((product) => product.id === editing.id) ?? null : null);
      setMessage("Product image removed.");
    } catch (cause) {
      setFailure(cause instanceof Error ? cause.message : "Could not remove the image.");
    } finally { setBusy(false); }
  }
  function handleSubmit(event: FormEvent<HTMLFormElement>, run: () => Promise<void>) {
    event.preventDefault();
    void run().catch((cause) => setFailure(cause instanceof Error ? cause.message : "Check the entered values."));
  }

  return <div className="shell">
    {busy && <LoadingIndicator label="Updating supplements…" floating />}
    <div className="mobile-header">
      <button ref={menuTriggerRef} type="button" aria-label="Open menu" aria-expanded={menuOpen} aria-controls="supplements-sidebar" onClick={() => setMenuOpen(true)}><Menu size={21} /><span>Menu</span></button>
      <strong className="lfg-wordmark"><LfgBrand /></strong>
    </div>
    {menuOpen && <button className="mobile-scrim" type="button" aria-label="Close menu" onClick={() => setMenuOpen(false)} />}
    <aside id="supplements-sidebar" ref={menuSidebarRef} className={`app-sidebar${menuOpen ? " open" : ""}`} onKeyDown={onMenuKeyDown}>
      <button ref={menuCloseRef} className="mobile-menu-close" type="button" aria-label="Close menu" onClick={() => setMenuOpen(false)}><X size={20} /></button>
      <div className="brand"><strong className="lfg-wordmark"><LfgBrand /></strong></div>
      <div className="location">Boisar · {desk.supplierName}</div>
      <nav aria-label="Main navigation">
        {desk.role === "owner" && <Link href="/" onClick={() => setMenuOpen(false)}>Front desk</Link>}
        {desk.role === "owner" && <Link href="/?tab=analytics" onClick={() => setMenuOpen(false)}>Analytics</Link>}
        <Link href="/supplements" aria-current="page" className="selected" onClick={() => setMenuOpen(false)}>Supplements</Link>
      </nav>
      <div className="aside-foot">
        <span className="dot" /> {desk.role === "owner" ? "Owner" : "Supplier view"}
        <small>{desk.supplierName}</small>
        <Link href="/account" onClick={() => setMenuOpen(false)}>Account settings</Link>
        <button type="button" onClick={async () => { setMenuOpen(false); await browserAuth().auth.signOut(); router.replace("/login"); router.refresh(); }}>Sign out</button>
      </div>
    </aside>
    <main className="supplement-main">
      <header className="top"><span>Gym desk › <b>Supplements</b></span><span>{desk.supplierName}</span></header>
      <div className="content">
        <div className="supplement-heading"><div><p className="kicker">CONSIGNMENT STOCK</p><h1>Supplements</h1><p>{desk.role === "owner" ? `Track stock, sales, commission, and what is payable to ${desk.supplierName}.` : "View your stock, supplied units, payments, and payable balance."}</p></div><span className="chip">{desk.role === "owner" ? "Manage" : "Read only"}</span></div>
        {message && !activeForm && <div className="notice" role="status">{message}</div>}
        {failure && !activeForm && <div className="notice error" role="alert">{failure}</div>}
        {desk.role === "owner" && <div className="supplement-action-buttons" aria-label="Supplement actions">
          <button className="primary" type="button" onClick={() => openForm("product")}>Add product</button>
          <button type="button" onClick={() => openForm("stock")}>Manage stock</button>
          <button type="button" onClick={() => openForm("sale")}>Record a sale</button>
          <button type="button" onClick={() => openForm("settlement")}>Pay {desk.supplierName}</button>
        </div>}
        <div className={`supplement-stats${desk.role === "supplier" ? " supplier-stats" : ""}`}>
          <div className="stat">
            <span>Stock remaining</span>
            <strong>{stockUnits}</strong>
            <small>Units across {desk.products.length} products</small>
            <small>
              {retailStockPaise !== undefined && <>Retail value: <b>{rupees(retailStockPaise)}</b><br /></>}
              Supplier value: <b>{rupees(supplierStockPaise)}</b>
            </small>
          </div>
          {desk.role === "owner" ? <>
            <div className="stat"><span>Units sold</span><strong>{desk.summary.soldUnits}</strong><small>{rupees(desk.summary.revenuePaise)} in sales · {desk.summary.freeUnits} free items</small></div>
            <div className="stat"><span>My commission</span><strong>{rupees(desk.summary.commissionPaise)}</strong><small>Selling value less supplier amount</small></div>
          </> : <div className="stat"><span>Units supplied</span><strong>{desk.summary.suppliedUnits}</strong><small>Units taken from your stock</small></div>}
          <div className="stat payable"><span>Payable to {desk.supplierName}</span><strong>{rupees(desk.summary.payablePaise)}</strong><small>{rupees(desk.summary.supplierEarnedPaise)} earned · {rupees(desk.summary.paidPaise)} paid</small></div>
        </div>
        <SupplementAnalytics desk={desk} />

        {desk.role === "owner" && activeForm && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) closeForm(); }}>
          <div className="modal card pad supplement-action-modal" ref={actionDialog} role="dialog" aria-modal="true" aria-labelledby="supplement-modal-title" onKeyDown={dialogKeyDown}>
          <div className="supplement-modal-top"><span className="kicker">SUPPLEMENT ACTION</span><button type="button" aria-label="Close dialog" disabled={busy} onClick={closeForm}>Close</button></div>
          {message && <div className="notice" role="status">{message}</div>}
          {failure && <div className="notice error" role="alert">{failure}</div>}
          {activeForm === "product" && <section className="supplement-form-section"><h2 id="supplement-modal-title">{editing ? "Edit product" : "Add product"}</h2><p>Set the usual selling price and supplier amount per unit.</p>
            <form onSubmit={(event) => handleSubmit(event, async () => {
              const saved = await save({ action: "product", productId: editing?.id, name: productName, sku, sellPricePaise: paise(sellPrice), supplierPricePaise: paise(supplierPrice), active: productActive }, editing ? "Product updated." : "Product added.", productImage);
              if (saved) { resetProduct(); setActiveForm(null); }
            })}>
              <label>Product name<input required maxLength={100} value={productName} onChange={(event) => setProductName(event.target.value)} /></label>
              <label>SKU (optional)<input maxLength={50} value={sku} onChange={(event) => setSku(event.target.value)} /></label>
              <div className="supplement-fields"><label>Selling price ₹<input type="number" step="0.01" min="0" required value={sellPrice} onChange={(event) => setSellPrice(event.target.value)} /></label><label>Supplier amount ₹<input type="number" step="0.01" min="0" required value={supplierPrice} onChange={(event) => setSupplierPrice(event.target.value)} /></label></div>
              <label>Product image (optional)<input ref={productImageInput} type="file" accept="image/*" onChange={(event) => setProductImage(event.target.files?.[0] ?? null)} /></label>
              {productImage && <small>Selected: {productImage.name}. The image is added when you save the product.</small>}
              {editing?.imageUpdatedAt && <div className="supplement-image-edit"><Image unoptimized src={`/api/supplements/${editing.id}/image?v=${encodeURIComponent(editing.imageUpdatedAt)}`} alt={editing.name} width={64} height={64} /><button type="button" disabled={busy} onClick={() => void removeProductImage()}>Remove image</button></div>}
              {editing && <label>Status<select value={productActive ? "active" : "inactive"} onChange={(event) => setProductActive(event.target.value === "active")}><option value="active">Active</option><option value="inactive">Inactive</option></select></label>}
              <div className="actions"><button className="primary" disabled={busy}>{editing ? "Save product" : "Add product"}</button><button type="button" disabled={busy} onClick={closeForm}>Cancel</button></div>
            </form>
          </section>}
          {activeForm === "stock" && <section className="supplement-form-section"><h2 id="supplement-modal-title">Manage stock</h2><p>Receive units, return them to the supplier, or record a counted adjustment.</p>
            <form onSubmit={(event) => handleSubmit(event, async () => {
              const delta = Number(stockQuantity) * (stockKind === "returned" ? -1 : 1);
              const saved = await save({ action: "stock", productId: selectedStock?.id, kind: stockKind, delta, note: stockNote }, "Stock updated.");
              if (saved) { setStockQuantity(""); setStockNote(""); setActiveForm(null); }
            })}>
              <label>Product<select required value={selectedStock?.id ?? ""} onChange={(event) => setStockProduct(event.target.value)}>{desk.products.map((product) => <option key={product.id} value={product.id}>{product.name} · {product.stock} left</option>)}</select></label>
              <label>Movement<select value={stockKind} onChange={(event) => setStockKind(event.target.value as typeof stockKind)}><option value="received">Received from supplier</option><option value="returned">Returned to supplier</option><option value="adjustment">Count adjustment (+ or −)</option></select></label>
              <label>{stockKind === "adjustment" ? "Change in units" : "Units"}<input type="number" step="1" min={stockKind === "adjustment" ? undefined : 1} required value={stockQuantity} onChange={(event) => setStockQuantity(event.target.value)} /></label>
              <label>Note {stockKind === "adjustment" ? "(required)" : "(optional)"}<input maxLength={300} required={stockKind === "adjustment"} value={stockNote} onChange={(event) => setStockNote(event.target.value)} /></label>
              <div className="actions"><button className="primary" disabled={busy || !selectedStock}>Save stock movement</button><button type="button" disabled={busy} onClick={closeForm}>Cancel</button></div>
            </form>
          </section>}
          {activeForm === "sale" && <section className="supplement-form-section"><h2 id="supplement-modal-title">Record a sale or free item</h2><p>Both options remove units from stock. Free items still add the product’s supplier amount to what you owe Protein World.</p>
            <form onSubmit={(event) => handleSubmit(event, async () => {
              if (!selectedSale) throw new Error("Add an active product before recording a sale.");
              const saved = await save({ action: "sale", kind: saleKind, productId: selectedSale.id, quantity: Number(saleQuantity), sellUnitPaise: saleKind === "free" ? 0 : paise(salePrice || moneyInput(selectedSale.sellPricePaise)), supplierUnitPaise: saleKind === "free" ? selectedSale.supplierPricePaise : paise(saleSupplierAmount || moneyInput(selectedSale.supplierPricePaise)), recipientType: saleKind === "free" ? recipientType : null, recipientName: saleKind === "free" ? recipientName : "" }, saleKind === "free" ? "Free item recorded." : "Sale recorded.");
              if (saved) { setSaleQuantity("1"); setSalePrice(""); setSaleSupplierAmount(""); setRecipientName(""); setSaleKind("sale"); setActiveForm(null); }
            })}>
              <label>Type<select value={saleKind} onChange={(event) => { setSaleKind(event.target.value as typeof saleKind); setSalePrice(""); setSaleSupplierAmount(""); }}><option value="sale">Paid sale</option><option value="free">Free item for me or family</option></select></label>
              <label>Product<select required value={selectedSale?.id ?? ""} onChange={(event) => { setSaleProduct(event.target.value); setSalePrice(""); setSaleSupplierAmount(""); }}>{activeProducts.map((product) => <option key={product.id} value={product.id}>{product.name} · {product.stock} left</option>)}</select></label>
              <label>Units {saleKind === "free" ? "taken" : "sold"}<input type="number" step="1" min="1" required value={saleQuantity} onChange={(event) => setSaleQuantity(event.target.value)} /></label>
              {saleKind === "free" && <div className="supplement-fields"><label>For whom?<select value={recipientType} onChange={(event) => setRecipientType(event.target.value as typeof recipientType)}><option value="me">Me</option><option value="family">Family member</option></select></label><label>Recipient name<input required maxLength={80} value={recipientName} onChange={(event) => setRecipientName(event.target.value)} /></label></div>}
              {saleKind === "sale" ? <div className="supplement-fields"><label>Actual selling price per unit ₹<input type="number" step="0.01" min="0" required value={salePrice || (selectedSale ? moneyInput(selectedSale.sellPricePaise) : "")} onChange={(event) => setSalePrice(event.target.value)} /></label><label>Supplier amount per unit ₹<input type="number" step="0.01" min="0" required value={saleSupplierAmount || (selectedSale ? moneyInput(selectedSale.supplierPricePaise) : "")} onChange={(event) => setSaleSupplierAmount(event.target.value)} /></label></div> : <p>Supplier amount owed: <strong>{selectedSale ? rupees(selectedSale.supplierPricePaise * Number(saleQuantity || 0)) : rupees(0)}</strong></p>}
              <div className="actions"><button className="primary" disabled={busy || !selectedSale}>{saleKind === "free" ? "Record free item" : "Record sale"}</button><button type="button" disabled={busy} onClick={closeForm}>Cancel</button></div>
            </form>
          </section>}
          {activeForm === "settlement" && <section className="supplement-form-section"><h2 id="supplement-modal-title">Pay {desk.supplierName}</h2><p>Record an amount you have actually paid. The payable balance then decreases.</p>
            <form onSubmit={(event) => handleSubmit(event, async () => {
              const saved = await save({ action: "settlement", amountPaise: paise(settlementAmount), method: settlementMethod, note: settlementNote }, "Supplier payment recorded.");
              if (saved) { setSettlementAmount(""); setSettlementNote(""); setActiveForm(null); }
            })}>
              <label>Amount paid ₹<input type="number" step="0.01" min="0.01" max={moneyInput(desk.summary.payablePaise)} required value={settlementAmount} onChange={(event) => setSettlementAmount(event.target.value)} /></label>
              <label>Method<select value={settlementMethod} onChange={(event) => setSettlementMethod(event.target.value)}><option>UPI</option><option>Cash</option><option>Bank transfer</option></select></label>
              <label>Reference or note (optional)<input maxLength={300} value={settlementNote} onChange={(event) => setSettlementNote(event.target.value)} /></label>
              <div className="actions"><button className="primary" disabled={busy || desk.summary.payablePaise <= 0}>Record payment</button><button type="button" disabled={busy} onClick={closeForm}>Cancel</button></div>
            </form>
          </section>}
          </div>
        </div>}

        <section className="card pad"><div className="supplement-section-title"><div><h2>Products and stock</h2><p>Remaining units include receipts, returns, adjustments, and sales.</p></div></div>
          {desk.products.length ? <PaginatedRows<SupplementDesk["products"][number]> rows={desk.products} label="Products and stock pages">{(pageRows) => <div className="scroll"><table><thead><tr><th>Product</th><th>Remaining</th>{desk.role === "owner" && <th>Selling price</th>}<th>Supplier amount</th>{desk.role === "owner" && <><th>Commission/unit</th><th>Action</th></>}</tr></thead><tbody>{pageRows.map((product) => <tr key={product.id}><td><div className="supplement-product-identity">{product.imageUpdatedAt ? <Image unoptimized src={`/api/supplements/${product.id}/image?v=${encodeURIComponent(product.imageUpdatedAt)}`} alt="" width={48} height={48} /> : <span className="supplement-product-placeholder" aria-hidden="true">{product.name.charAt(0).toUpperCase()}</span>}<span><strong>{product.name}</strong><small>{product.sku || "No SKU"}{!product.active && " · Inactive"}</small></span></div></td><td><strong>{product.stock}</strong></td>{"sellPricePaise" in product && <td>{rupees(product.sellPricePaise)}</td>}<td>{rupees(product.supplierPricePaise)}</td>{"sellPricePaise" in product && <><td>{rupees(product.sellPricePaise - product.supplierPricePaise)}</td><td><button className="plain" onClick={() => editProduct(product)}>Edit</button></td></>}</tr>)}</tbody></table></div>}</PaginatedRows> : <p>No products yet. {desk.role === "owner" ? "Add the first product above, then receive stock." : "The owner will add products and stock here."}</p>}
        </section>

        <div className="supplement-history-grid">
          <section className="card pad"><h2>{desk.role === "owner" ? "Sales and free items" : "Units supplied"}</h2><p>{desk.role === "owner" ? "Recent stock taken, with the amounts recorded at the time." : "Recent units taken from your stock and their supplier amounts."}</p>{desk.sales.length ? <PaginatedRows<SupplementDesk["sales"][number]> rows={desk.sales} label="Supplement sales or supply pages">{(pageRows) => <div className="supplement-history">{pageRows.map((sale) => <div className="history" key={sale.id}><div className="supplement-record"><strong>{sale.productName} × {sale.quantity}</strong><strong>{"sellUnitPaise" in sale ? sale.kind === "free" ? "Free" : rupees(sale.quantity * sale.sellUnitPaise) : rupees(sale.quantity * sale.supplierUnitPaise)}</strong></div><small>{date(sale.soldOn)}{"sellUnitPaise" in sale && <> · {sale.kind === "free" ? `For ${sale.recipientType === "me" ? "me" : "family member"}${sale.recipientName ? ` (${sale.recipientName})` : ""} · Supplier ${rupees(sale.quantity * sale.supplierUnitPaise)}` : `Supplier ${rupees(sale.quantity * sale.supplierUnitPaise)} · Commission ${rupees(sale.quantity * (sale.sellUnitPaise - sale.supplierUnitPaise))}`}</>}</small>{sale.voidedAt ? <small>Corrected{"voidReason" in sale ? `: ${sale.voidReason}` : ""}</small> : "sellUnitPaise" in sale && <button className="plain" onClick={() => { setCorrection({ action: "voidSale", recordId: sale.id, free: sale.kind === "free" }); setCorrectionReason(""); }}>Correct {sale.kind === "free" ? "free item" : "sale"}</button>}</div>)}</div>}</PaginatedRows> : <p>No units supplied yet.</p>}</section>
          <section className="card pad"><h2>Payments to supplier</h2><p>Only payments actually made reduce the payable balance.</p>{desk.settlements.length ? <PaginatedRows<SupplementDesk["settlements"][number]> rows={desk.settlements} label="Supplier payments pages">{(pageRows) => <div className="supplement-history">{pageRows.map((payment) => <div className="history" key={payment.id}><div className="supplement-record"><strong>{rupees(payment.amountPaise)}</strong><span>{payment.method}</span></div><small>{date(payment.paidOn)}{"note" in payment && payment.note && ` · ${payment.note}`}</small>{payment.voidedAt ? <small>Corrected{"voidReason" in payment ? `: ${payment.voidReason}` : ""}</small> : "note" in payment && <button className="plain" onClick={() => { setCorrection({ action: "voidSettlement", recordId: payment.id }); setCorrectionReason(""); }}>Correct payment</button>}</div>)}</div>}</PaginatedRows> : <p>No supplier payments recorded.</p>}</section>
        </div>
        {ownerDesk && <section className="card pad"><h2>Stock movement history</h2>{ownerDesk.movements.length ? <PaginatedRows rows={ownerDesk.movements} label="Stock movements pages">{(pageRows) => <div className="supplement-history">{pageRows.map((movement) => <div className="history" key={movement.id}><div className="supplement-record"><strong>{movement.productName}</strong><strong>{movement.delta > 0 ? "+" : ""}{movement.delta} units</strong></div><small>{movement.kind} · {date(movement.recordedAt)}{movement.note && ` · ${movement.note}`}</small></div>)}</div>}</PaginatedRows> : <p>No stock movements recorded.</p>}</section>}
      </div>
    </main>
    {correction && <div className="modal-backdrop"><div className="modal card pad" role="dialog" aria-modal="true" aria-label="Correct record"><h2>Correct record</h2><p>The original record stays in the history with your reason. {correction.action === "voidSale" ? `The ${correction.free ? "free item" : "sale"} will no longer count, and its units return to stock.` : "The payment will no longer reduce the supplier balance."}</p><form onSubmit={(event) => handleSubmit(event, async () => { const saved = await save({ ...correction, reason: correctionReason }, "Record corrected."); if (saved) setCorrection(null); })}><label>Reason<input required maxLength={300} value={correctionReason} onChange={(event) => setCorrectionReason(event.target.value)} /></label><div className="actions"><button className="danger" disabled={busy}>Confirm correction</button><button type="button" onClick={() => setCorrection(null)}>Cancel</button></div></form></div></div>}
  </div>;
}
