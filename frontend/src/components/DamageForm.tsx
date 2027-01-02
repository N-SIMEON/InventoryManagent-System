"use client";
import { useState } from "react";
import { purchaseOrders, stock, locations, type POLine, type StockRow, type Location } from "@/lib/procurement";
import { Button, Banner, Field, Input, Select, SlideOver, useAsync } from "./ui";

// Side panel: how many are damaged, and where are they?
export default function DamageForm({ line, isDropship, onClose, onDone }: {
  line: POLine; isDropship: boolean; onClose: () => void; onDone: () => void;
}) {
  const rows = useAsync<StockRow[]>(() => stock.list(), []);
  const places = useAsync<Location[]>(() => locations.list(), []);
  const [chosen, setChosen] = useState("");
  const [quantity, setQuantity] = useState("");
  const [reason, setReason] = useState("");
  const [lotNumber, setLotNumber] = useState("");
  const [serials, setSerials] = useState("");
  const [err, setErr] = useState("");
  const [saving, setSaving] = useState(false);

  const tracking = isDropship ? "NONE" : line.product?.trackingType;
  const list = places.data ?? [];
  const inPlace = (placeId: string) =>
    rows.data?.find((r) => r.id === line.productId)?.levels.find((l) => l.locationId === placeId)?.quantity ?? 0;
  // Start with a location that has this product
  const locationId = chosen || (list.find((p) => inPlace(p.id) > 0) ?? list[0])?.id || "";
  const loading = !isDropship && (!rows.data || !places.data);

  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setErr("");
    const n = Number(quantity);
    if (!Number.isInteger(n) || n <= 0) return setErr("Type how many are damaged.");
    if (n > line.receivedQty) return setErr(`Only ${line.receivedQty} arrived.`);
    if (!isDropship && n > inPlace(locationId)) return setErr(`There are only ${inPlace(locationId)} in this location.`);
    setSaving(true);
    try {
      await purchaseOrders.qcFail({
        lineId: line.id, quantity: n, locationId, notes: reason.trim(), lotNumber: lotNumber.trim(),
        serials: serials.split(",").map((s) => s.trim()).filter(Boolean),
      });
      onDone();
    } catch (e: any) { setErr(e.message); setSaving(false); }
  };

  return (
    <SlideOver open onClose={() => !saving && onClose()} title={`Damaged ${line.product?.name ?? "goods"}`}
      footer={<>
        <Button variant="danger" onClick={onClose} disabled={saving}>Cancel</Button>
        <Button type="submit" form="damage-form" disabled={saving || loading}>{saving ? "Saving…" : "Save"}</Button>
      </>}>
      <form id="damage-form" onSubmit={save} noValidate className="space-y-4">
        {(err || rows.error || places.error) && <Banner>{err || rows.error || places.error}</Banner>}
        <Field label="How many are damaged? *" hint={`${line.receivedQty} arrived.${isDropship ? "" : " The damaged ones leave your stock."}`}>
          <Input autoFocus type="number" min="1" step="1" value={quantity} onChange={(e: any) => setQuantity(e.target.value)} placeholder="0" />
        </Field>
        {!isDropship && (
          <Field label="Where are they? *" hint={loading ? undefined : `${inPlace(locationId)} in this location.`}>
            <Select value={locationId} onChange={(e: any) => setChosen(e.target.value)} disabled={loading}>
              {loading && <option value="">Loading…</option>}
              {list.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </Select>
          </Field>
        )}
        {tracking === "LOT" && <Field label="Lot number *"><Input value={lotNumber} onChange={(e: any) => setLotNumber(e.target.value)} /></Field>}
        {tracking === "SERIAL" && <Field label="Serial numbers *" hint="Put a comma between them."><Input value={serials} onChange={(e: any) => setSerials(e.target.value)} /></Field>}
        <Field label="Reason"><Input value={reason} onChange={(e: any) => setReason(e.target.value)} placeholder="Broken during transport" /></Field>
      </form>
    </SlideOver>
  );
}