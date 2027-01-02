"use client";
import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { purchaseOrders, type PurchaseOrder, type POLine } from "@/lib/procurement";
import { Button, Card, Table, Badge, PageHeader, Breadcrumbs, Banner, useAsync, Field, Input, SkeletonRows, Toast, ConfirmDialog } from "@/components/ui";
import POSteps from "@/components/POSteps";
import DamageForm from "@/components/DamageForm";

const TONE: Record<string, string> = { DRAFT: "slate", SUBMITTED: "blue", PARTIALLY_RECEIVED: "amber", RECEIVED: "green", CANCELLED: "red" };
const QC_TONE: Record<string, string> = { PENDING: "amber", PASSED: "green", FAILED: "red" };
const HEAD = ["Product", "Ordered", "Received", "Price each", "Total", "Quality", ""];

export default function PODetailPage() {
  const { id } = useParams<{ id: string }>();
  const { data: po, loading, error, reload } = useAsync<PurchaseOrder>(() => purchaseOrders.get(id), [id]);
  const [busy, setBusy] = useState(""); // which button is working now, "" = none
  const [ask, setAsk] = useState<"cancel" | "close" | "cost" | null>(null); // which question is open
  const [damaged, setDamaged] = useState<POLine | null>(null); // the line with damaged goods
  const [toast, setToast] = useState({ message: "", tone: "green" });
  const [cost, setCost] = useState({ description: "", amount: "" });

  // Runs one action: shows the loader, then a message, then the new data
  const act = async (name: string, fn: () => Promise<unknown>, okText: string) => {
    setBusy(name);
    try {
      await fn();
      setToast({ message: okText, tone: "green" });
      if (name === "cost") setCost({ description: "", amount: "" });
      reload();
    } catch (e: any) { setToast({ message: e.message, tone: "red" }); }
    finally { setBusy(""); setAsk(null); }
  };

  if (!po) {
    return (
      <div className="max-w-4xl mx-auto">
        {error
          ? <Banner>{error} <button onClick={reload} className="underline">Try again</button></Banner>
          : <Card><Table head={HEAD}><SkeletonRows cols={7} rows={3} /></Table></Card>}
      </div>
    );
  }

  const ordered = po.lines.reduce((s, l) => s + l.quantity, 0);
  const received = po.lines.reduce((s, l) => s + l.receivedQty, 0);
  const hasReceived = po.status === "RECEIVED" || po.status === "PARTIALLY_RECEIVED";

  // What should the user do now?
  const nextText: Record<string, string> = {
    DRAFT: "check the lines below, then submit the order. After that you cannot change it.",
    SUBMITTED: `wait for ${po.supplier?.name ?? "the supplier"}. When the goods arrive, receive them here.`,
    PARTIALLY_RECEIVED: `${received} of ${ordered} arrived. Receive the other ${ordered - received} when they come, or close the order if they will not come.`,
    RECEIVED: po.isDropship ? "the goods went to your customer." : `${received} of ${ordered} items were added to your stock.`,
  };

  return (
    <div className="max-w-4xl mx-auto space-y-5">
      <div>
        <Breadcrumbs items={["Procurement", "Purchase Orders", po.orderNumber]} />
        <PageHeader title={po.orderNumber} desc={`Supplier: ${po.supplier?.name ?? "—"} · Total: $${po.totalAmount.toFixed(2)}`}
          action={<Badge tone={TONE[po.status] ?? "slate"}>{po.status.replace("_", " ")}</Badge>} />
      </div>

      <POSteps status={po.status} text={nextText[po.status]}>
        {po.status === "DRAFT" && (
          <Button disabled={!!busy} onClick={() => act("submit", () => purchaseOrders.submit(po.id), "Order submitted")}>
            {busy === "submit" ? "Submitting…" : "Submit order"}
          </Button>
        )}
        {po.status === "SUBMITTED" && <Link href={`/purchase-orders/${po.id}/receive`} className="btn btn-primary">Receive goods →</Link>}
        {po.status === "PARTIALLY_RECEIVED" && (
          <>
            <Button variant="danger" disabled={!!busy} onClick={() => setAsk("close")}>Close order</Button>
            <Link href={`/purchase-orders/${po.id}/receive`} className="btn btn-primary">Receive the rest →</Link>
          </>
        )}
        {po.status === "RECEIVED" && !po.isDropship && <Link href="/stock" className="btn btn-primary">See your stock →</Link>}
      </POSteps>

      {po.status === "CANCELLED" && <Banner>This order was cancelled. Nothing more to do.</Banner>}
      {po.notes && <Card className="px-4 py-3"><p className="text-sm"><b>Notes:</b> {po.notes}</p></Card>}

      <Card>
        <div className="px-4 py-3 border-b" style={{ borderColor: "var(--border)" }}>
          <h2 className="font-semibold">Lines and quality check</h2>
          {hasReceived && <p className="text-xs mt-1" style={{ color: "var(--text-muted)" }}>Look at the goods, then mark each line as good or damaged. You can do this when all the goods of a line are here.</p>}
        </div>
        <Table head={HEAD}>
          {po.lines.map((l) => (
            <tr key={l.id} className="row">
              <td className="td">
                <div className="font-medium">{l.product?.name ?? "Product"}</div>
                <div className="text-xs" style={{ color: "var(--text-faint)" }}>{l.product?.sku}</div>
              </td>
              <td className="td">{l.quantity}</td>
              <td className="td">{l.receivedQty}</td>
              <td className="td">${l.unitPrice.toFixed(2)}</td>
              <td className="td">${l.lineTotal.toFixed(2)}</td>
              <td className="td">{l.receivedQty > 0 ? <Badge tone={QC_TONE[l.qcStatus] ?? "slate"}>{l.qcStatus === "PENDING" ? "Not checked" : l.qcStatus === "PASSED" ? "Good" : "Damaged"}</Badge> : "—"}</td>
              <td className="td text-right">
                {l.receivedQty > 0 && l.qcStatus === "PENDING" && (l.receivedQty >= l.quantity || po.status === "RECEIVED") && (
                  <span className="inline-flex gap-1">
                    <button className="btn btn-ghost btn-sm" style={{ color: "var(--green)" }} disabled={!!busy}
                      onClick={() => act("pass" + l.id, () => purchaseOrders.qcPass(l.id), "Marked as good")}>{busy === "pass" + l.id ? "Saving…" : "Good"}</button>
                    <button className="btn btn-ghost btn-sm" style={{ color: "var(--red)" }} disabled={!!busy}
                      onClick={() => setDamaged(l)}>Damaged</button>
                  </span>
                )}
              </td>
            </tr>
          ))}
        </Table>
      </Card>

      {po.status === "RECEIVED" && (
        <Card className="p-5 space-y-3">
          <div>
            <h2 className="font-semibold">Extra costs</h2>
            <p className="text-xs mt-1" style={{ color: "var(--text-muted)" }}>Transport, customs or insurance. We spread it over the products of this order, so their cost price goes up.</p>
          </div>
          {(po.landedCosts?.length ?? 0) > 0 && (
            <ul className="text-sm space-y-1">
              {po.landedCosts!.map((c) => (
                <li key={c.id} className="flex justify-between border-b py-1.5" style={{ borderColor: "var(--border)" }}>
                  <span>{c.description}</span><span className="font-medium">${c.amount.toFixed(2)}</span>
                </li>
              ))}
            </ul>
          )}
          <div className="grid grid-cols-[1fr_120px_auto] gap-2 items-end">
            <Field label="Description"><Input placeholder="For example transport" value={cost.description} onChange={(e: any) => setCost({ ...cost, description: e.target.value })} /></Field>
            <Field label="Amount"><Input type="number" step="0.01" min="0" placeholder="0.00" value={cost.amount} onChange={(e: any) => setCost({ ...cost, amount: e.target.value })} /></Field>
            <Button variant="outline" disabled={!!busy || !cost.description.trim() || !(Number(cost.amount) > 0)}
              onClick={() => setAsk("cost")}>
              Add cost
            </Button>
          </div>
        </Card>
      )}

      <div className="flex justify-between">
        <Link href="/purchase-orders" className="btn btn-outline btn-sm">← All orders</Link>
        {(po.status === "DRAFT" || po.status === "SUBMITTED") && (
          <Button variant="danger" size="sm" disabled={!!busy} onClick={() => setAsk("cancel")}>Cancel order</Button>
        )}
      </div>

      <ConfirmDialog
        open={ask === "cancel"}
        title={`Cancel ${po.orderNumber}?`}
        desc="You cannot undo this. If you still need the goods, you must create a new order."
        confirmLabel="Cancel order"
        cancelLabel="Keep it"
        busy={busy === "cancel"}
        onConfirm={() => act("cancel", () => purchaseOrders.cancel(po.id), "Order cancelled")}
        onClose={() => setAsk(null)}
      />
      <ConfirmDialog
        open={ask === "close"}
        title={`Close ${po.orderNumber}?`}
        desc={`${ordered - received} items were not delivered. You will not be able to receive them on this order later.`}
        confirmLabel="Close order"
        cancelLabel="Keep it open"
        busy={busy === "close"}
        onConfirm={() => act("close", () => purchaseOrders.close(po.id), "Order closed")}
        onClose={() => setAsk(null)}
      />
      <ConfirmDialog
        open={ask === "cost"}
        title={`Add $${Number(cost.amount).toFixed(2)} for ${cost.description}?`}
        desc="The cost price of these products goes up now. You cannot undo this."
        confirmLabel="Add cost"
        busy={busy === "cost"}
        onConfirm={() => act("cost", () => purchaseOrders.addLandedCost(po.id, { description: cost.description.trim(), amount: Number(cost.amount) }), "Cost added")}
        onClose={() => setAsk(null)}
      />
      {damaged && (
        <DamageForm line={damaged} isDropship={po.isDropship} onClose={() => setDamaged(null)}
          onDone={() => { setDamaged(null); setToast({ message: "Damaged goods were taken out of the stock", tone: "green" }); reload(); }} />
      )}
      <Toast message={toast.message} tone={toast.tone} onClose={() => setToast({ ...toast, message: "" })} />
    </div>
  );
}