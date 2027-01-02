"use client";
import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { customers, products, salesOrders, type Customer, type Product, type SalesOrder } from "@/lib/procurement";
import { Button, Card, Field, Input, Select, Textarea, PageHeader, Breadcrumbs, Banner, Icon } from "@/components/ui";
import POSteps, { SALES_STEPS } from "@/components/POSteps";

type Line = { productId: string; quantity: number; unitPrice: number };
const emptyLine: Line = { productId: "", quantity: 1, unitPrice: 0 };

// Suggest the next order number: SO-001, SO-002, ...
function nextNumber(orders: SalesOrder[]) {
  const numbers = orders.map((o) => Number(o.orderNumber.match(/(\d+)$/)?.[1] ?? 0)); // the digits at the end
  return `SO-${String(Math.max(0, ...numbers) + 1).padStart(3, "0")}`;
}

function NewSalesOrderForm() {
  const router = useRouter();
  const params = useSearchParams();

  const [loading, setLoading] = useState(true);
  const [customerList, setCustomerList] = useState<Customer[]>([]);
  const [productList, setProductList] = useState<Product[]>([]);
  const [promised, setPromised] = useState<Record<string, number>>({}); // productId -> already promised to others
  const [customerId, setCustomerId] = useState(params.get("customer") ?? "");
  const [orderNumber, setOrderNumber] = useState("");
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<Line[]>([emptyLine]);
  const [err, setErr] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    Promise.all([customers.list(), products.list(), salesOrders.list()])
      .then(([c, p, orders]) => {
        setCustomerList(c.filter((x) => x.isActive));
        setProductList(p.filter((x) => x.isActive));
        setOrderNumber(nextNumber(orders));

        // Count what confirmed orders have already promised
        const taken: Record<string, number> = {};
        for (const order of orders) {
          if (order.status !== "CONFIRMED") continue;
          for (const line of order.lines) taken[line.productId] = (taken[line.productId] ?? 0) + line.quantity;
        }
        setPromised(taken);
      })
      .catch((e) => setErr(`${e.message}. Refresh the page to try again.`))
      .finally(() => setLoading(false));
  }, []);

  const setLine = (i: number, patch: Partial<Line>) =>
    setLines((prev) => prev.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));

  // Choosing a product also fills in its selling price. The user can still change it.
  const chooseProduct = (i: number, productId: string) => {
    const product = productList.find((p) => p.id === productId);
    setLine(i, { productId, unitPrice: Number(product?.sellingPrice ?? 0) });
  };

  const free = (p: Product) => Math.max(0, p.quantity - (promised[p.id] ?? 0));
  const total = lines.reduce((s, l) => s + (l.quantity * l.unitPrice || 0), 0);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr("");
    if (!customerId) return setErr("Choose a customer.");
    if (!orderNumber.trim()) return setErr("Order number is required.");
    if (lines.some((l) => !l.productId)) return setErr("Choose a product on every line, or remove the empty line.");
    if (lines.some((l) => !Number.isInteger(l.quantity) || l.quantity <= 0)) return setErr("Quantity must be a whole number above 0.");
    setSaving(true);
    try {
      const order = await salesOrders.create({ customerId, orderNumber: orderNumber.trim(), notes: notes || undefined, lines });
      router.push(`/sales-orders/${order.id}`);
    } catch (e: any) { setErr(e.message); setSaving(false); }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-4">
      <div>
        <Breadcrumbs items={["Sales", "Sales Orders", "New"]} />
        <PageHeader title="New Sales Order" desc="Write down what a customer wants to buy." />
      </div>

      <POSteps steps={SALES_STEPS} status="NEW" text="fill in this form. Your stock does not change until you ship the order." />

      {err && <Banner>{err}</Banner>}
      {!loading && customerList.length === 0 && !err && <Banner tone="amber">You have no active customers yet. Add one on the Customers page first.</Banner>}
      {!loading && productList.length === 0 && !err && <Banner tone="amber">You have no products yet. Add one on the Products page first.</Banner>}

      <form onSubmit={submit} className="space-y-4">
        <Card className="p-5 space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <Field label="Customer *">
              <Select value={customerId} onChange={(e: any) => setCustomerId(e.target.value)} disabled={loading}>
                <option value="">{loading ? "Loading…" : "Choose customer…"}</option>
                {customerList.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
            </Field>
            <Field label="Order number *" hint="Filled in for you. You can change it.">
              <Input placeholder="SO-001" value={orderNumber} onChange={(e: any) => setOrderNumber(e.target.value)} disabled={loading} />
            </Field>
          </div>
          <Field label="Notes"><Textarea rows={2} placeholder="Optional internal notes" value={notes} onChange={(e: any) => setNotes(e.target.value)} /></Field>
        </Card>

        <Card className="p-5">
          <h2 className="font-semibold mb-3">What is the customer buying?</h2>
          <div className="space-y-4">
            {lines.map((l, i) => {
              const product = productList.find((p) => p.id === l.productId);
              const notEnough = product && l.quantity > free(product);
              return (
                <div key={i} className="grid grid-cols-2 sm:grid-cols-[1fr_90px_110px_90px_40px] gap-2 items-end">
                  <div className="col-span-2 sm:col-span-1">
                    <Field label="Product">
                      <Select value={l.productId} onChange={(e: any) => chooseProduct(i, e.target.value)} disabled={loading}>
                        <option value="">{loading ? "Loading…" : "Choose product…"}</option>
                        {productList.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.sku} ({free(p)} free)</option>)}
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
                    className="btn btn-danger btn-sm mb-0.5" disabled={lines.length === 1}><Icon.close /></button>
                  {notEnough && (
                    <p className="col-span-full text-xs" style={{ color: "var(--red)" }}>
                      Only {free(product)} free to sell. You can save this draft, but you cannot confirm it until you have more stock.
                    </p>
                  )}
                  {product && Number(product.sellingPrice) === 0 && (
                    <p className="col-span-full text-xs" style={{ color: "var(--amber)" }}>
                      {product.name} has no selling price yet. Type it here, or save it on the Products page so it is filled in next time.
                    </p>
                  )}
                </div>
              );
            })}
          </div>
          <div className="flex items-center justify-between mt-4 pt-4 border-t" style={{ borderColor: "var(--border)" }}>
            <Button type="button" variant="outline" size="sm" onClick={() => setLines([...lines, emptyLine])}><Icon.plus /> Add line</Button>
            <span className="text-sm" style={{ color: "var(--text-muted)" }}>Order total: <b className="text-base" style={{ color: "var(--text)" }}>${total.toFixed(2)}</b></span>
          </div>
        </Card>

        <div className="flex gap-2 justify-end">
          <Button type="button" variant="danger" onClick={() => router.back()} disabled={saving}>Cancel</Button>
          <Button type="submit" disabled={saving || loading}>{saving ? "Creating…" : "Create order →"}</Button>
        </div>
      </form>
    </div>
  );
}

export default function NewSalesOrderPage() {
  return <Suspense fallback={<div className="p-6">Loading…</div>}><NewSalesOrderForm /></Suspense>;
}