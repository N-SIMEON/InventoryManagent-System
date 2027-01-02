"use client";
import { useState } from "react";
import Link from "next/link";
import { customers, type Customer, type CustomerInput } from "@/lib/procurement";
import {
  Button, Card, Table, Badge, EmptyState, SlideOver, Field, Input, Textarea,
  PageHeader, Breadcrumbs, SkeletonRows, Banner, Icon, useAsync, Toast,
} from "@/components/ui";
import { useUrlSearch } from "@/lib/useUrlSearch";

const blank: CustomerInput = { name: "", email: "", phone: "", address: "" };
const HEAD = ["Customer", "Contact", "Status", "Actions"];

export default function CustomersPage() {
  const { data, loading, error, reload } = useAsync<Customer[]>(() => customers.list(), []);
  const list = data ?? [];

  const [q, setQ] = useUrlSearch();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null); // null = adding a new one
  const [form, setForm] = useState<CustomerInput>(blank);
  const [formErr, setFormErr] = useState("");
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState("");
  const [toast, setToast] = useState({ message: "", tone: "green" });

  const rows = list.filter((c) => `${c.name} ${c.email ?? ""} ${c.phone ?? ""}`.toLowerCase().includes(q.toLowerCase()));

  const openForm = (c: Customer | null) => {
    setEditing(c);
    setForm(c ? { name: c.name, email: c.email ?? "", phone: c.phone ?? "", address: c.address ?? "" } : blank);
    setFormErr(""); setOpen(true);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setFormErr("");
    if (!form.name.trim()) return setFormErr("Customer name is required.");
    setSaving(true);
    try {
      if (editing) await customers.update(editing.id, form);
      else await customers.create(form);
      setOpen(false); reload();
      setToast({ message: editing ? "Changes saved" : "Customer added", tone: "green" });
    } catch (err: any) { setFormErr(err.message); }
    finally { setSaving(false); }
  };

  const toggleActive = async (c: Customer) => {
    setBusyId(c.id);
    try {
      await customers.update(c.id, { isActive: !c.isActive });
      reload();
      setToast({ message: c.isActive ? `${c.name} deactivated` : `${c.name} reactivated`, tone: "green" });
    } catch (err: any) { setToast({ message: err.message, tone: "red" }); }
    finally { setBusyId(""); }
  };

  return (
    <div className="max-w-5xl mx-auto">
      <Breadcrumbs items={["Sales", "Customers"]} />
      <PageHeader title="Customers" desc="The people and shops you sell to."
        action={<Button onClick={() => openForm(null)}><Icon.plus /> Add customer</Button>} />

      <Card>
        <div className="relative p-3 border-b" style={{ borderColor: "var(--border)" }}>
          <span className="absolute left-6 top-1/2 -translate-y-1/2" style={{ color: "var(--text-faint)" }}><Icon.search /></span>
          <Input placeholder="Search by name, email or phone" value={q} onChange={(e: any) => setQ(e.target.value)} className="pl-9" />
        </div>

        {error && <div className="p-4"><Banner>{error} <button onClick={reload} className="underline">Try again</button></Banner></div>}

        {loading && !data ? (
          <Table head={HEAD}><SkeletonRows cols={4} /></Table>
        ) : error && !data ? null : rows.length === 0 ? (
          <EmptyState
            title={list.length === 0 ? "No customers yet" : "No customers match"}
            desc={list.length === 0 ? "Add your first customer, then you can sell to them." : "Try another search."}
            action={list.length === 0 ? <Button onClick={() => openForm(null)}><Icon.plus /> Add customer</Button> : undefined}
          />
        ) : (
          <Table head={HEAD}>
            {rows.map((c) => (
              <tr key={c.id} className="row">
                <td className="td font-medium">{c.name}</td>
                <td className="td" style={{ color: "var(--text-muted)" }}>
                  <div>{[c.phone, c.email].filter(Boolean).join(" · ") || "—"}</div>
                  <div className="text-xs" style={{ color: "var(--text-faint)" }}>{c.address}</div>
                </td>
                <td className="td"><Badge tone={c.isActive ? "green" : "slate"}>{c.isActive ? "Active" : "Inactive"}</Badge></td>
                <td className="td text-right">
                  <div className="inline-flex gap-1">
                    {c.isActive && <Link href={`/sales-orders/new?customer=${c.id}`} className="btn btn-ghost btn-sm">New order</Link>}
                    <button onClick={() => openForm(c)} className="btn btn-ghost btn-sm">Edit</button>
                    <button onClick={() => toggleActive(c)} disabled={busyId === c.id} className="btn btn-ghost btn-sm"
                      style={{ color: c.isActive ? "var(--red)" : "var(--green)" }}>
                      {busyId === c.id ? "Saving…" : c.isActive ? "Deactivate" : "Reactivate"}
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Card>

      <SlideOver
        open={open}
        onClose={() => !saving && setOpen(false)}
        title={editing ? "Edit customer" : "Add customer"}
        footer={<>
          <Button variant="danger" onClick={() => setOpen(false)} disabled={saving}>Cancel</Button>
          <Button type="submit" form="customer-form" disabled={saving}>{saving ? "Saving…" : "Save"}</Button>
        </>}
      >
        <form id="customer-form" onSubmit={save} noValidate className="space-y-4">
          {formErr && <Banner>{formErr}</Banner>}
          <Field label="Customer name *"><Input autoFocus value={form.name} onChange={(e: any) => setForm({ ...form, name: e.target.value })} placeholder="Alice" /></Field>
          <Field label="Phone"><Input value={form.phone} onChange={(e: any) => setForm({ ...form, phone: e.target.value })} /></Field>
          <Field label="Email"><Input type="email" value={form.email} onChange={(e: any) => setForm({ ...form, email: e.target.value })} /></Field>
          <Field label="Address"><Textarea rows={3} value={form.address} onChange={(e: any) => setForm({ ...form, address: e.target.value })} /></Field>
        </form>
      </SlideOver>

      <Toast message={toast.message} tone={toast.tone} onClose={() => setToast({ ...toast, message: "" })} />
    </div>
  );
}