"use client";
import { useMemo, useState } from "react";
import {
  products, categories, units,
  type Product, type Category, type Unit, type ProductInput,
} from "@/lib/procurement";
import {
  Button, Card, Table, Badge, EmptyState, StatCard, SlideOver, Select,
  Field, Input, Textarea, PageHeader, Breadcrumbs, SkeletonRows, Banner, Icon, useAsync,
} from "@/components/ui";

const blank: ProductInput = {
  name: "", sku: "", barcode: "", costPrice: "",
  trackingType: "NONE", categoryId: "", unitId: "", description: "",
};

const HEAD = ["Product", "Category", "In stock", "Cost price", "Status", "Actions"];

export default function ProductsPage() {
  // Load the three lists from the API when the page opens
  const { data, loading, error, reload } = useAsync<Product[]>(() => products.list(), []);
  const { data: categoryData } = useAsync<Category[]>(() => categories.list(), []);
  const { data: unitData } = useAsync<Unit[]>(() => units.list(), []);
  const list = data ?? [];

  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"active" | "archived" | "all">("active");
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null); // null = adding a new product
  const [form, setForm] = useState<ProductInput>(blank);
  const [saving, setSaving] = useState(false);
  const [formErr, setFormErr] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  // The products shown in the table, after search and filter
  const rows = useMemo(() => list.filter((p) => {
    const okQ = !q || `${p.name} ${p.sku} ${p.barcode ?? ""}`.toLowerCase().includes(q.toLowerCase());
    const okF = filter === "all" || (filter === "active" ? p.isActive : !p.isActive);
    return okQ && okF;
  }), [list, q, filter]);

  const counts = useMemo(() => ({
    total: list.length,
    active: list.filter((p) => p.isActive).length,
    archived: list.filter((p) => !p.isActive).length,
    noStock: list.filter((p) => p.isActive && p.quantity === 0).length,
  }), [list]);

  const openCreate = () => {
    setEditing(null); setForm(blank); setFormErr(""); setOpen(true);
  };

  const openEdit = (p: Product) => {
    setEditing(p);
    setForm({
      name: p.name,
      sku: p.sku,
      barcode: p.barcode ?? "",
      costPrice: p.costPrice,
      trackingType: p.trackingType,
      categoryId: p.categoryId ?? "",
      unitId: p.unitId ?? "",
      description: p.description ?? "",
    });
    setFormErr(""); setOpen(true);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setFormErr("");
    if (!form.name.trim()) return setFormErr("Product name is required.");
    if (!form.sku.trim()) return setFormErr("SKU is required.");
    if (!(Number(form.costPrice) >= 0)) return setFormErr("Cost price must be 0 or more.");
    setSaving(true);
    try {
      if (editing) await products.update(editing.id, form);
      else await products.create(form);
      setOpen(false); reload();
    } catch (err: any) { setFormErr(err.message); }
    finally { setSaving(false); }
  };

  // Archived products stay in the database, so old orders still work.
  const toggleArchive = async (p: Product) => {
    setBusyId(p.id);
    try {
      if (p.isActive) await products.archive(p.id);
      else await products.restore(p.id);
      reload();
    } catch (err: any) {
      alert(err.message);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="max-w-5xl mx-auto">
      <Breadcrumbs items={["Catalog & Stock", "Products"]} />
      <PageHeader
        title="Products"
        desc="Everything you buy, store and sell."
        action={<Button onClick={openCreate}><Icon.plus /> Add product</Button>}
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
        <StatCard label="Total" value={counts.total} icon={<Icon.box />} tone="blue" />
        <StatCard label="Active" value={counts.active} icon={<Icon.box />} tone="green" />
        <StatCard label="Archived" value={counts.archived} icon={<Icon.box />} tone="slate" />
        <StatCard label="Out of stock" value={counts.noStock} icon={<Icon.box />} tone="amber" />
      </div>

      <Card>
        {/* Search and filter */}
        <div className="flex flex-col sm:flex-row gap-2 p-3 border-b" style={{ borderColor: "var(--border)" }}>
          <div className="relative flex-1">
            <span className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: "var(--text-faint)" }}><Icon.search /></span>
            <Input placeholder="Search by name, SKU or barcode" value={q} onChange={(e: any) => setQ(e.target.value)} className="pl-9" />
          </div>
          <div className="flex gap-1">
            {(["active", "archived", "all"] as const).map((f) => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className="btn btn-sm"
                style={filter === f
                  ? { background: "var(--surface-2)", color: "var(--text)" }
                  : { background: "transparent", color: "var(--text-muted)" }}
              >
                {f[0].toUpperCase() + f.slice(1)}
              </button>
            ))}
          </div>
        </div>

        {error && <div className="p-4"><Banner>{error}</Banner></div>}

        {loading ? (
          <Table head={HEAD}><SkeletonRows cols={6} /></Table>
        ) : error ? null : rows.length === 0 ? (
          <EmptyState
            title={list.length === 0 ? "No products yet" : "No products match"}
            desc={list.length === 0
              ? "Add your first product, then you can order it from a supplier."
              : "Try clearing the search or switching the filter."}
            action={list.length === 0
              ? <Button onClick={openCreate}><Icon.plus /> Add product</Button>
              : undefined}
          />
        ) : (
          <Table head={HEAD}>
            {rows.map((p) => (
              <tr key={p.id} className="row">
                <td className="td">
                  <div className="font-medium">{p.name}</div>
                  <div className="text-xs" style={{ color: "var(--text-faint)" }}>
                    {[p.sku, p.barcode].filter(Boolean).join(" · ")}
                  </div>
                </td>
                <td className="td" style={{ color: "var(--text-muted)" }}>{p.category?.name ?? "—"}</td>
                <td className="td">{p.quantity} {p.unit?.abbreviation ?? ""}</td>
                <td className="td">{Number(p.costPrice).toFixed(2)}</td>
                <td className="td">
                  <Badge tone={p.isActive ? "green" : "slate"}>{p.isActive ? "Active" : "Archived"}</Badge>
                </td>
                <td className="td text-right">
                  <div className="inline-flex gap-1">
                    <button onClick={() => openEdit(p)} className="btn btn-ghost btn-sm">Edit</button>
                    <button
                      onClick={() => toggleArchive(p)}
                      disabled={busyId === p.id}
                      className="btn btn-ghost btn-sm"
                      style={{ color: p.isActive ? "var(--red)" : "var(--green)" }}
                    >
                      {busyId === p.id ? "…" : p.isActive ? "Archive" : "Restore"}
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </Table>
        )}

        {!loading && rows.length > 0 && (
          <div className="px-4 py-3 text-xs border-t" style={{ borderColor: "var(--border)", color: "var(--text-muted)" }}>
            Showing {rows.length} of {list.length}
          </div>
        )}
      </Card>

      {/* One form for both adding and editing */}
      <SlideOver
        open={open}
        onClose={() => setOpen(false)}
        title={editing ? "Edit product" : "Add product"}
        footer={<>
          <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
          <Button onClick={save} disabled={saving}>{saving ? "Saving…" : editing ? "Save changes" : "Create product"}</Button>
        </>}
      >
        {formErr && <Banner>{formErr}</Banner>}
        <Field label="Product name *">
          <Input autoFocus value={form.name} onChange={(e: any) => setForm({ ...form, name: e.target.value })} placeholder="Cola 500ml" />
        </Field>
        <Field label="SKU *" hint="Your own product code. It is saved in capital letters.">
          <Input value={form.sku} onChange={(e: any) => setForm({ ...form, sku: e.target.value })} placeholder="COLA-500" />
        </Field>
        <Field label="Barcode">
          <Input value={form.barcode} onChange={(e: any) => setForm({ ...form, barcode: e.target.value })} placeholder="Scan or type the barcode" />
        </Field>
        <Field label="Category">
          <Select value={form.categoryId} onChange={(e: any) => setForm({ ...form, categoryId: e.target.value })}>
            <option value="">No category</option>
            {(categoryData ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        </Field>
        <Field label="Unit">
          <Select value={form.unitId} onChange={(e: any) => setForm({ ...form, unitId: e.target.value })}>
            <option value="">No unit</option>
            {(unitData ?? []).map((u) => <option key={u.id} value={u.id}>{u.name} ({u.abbreviation})</option>)}
          </Select>
        </Field>
        <Field label="Cost price">
          <Input type="number" min="0" step="any" value={form.costPrice} onChange={(e: any) => setForm({ ...form, costPrice: e.target.value })} placeholder="0.00" />
        </Field>
        <Field label="Tracking" hint={editing && editing.quantity !== 0 ? "You cannot change this while the product has stock." : "Lot: batches with expiry dates. Serial: every item has its own number."}>
          <Select value={form.trackingType} disabled={!!editing && editing.quantity !== 0} onChange={(e: any) => setForm({ ...form, trackingType: e.target.value })}>
            <option value="NONE">None</option>
            <option value="LOT">Lot</option>
            <option value="SERIAL">Serial number</option>
          </Select>
        </Field>
        <Field label="Description">
          <Textarea rows={3} value={form.description} onChange={(e: any) => setForm({ ...form, description: e.target.value })} />
        </Field>
      </SlideOver>
    </div>
  );
}