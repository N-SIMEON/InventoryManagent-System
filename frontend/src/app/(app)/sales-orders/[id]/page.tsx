"use client";
import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { salesOrders, stock, locations, type SalesOrder, type StockRow, type Location } from "@/lib/procurement";
import {
  Button, Card, Table, Badge, PageHeader, Breadcrumbs, Banner, useAsync, Field, Input, Select,
  SkeletonRows, SlideOver, Toast, ConfirmDialog,
} from "@/components/ui";
import POSteps, { SALES_STEPS } from "@/components/POSteps";

const TONE: Record<string, string> = { DRAFT: "slate", CONFIRMED: "blue", SHIPPED: "green", CANCELLED: "red" };
const HEAD = ["Product", "Quantity", "Price each", "Total"];

export default function SalesOrderPage() {
  const { id } = useParams<{ id: string }>();
  const { data: order, error, reload } = useAsync<SalesOrder>(() => salesOrders.get(id), [id]);
  const [busy, setBusy] = useState(""); // which button is working now, "" = none
  const [askCancel, setAskCancel] = useState(false);
  const [shipping, setShipping] = useState(false); // is the ship form open?
  const [toast, setToast] = useState({ message: "", tone: "green" });

  // Runs one action: shows the loader, then a message, then the new data
  const act = async (name: string, fn: () => Promise<unknown>, okText: string) => {
    setBusy(name);
    try {
      await fn();
      setToast({ message: okText, tone: "green" });
      reload();
    } catch (e: any) { setToast({ message: e.message, tone: "red" }); }
    finally { setBusy(""); setAskCancel(false); }
  };

  if (!order) {
    return (
      <div className="max-w-4xl mx-auto">
        {error
          ? <Banner>{error} <button onClick={reload} className="underline">Try again</button></Banner>
          : <Card><Table head={HEAD}><SkeletonRows cols={4} rows={3} /></Table></Card>}
      </div>
    );
  }

  const total = Number(order.totalAmount);
  const cost = order.lines.reduce((sum, l) => sum + l.quantity * Number(l.unitCost), 0);
  const costMissing = order.lines.some((l) => Number(l.unitCost) === 0);

  // What should the user do now?
  const nextText: Record<string, string> = {
    DRAFT: "check the order, then confirm it. Confirming keeps the stock for this customer.",
    CONFIRMED: "pack the goods. When they leave, click Ship and your stock goes down.",
    SHIPPED: `the goods left on ${new Date(order.shippedAt ?? order.createdAt).toLocaleDateString()}.`,
  };

  return (
    <div className="max-w-4xl mx-auto space-y-5">
      <div>
        <Breadcrumbs items={["Sales", "Sales Orders", order.orderNumber]} />
        <PageHeader title={order.orderNumber} desc={`Customer: ${order.customer?.name ?? "—"} · Total: $${total.toFixed(2)}`}
          action={<Badge tone={TONE[order.status]}>{order.status}</Badge>} />
      </div>

      <POSteps steps={SALES_STEPS} status={order.status} text={nextText[order.status]}>
        {order.status === "DRAFT" && (
          <Button disabled={!!busy} onClick={() => act("confirm", () => salesOrders.confirm(order.id), "Order confirmed")}>
            {busy === "confirm" ? "Confirming…" : "Confirm order"}
          </Button>
        )}
        {order.status === "CONFIRMED" && <Button onClick={() => setShipping(true)}>Ship goods →</Button>}
        {order.status === "SHIPPED" && <Link href="/stock" className="btn btn-primary">See your stock →</Link>}
      </POSteps>

      {order.status === "CANCELLED" && <Banner>This order was cancelled. Nothing more to do.</Banner>}
      {order.notes && <Card className="px-4 py-3"><p className="text-sm"><b>Notes:</b> {order.notes}</p></Card>}

      <Card>
        <Table head={HEAD}>
          {order.lines.map((l) => (
            <tr key={l.id} className="row">
              <td className="td">
                <div className="font-medium">{l.product?.name ?? "Product"}</div>
                <div className="text-xs" style={{ color: "var(--text-faint)" }}>{l.product?.sku}</div>
              </td>
              <td className="td">{l.quantity}</td>
              <td className="td">${Number(l.unitPrice).toFixed(2)}</td>
              <td className="td">${Number(l.lineTotal).toFixed(2)}</td>
            </tr>
          ))}
        </Table>
        {order.status === "SHIPPED" && (
          <div className="px-4 py-3 text-sm flex flex-wrap gap-x-6 gap-y-1">
            <span>Sold for <b>${total.toFixed(2)}</b></span>
            <span>Cost you <b>${cost.toFixed(2)}</b></span>
            <span>Profit <b style={{ color: total - cost >= 0 ? "var(--green)" : "var(--red)" }}>${(total - cost).toFixed(2)}</b></span>
            {costMissing && <span style={{ color: "var(--amber)" }}>A product had no cost price, so the real profit is lower.</span>}
          </div>
        )}
      </Card>

      <div className="flex justify-between">
        <Link href="/sales-orders" className="btn btn-outline btn-sm">← All orders</Link>
        {(order.status === "DRAFT" || order.status === "CONFIRMED") && (
          <Button variant="danger" size="sm" disabled={!!busy} onClick={() => setAskCancel(true)}>Cancel order</Button>
        )}
      </div>

      {shipping && (
        <ShipForm order={order} onClose={() => setShipping(false)}
          onDone={() => { setShipping(false); setToast({ message: "Goods shipped", tone: "green" }); reload(); }} />
      )}
      <ConfirmDialog
        open={askCancel}
        title={`Cancel ${order.orderNumber}?`}
        desc="You cannot undo this. The stock becomes free to sell again."
        confirmLabel="Cancel order"
        cancelLabel="Keep it"
        busy={busy === "cancel"}
        onConfirm={() => act("cancel", () => salesOrders.cancel(order.id), "Order cancelled")}
        onClose={() => setAskCancel(false)}
      />
      <Toast message={toast.message} tone={toast.tone} onClose={() => setToast({ ...toast, message: "" })} />
    </div>
  );
}

