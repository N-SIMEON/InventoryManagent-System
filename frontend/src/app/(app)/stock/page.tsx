"use client";
import { useState } from "react";
import Link from "next/link";
import { stock, locations, type StockRow, type Location, type Movement } from "@/lib/procurement";
import {
  Button, Card, Table, Badge, EmptyState, StatCard, SlideOver, Select, Field, Input,
  PageHeader, Breadcrumbs, SkeletonRows, Banner, Icon, useAsync, Toast,
} from "@/components/ui";

// Friendly names for the movement types in the ledger
const TYPES: Record<string, string> = {
  RECEIPT: "Received", SALE: "Sold", ADJUSTMENT: "Adjusted",
  TRANSFER_IN: "Moved in", TRANSFER_OUT: "Moved out",
};

// How many of this product are in this location?
const inLocation = (row: StockRow, locationId: string) =>
  row.levels.find((l) => l.locationId === locationId)?.quantity ?? 0;

export default function StockPage() {
  const rows = useAsync<StockRow[]>(() => stock.list(), []);
  const places = useAsync<Location[]>(() => locations.list(), []);
  const history = useAsync<Movement[]>(() => stock.movements(), []);

  const [tab, setTab] = useState<"stock" | "history">("stock");
  const [q, setQ] = useState("");
  // Which form is open: null = none
  const [form, setForm] = useState<{ mode: "adjust" | "transfer" | "location"; row?: StockRow } | null>(null);
  const [toast, setToast] = useState("");

  const list = rows.data ?? [];
  const placeList = places.data ?? [];
  const shown = list.filter((r) => `${r.name} ${r.sku}`.toLowerCase().includes(q.toLowerCase()));
  const firstLoad = (rows.loading && !rows.data) || (places.loading && !places.data);
  const error = rows.error || places.error;

  const reloadAll = () => { rows.reload(); places.reload(); history.reload(); };
  const head = ["Product", ...placeList.map((p) => p.name), "Total", "Actions"];

  return (
    <div className="max-w-5xl mx-auto">
      <Breadcrumbs items={["Catalog & Stock", "Stock"]} />
      <PageHeader
        title="Stock"
        desc="What you have, and where it is."
        action={<Button onClick={() => setForm({ mode: "location" })}><Icon.plus /> Add location</Button>}
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
        <StatCard label="Products" value={firstLoad ? "…" : list.length} icon={<Icon.box />} tone="blue" />
        <StatCard label="In stock" value={firstLoad ? "…" : list.filter((r) => r.quantity > 0).length} icon={<Icon.box />} tone="green" />
        <StatCard label="Out of stock" value={firstLoad ? "…" : list.filter((r) => r.quantity === 0).length} icon={<Icon.box />} tone="amber" />
        <StatCard label="Locations" value={firstLoad ? "…" : placeList.length} icon={<Icon.truck />} tone="slate" />
      </div>

      <Card>
        <div className="flex flex-col sm:flex-row gap-2 p-3 border-b" style={{ borderColor: "var(--border)" }}>
          <div className="flex gap-1">
            {(["stock", "history"] as const).map((t) => (
              <button
                key={t}
                onClick={() => setTab(t)}
                className="btn btn-sm"
                style={tab === t
                  ? { background: "var(--surface-2)", color: "var(--text)" }
                  : { background: "transparent", color: "var(--text-muted)" }}
              >
                {t === "stock" ? "Stock now" : "History"}
              </button>
            ))}
          </div>
          {tab === "stock" && (
            <div className="relative flex-1">
              <span className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: "var(--text-faint)" }}><Icon.search /></span>
              <Input placeholder="Search by name or SKU" value={q} onChange={(e: any) => setQ(e.target.value)} className="pl-9" />
            </div>
          )}
        </div>

        {tab === "history" ? <History data={history} /> : (
          <>
            {error && <div className="p-4"><Banner>{error} <button onClick={reloadAll} className="underline">Try again</button></Banner></div>}
            {firstLoad ? (
              <Table head={["Product", "Total", "Actions"]}><SkeletonRows cols={3} /></Table>
            ) : error && !rows.data ? null : shown.length === 0 ? (
              <EmptyState
                title={list.length === 0 ? "No products yet" : "No products match"}
                desc={list.length === 0 ? "Add a product first, then you can count its stock here." : "Try another search."}
              />
            ) : (
              <Table head={head}>
                {shown.map((r) => (
                  <tr key={r.id} className="row">
                    <td className="td">
                      <div className="font-medium">{r.name}</div>
                      <div className="text-xs" style={{ color: "var(--text-faint)" }}>{r.sku}</div>
                    </td>
                    {placeList.map((p) => (
                      <td key={p.id} className="td" style={{ color: "var(--text-muted)" }}>{inLocation(r, p.id)}</td>
                    ))}
                    <td className="td font-semibold">
                      {r.quantity === 0 ? <Badge tone="amber">Out of stock</Badge> : `${r.quantity} ${r.unit?.abbreviation ?? ""}`}
                    </td>
                    <td className="td text-right">
                      <div className="inline-flex gap-1">
                        <button
                          onClick={() => setForm({ mode: "adjust", row: r })}
                          disabled={r.trackingType !== "NONE"}
                          title={r.trackingType !== "NONE" ? "Products with lots or serial numbers cannot be adjusted here yet" : undefined}
                          className="btn btn-ghost btn-sm"
                          style={{ color: "var(--amber)" }}
                        >
                          Adjust
                        </button>
                        <button
                          onClick={() => setForm({ mode: "transfer", row: r })}
                          disabled={placeList.length < 2 || r.quantity === 0}
                          title={placeList.length < 2 ? "Add a second location first" : r.quantity === 0 ? "There is no stock to move" : undefined}
                          className="btn btn-ghost btn-sm"
                        >
                          Move
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </Table>
            )}
          </>
        )}
      </Card>

      {/* key = start with an empty form each time a different one opens */}
      {form && (
        <StockForm
          key={form.mode + (form.row?.id ?? "")}
          mode={form.mode}
          row={form.row}
          places={placeList}
          onClose={() => setForm(null)}
          onDone={(message: string) => { setForm(null); setToast(message); reloadAll(); }}
        />
      )}

      <Toast message={toast} onClose={() => setToast("")} />
    </div>
  );
}

// The ledger: newest movements first
function History({ data }: any) {
  const { data: lines, loading, error, reload } = data;
  const head = ["When", "Product", "Location", "What", "Quantity", "Customer / Supplier", "Order / Note"];

  if (loading && !lines) return <Table head={head}><SkeletonRows cols={7} /></Table>;
  if (error && !lines) return <div className="p-4"><Banner>{error} <button onClick={reload} className="underline">Try again</button></Banner></div>;
  if (!lines || lines.length === 0) return <EmptyState title="No movements yet" desc="Every stock change will be listed here." />;

  return (
    <>
      <Table head={head}>
        {lines.map((m: Movement) => (
          <tr key={m.id} className="row">
            <td className="td whitespace-nowrap" style={{ color: "var(--text-muted)" }}>{new Date(m.createdAt).toLocaleString()}</td>
            <td className="td font-medium">{m.product.name}</td>
            <td className="td">{m.location.name}</td>
            <td className="td">{TYPES[m.type] ?? m.type}</td>
            <td className="td font-semibold" style={{ color: m.quantity > 0 ? "var(--green)" : "var(--red)" }}>
              {m.quantity > 0 ? `+${m.quantity}` : m.quantity}
            </td>
            <td className="td" style={{ color: "var(--text-muted)" }}>
            <td className="td">{m.partner || "—"}</td>
            <td className="td" style={{ color: "var(--text-muted)" }}>
              {m.orderId
                ? <Link href={`/${m.type === "SALE" ? "sales-orders" : "purchase-orders"}/${m.orderId}`} className="hover:underline" style={{ color: "var(--primary)" }}>{m.note}</Link>
                : m.note || "—"}
            </td>
            </td>
          </tr>
        ))}
      </Table>
      <div className="px-4 py-3 text-xs border-t" style={{ borderColor: "var(--border)", color: "var(--text-muted)" }}>
        Showing the newest {lines.length}. Lines cannot be edited or deleted.
      </div>
    </>
  );
}

// One side panel with three small forms: adjust, transfer, or add a location
function StockForm({ mode, row, places, onClose, onDone }: any) {
  const [direction, setDirection] = useState("add"); // adjust: add or remove
  // For a move, start from the first location that has stock
  const start = mode === "transfer" ? places.find((p: Location) => inLocation(row, p.id) > 0) : places[0];
  const [from, setFrom] = useState(start?.id ?? "");
  const [to, setTo] = useState("");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [name, setName] = useState("");
  const [err, setErr] = useState("");
  const [saving, setSaving] = useState(false);

  const available = row ? inLocation(row, from) : 0;
  const takesOut = mode === "transfer" || (mode === "adjust" && direction === "remove");

  // Returns an error message, or "" if the form is fine
  const check = () => {
    if (mode === "location") return name.trim() ? "" : "Location name is required.";
    const n = Number(amount);
    if (!Number.isInteger(n) || n <= 0) return "Quantity must be a whole number above 0.";
    if (takesOut && n > available) return `You only have ${available} there.`;
    if (mode === "transfer" && !to) return "Choose where to move it.";
    if (mode === "adjust" && !note.trim()) return "Please write a reason.";
    return "";
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const problem = check();
    setErr(problem);
    if (problem) return;

    setSaving(true);
    try {
      const n = Number(amount);
      if (mode === "location") {
        await locations.create(name.trim());
        onDone("Location added");
      } else if (mode === "adjust") {
        await stock.adjust({ productId: row.id, locationId: from, quantity: direction === "add" ? n : -n, note: note.trim() });
        onDone("Stock updated");
      } else {
        await stock.transfer({ productId: row.id, fromLocationId: from, toLocationId: to, quantity: n, note: note.trim() });
        onDone("Stock moved");
      }
    } catch (e: any) { setErr(e.message); setSaving(false); }
  };

  const title = mode === "location" ? "Add location" : mode === "adjust" ? `Adjust ${row.name}` : `Move ${row.name}`;

  return (
    <SlideOver
      open
      onClose={() => !saving && onClose()}
      title={title}
      footer={<>
        <Button variant="danger" onClick={onClose} disabled={saving}>Cancel</Button>
        <Button type="submit" form="stock-form" disabled={saving}>{saving ? "Saving…" : "Save"}</Button>
      </>}
    >
      <form id="stock-form" onSubmit={save} noValidate className="space-y-4">
        {err && <Banner>{err}</Banner>}

        {mode === "location" && (
          <Field label="Location name *" hint="For example a shop, a room or a warehouse.">
            <Input autoFocus value={name} onChange={(e: any) => setName(e.target.value)} placeholder="Shop" />
          </Field>
        )}

        {mode !== "location" && (
          <Field label={mode === "transfer" ? "From *" : "Location *"} hint={`In stock here: ${available}`}>
            <Select value={from} onChange={(e: any) => { setFrom(e.target.value); if (e.target.value === to) setTo(""); }}>
              {places.map((p: Location) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </Select>
          </Field>
        )}

        {mode === "transfer" && (
          <Field label="To *">
            <Select value={to} onChange={(e: any) => setTo(e.target.value)}>
              <option value="">Choose a location</option>
              {places.filter((p: Location) => p.id !== from).map((p: Location) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </Select>
          </Field>
        )}

        {mode === "adjust" && (
          <Field label="What happened? *">
            <Select value={direction} onChange={(e: any) => setDirection(e.target.value)}>
              <option value="add">Add stock (found, counted more)</option>
              <option value="remove">Remove stock (damaged, lost)</option>
            </Select>
          </Field>
        )}

        {mode !== "location" && (
          <>
            <Field label="Quantity *">
              <Input autoFocus type="number" min="1" step="1" value={amount} onChange={(e: any) => setAmount(e.target.value)} placeholder="0" />
            </Field>
            <Field label={mode === "adjust" ? "Reason *" : "Note"}>
              <Input value={note} onChange={(e: any) => setNote(e.target.value)} placeholder={mode === "adjust" ? "First stock count" : "Optional"} />
            </Field>
          </>
        )}
      </form>
    </SlideOver>
  );
}