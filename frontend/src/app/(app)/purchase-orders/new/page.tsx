"use client";
import { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { suppliers, products, purchaseOrders, type Supplier, type Product, type PurchaseOrder } from "@/lib/procurement";
import { Button, Card, Field, Input, Select, Textarea, PageHeader, Breadcrumbs, Banner, Icon } from "@/components/ui";
import POSteps from "@/components/POSteps";

type Line = { productId: string; quantity: number; unitPrice: number };

// Suggest the next order number: PO-001, PO-002, ...
function nextNumber(orders: PurchaseOrder[]) {
  const numbers = orders.map((o) => Number(o.orderNumber.match(/(\d+)$/)?.[1] ?? 0)); // the digits at the end
  const next = Math.max(0, ...numbers) + 1;
  return `PO-${String(next).padStart(3, "0")}`;
}

function NewPOForm() {
  const router = useRouter();
  const params = useSearchParams();

  const [loading, setLoading] = useState(true);
  const [supList, setSupList] = useState<Supplier[]>([]);
  const [proList, setProList] = useState<Product[]>([]);
  const [supplierId, setSupplierId] = useState(params.get("supplier") ?? "");
  const [orderNumber, setOrderNumber] = useState("");
  const [notes, setNotes] = useState("");
  const [isDropship, setIsDropship] = useState(false);
  const [lines, setLines] = useState<Line[]>([{ productId: "", quantity: 1, unitPrice: 0 }]);
  const [err, setErr] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    Promise.all([suppliers.list("active"), products.list(), purchaseOrders.list()])
      .then(([s, p, orders]) => {
        setSupList(s);
        setProList(p.filter((x) => x.isActive));
        setOrderNumber(nextNumber(orders));
      })
      .catch((e) => setErr(`${e.message}. Refresh the page to try again.`))
      .finally(() => setLoading(false));
  }, []);

  const setLine = (i: number, patch: Partial<Line>) =>
    setLines((prev) => prev.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));

  // Choosing a product also fills in its cost price. The user can still change it.
  const chooseProduct = (i: number, productId: string) => {
    const product = proList.find((p) => p.id === productId);
    setLine(i, { productId, unitPrice: Number(product?.costPrice ?? 0) });
  };

  const total = useMemo(() => lines.reduce((s, l) => s + (l.quantity * l.unitPrice || 0), 0), [lines]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr("");
    if (!supplierId) return setErr("Choose a supplier.");
    if (!orderNumber.trim()) return setErr("Order number is required.");
    if (lines.some((l) => !l.productId)) return setErr("Choose a product on every line, or remove the empty line.");
    if (lines.some((l) => !Number.isInteger(l.quantity) || l.quantity <= 0)) return setErr("Quantity must be a whole number above 0.");
    setSaving(true);
    try {
      const po = await purchaseOrders.create({
        supplierId, orderNumber: orderNumber.trim(), notes: notes || undefined, isDropship, lines,
      });
      router.push(`/purchase-orders/${po.id}`);
    } catch (e: any) { setErr(e.message); setSaving(false); }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-4">
      <div>
        <Breadcrumbs items={["Procurement", "Purchase Orders", "New"]} />
        <PageHeader title="New Purchase Order" desc="Write down what you want to buy from a supplier." />
      </div>

      <POSteps status="NEW" text="fill in this form. Nothing is ordered until you submit it in step 2." />

      {err && <Banner>{err}</Banner>}
      {!loading && supList.length === 0 && !err && <Banner tone="amber">You have no active suppliers yet. Add one on the Suppliers page first.</Banner>}
      {!loading && proList.length === 0 && !err && <Banner tone="amber">You have no products yet. Add one on the Products page first.</Banner>}

      <form onSubmit={submit} className="space-y-4">
        <Card className="p-5 space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <Field label="Supplier *">
              <Select value={supplierId} onChange={(e: any) => setSupplierId(e.target.value)} disabled={loading}>
                <option value="">{loading ? "Loading…" : "Choose supplier…"}</option>
                {supList.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </Select>
            </Field>
            <Field label="Order number *" hint="Filled in for you. You can change it.">
              <Input placeholder="PO-001" value={orderNumber} onChange={(e: any) => setOrderNumber(e.target.value)} disabled={loading} />
            </Field>
          </div>
          <Field label="Notes"><Textarea rows={2} placeholder="Optional internal notes" value={notes} onChange={(e: any) => setNotes(e.target.value)} /></Field>
          <label className="flex items-center gap-2 text-sm" style={{ color: "var(--text-muted)" }}>
            <input type="checkbox" checked={isDropship} onChange={(e) => setIsDropship(e.target.checked)} />
            Dropship: the supplier sends the goods straight to your customer, so your stock does not change.
          </label>
        </Card>

        <Card className="p-5">
          <h2 className="font-semibold mb-3">What are you buying?</h2>
          <div className="space-y-4">
            {lines.map((l, i) => {
              const product = proList.find((p) => p.id === l.productId);
              return (
                <div key={i} className="grid grid-cols-2 sm:grid-cols-[1fr_90px_110px_90px_40px] gap-2 items-end">
                  <div className="col-span-2 sm:col-span-1">
                    <Field label="Product">
                      <Select value={l.productId} onChange={(e: any) => chooseProduct(i, e.target.value)} disabled={loading}>
                        <option value="">{loading ? "Loading…" : "Choose product…"}</option>
                        {proList.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.sku}</option>)}
                      </Select>
                    </Field>
                  </div>
                  <Field label={product?.unit ? `Qty (${product.unit.abbreviation})` : "Qty"}>
                    <Input type="number" min={1} step={1} value={l.quantity || ""} onChange={(e: any) => setLine(i, { quantity: Number(e.target.value) })} />
                  </Field>
                  <Field label="Price each">
                    <Input type="number" step="any" min={0} value={l.unitPrice} onChange={(e: any) => setLine(i, { unitPrice: Number(e.target.value) })} />
                  </Field>
                  <div>
                    <span className="label">Total</span>
                    <p className="text-sm font-medium py-2.5">${(l.quantity * l.unitPrice || 0).toFixed(2)}</p>
                  </div>
                  <button type="button" aria-label="Remove line" onClick={() => setLines(lines.filter((_, x) => x !== i))}
                    className="btn btn-outline btn-sm mb-0.5" disabled={lines.length === 1}><Icon.close /></button>
                  {product && Number(product.costPrice) === 0 && (
                    <p className="col-span-full text-xs" style={{ color: "var(--amber)" }}>
                      {product.name} has no cost price yet. Type the price here. It is saved on the product when you receive the goods.
                    </p>
                  )}
                </div>
              );
            })}
          </div>
          <div className="flex items-center justify-between mt-4 pt-4 border-t" style={{ borderColor: "var(--border)" }}>
            <Button type="button" variant="outline" size="sm" onClick={() => setLines([...lines, { productId: "", quantity: 1, unitPrice: 0 }])}>
              <Icon.plus /> Add line
            </Button>
            <span className="text-sm" style={{ color: "var(--text-muted)" }}>Order total: <b className="text-base" style={{ color: "var(--text)" }}>${total.toFixed(2)}</b></span>
          </div>
        </Card>

        <div className="flex gap-2 justify-end">
          <Button type="button" variant="outline" onClick={() => router.back()} disabled={saving}>Cancel</Button>
          <Button type="submit" disabled={saving || loading}>{saving ? "Creating…" : "Create order →"}</Button>
        </div>
      </form>
    </div>
  );
}

export default function NewPOPage() {
  return <Suspense fallback={<div className="p-6">Loading…</div>}><NewPOForm /></Suspense>;
}