// Side panel: where do the goods leave from, and which serial numbers?
function ShipForm({ order, onClose, onDone }: { order: SalesOrder; onClose: () => void; onDone: () => void }) {
  const rows = useAsync<StockRow[]>(() => stock.list(), []);
  const places = useAsync<Location[]>(() => locations.list(), []);
  const [chosen, setChosen] = useState(""); // the location the user picked
  const [serials, setSerials] = useState<Record<string, string>>({}); // lineId -> "SN-1, SN-2"
  const [err, setErr] = useState("");
  const [saving, setSaving] = useState(false);

  const loading = !rows.data || !places.data;
  const loadError = rows.error || places.error;
  const inPlace = (productId: string, placeId: string) =>
    rows.data?.find((r) => r.id === productId)?.levels.find((l) => l.locationId === placeId)?.quantity ?? 0;

  // The same product can be on two lines, so add them up
  const needed = (productId: string) => order.lines.filter((l) => l.productId === productId).reduce((s, l) => s + l.quantity, 0);
  const hasAll = (placeId: string) => order.lines.every((l) => inPlace(l.productId, placeId) >= needed(l.productId));

  // Start with a location that has everything
  const list = places.data ?? [];
  const locationId = chosen || (list.find((p) => hasAll(p.id)) ?? list[0])?.id || "";

  const ship = async (e: React.FormEvent) => {
    e.preventDefault(); setErr("");
    const serialLists: Record<string, string[]> = {};
    for (const line of order.lines) {
      if (line.product?.trackingType !== "SERIAL") continue;
      const numbers = (serials[line.id] ?? "").split(",").map((s) => s.trim()).filter(Boolean);
      if (numbers.length !== line.quantity) return setErr(`Type ${line.quantity} serial number(s) for ${line.product.name}.`);
      serialLists[line.id] = numbers;
    }
    setSaving(true);
    try {
      await salesOrders.ship(order.id, { locationId, serials: serialLists });
      onDone();
    } catch (e: any) { setErr(e.message); setSaving(false); }
  };

  return (
    <SlideOver
      open
      onClose={() => !saving && onClose()}
      title={`Ship ${order.orderNumber}`}
      footer={<>
        <Button variant="danger" onClick={onClose} disabled={saving}>Cancel</Button>
        <Button type="submit" form="ship-form" disabled={saving || loading || !hasAll(locationId)}>{saving ? "Shipping…" : "Ship goods"}</Button>
      </>}
    >
      <form id="ship-form" onSubmit={ship} noValidate className="space-y-4">
        {(err || loadError) && <Banner>{err || loadError}</Banner>}

        <Field label="The goods leave from *">
          <Select value={locationId} onChange={(e: any) => setChosen(e.target.value)} disabled={loading}>
            {loading && <option value="">Loading…</option>}
            {list.map((p) => <option key={p.id} value={p.id}>{p.name}{hasAll(p.id) ? "" : " (not enough stock)"}</option>)}
          </Select>
        </Field>

        {order.lines.map((l) => (
          <div key={l.id} className="card p-3 text-sm space-y-2">
            <div className="flex justify-between gap-3">
              <span className="font-medium">{l.product?.name}</span>
              <span>Send <b>{l.quantity}</b></span>
            </div>
            {!loading && (
              <p className="text-xs" style={{ color: inPlace(l.productId, locationId) >= needed(l.productId) ? "var(--text-muted)" : "var(--red)" }}>
                {inPlace(l.productId, locationId)} in this location
              </p>
            )}
            {l.product?.trackingType === "LOT" && (
              <p className="text-xs" style={{ color: "var(--text-muted)" }}>The lot that expires first is used first.</p>
            )}
            {l.product?.trackingType === "SERIAL" && (
              <Field label="Serial numbers *" hint="Put a comma between them.">
                <Input value={serials[l.id] ?? ""} onChange={(e: any) => setSerials({ ...serials, [l.id]: e.target.value })} placeholder="SN-1001, SN-1002" />
              </Field>
            )}
          </div>
        ))}

        {!loading && !hasAll(locationId) && (
          <Banner tone="amber">This location does not have enough. Choose another one, or move the goods together first in Stock → Move.</Banner>
        )}
      </form>
    </SlideOver>
  );
}