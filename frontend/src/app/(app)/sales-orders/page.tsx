"use client";
import { useState } from "react";
import Link from "next/link";
import { salesOrders, type SalesOrder } from "@/lib/procurement";
import {
  Card, Table, Badge, EmptyState, StatCard, PageHeader, Breadcrumbs,
  SkeletonRows, Banner, Icon, useAsync, Input,
} from "@/components/ui";

const TONE: Record<string, string> = { DRAFT: "slate", CONFIRMED: "blue", SHIPPED: "green", CANCELLED: "red" };
// What the button says: the next thing to do for this order
const NEXT: Record<string, string> = { DRAFT: "Confirm →", CONFIRMED: "Ship →" };
const HEAD = ["Order", "Customer", "Status", "Items", "Total", ""];

export default function SalesOrdersPage() {
  const { data, loading, error, reload } = useAsync<SalesOrder[]>(() => salesOrders.list(), []);
  const list = data ?? [];
  const firstLoad = loading && !data;
  const [status, setStatus] = useState("");
  const [q, setQ] = useState("");

  const rows = list.filter((o) =>
    (!status || o.status === status) &&
    `${o.orderNumber} ${o.customer?.name ?? ""}`.toLowerCase().includes(q.toLowerCase())
  );
  const count = (s: string) => list.filter((o) => o.status === s).length;
  const sold = list.filter((o) => o.status === "SHIPPED").reduce((sum, o) => sum + Number(o.totalAmount), 0);

  return (
    <div className="max-w-5xl mx-auto">
      <Breadcrumbs items={["Sales", "Sales Orders"]} />
      <PageHeader title="Sales Orders" desc="Track selling from draft to shipped."
        action={<Link href="/sales-orders/new" className="btn btn-primary"><Icon.plus /> New order</Link>} />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
        <StatCard label="Draft" value={firstLoad ? "…" : count("DRAFT")} icon={<Icon.truck />} tone="slate" />
        <StatCard label="To ship" value={firstLoad ? "…" : count("CONFIRMED")} icon={<Icon.truck />} tone="blue" />
        <StatCard label="Shipped" value={firstLoad ? "…" : count("SHIPPED")} icon={<Icon.truck />} tone="green" />
        <StatCard label="Total sold" value={firstLoad ? "…" : `$${sold.toLocaleString()}`} icon={<Icon.chart />} tone="amber" />
      </div>

      <Card>
        <div className="flex flex-col sm:flex-row gap-2 p-3 border-b" style={{ borderColor: "var(--border)" }}>
          <div className="relative flex-1">
            <span className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: "var(--text-faint)" }}><Icon.search /></span>
            <Input placeholder="Search order number or customer" value={q} onChange={(e: any) => setQ(e.target.value)} className="pl-9" />
          </div>
          <div className="flex gap-1 flex-wrap">
            {["", "DRAFT", "CONFIRMED", "SHIPPED", "CANCELLED"].map((s) => (
              <button key={s} onClick={() => setStatus(s)} className="btn btn-sm"
                style={status === s ? { background: "var(--surface-2)", color: "var(--text)" } : { background: "transparent", color: "var(--text-muted)" }}>
                {s ? s[0] + s.slice(1).toLowerCase() : "All"}
              </button>
            ))}
          </div>
        </div>

        {error && <div className="p-4"><Banner>{error} <button onClick={reload} className="underline">Try again</button></Banner></div>}

        {firstLoad ? (
          <Table head={HEAD}><SkeletonRows cols={6} /></Table>
        ) : error && !data ? null : rows.length === 0 ? (
          <EmptyState
            title={list.length === 0 ? "No sales orders yet" : "No orders match"}
            desc={list.length === 0 ? "Create your first order when a customer wants to buy." : "Try another search or filter."}
            action={list.length === 0 ? <Link href="/sales-orders/new" className="btn btn-primary"><Icon.plus /> New order</Link> : undefined}
          />
        ) : (
          <Table head={HEAD}>
            {rows.map((o) => (
              <tr key={o.id} className="row">
                <td className="td"><Link href={`/sales-orders/${o.id}`} className="font-medium hover:underline">{o.orderNumber}</Link></td>
                <td className="td" style={{ color: "var(--text-muted)" }}>{o.customer?.name ?? "—"}</td>
                <td className="td"><Badge tone={TONE[o.status]}>{o.status}</Badge></td>
                <td className="td">{o.lines.reduce((sum, l) => sum + l.quantity, 0)}</td>
                <td className="td">${Number(o.totalAmount).toFixed(2)}</td>
                <td className="td text-right"><Link href={`/sales-orders/${o.id}`} className="btn btn-ghost btn-sm">{NEXT[o.status] ?? "View"}</Link></td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </div>
  );
}