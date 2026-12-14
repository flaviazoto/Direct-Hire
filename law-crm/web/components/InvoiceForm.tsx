"use client";
import { useState } from "react";
import { api, isoDay, money, toCents } from "@/lib/api";
import { useCurrency } from "./user";
import { ErrorBox, Field, useApi } from "./ui";

type Line = { description: string; quantity: string; unit: string };

export function InvoiceForm({ initial, onSaved }: { initial: any; onSaved: (invoice: any) => void }) {
  const cur = useCurrency();
  const clients = useApi("/clients");
  const [clientId, setClientId] = useState(initial.clientId ?? "");
  const fees = useApi(clientId ? `/fee-agreements?clientId=${clientId}` : null);
  const [feeAgreementId, setFee] = useState(initial.feeAgreementId ?? "");
  const [issueDate, setIssue] = useState(initial.issueDate ? isoDay(new Date(initial.issueDate)) : isoDay(new Date()));
  const [dueDate, setDue] = useState(initial.dueDate ? isoDay(new Date(initial.dueDate)) : isoDay(new Date(Date.now() + 15 * 86400_000)));
  const [notes, setNotes] = useState(initial.notes ?? "");
  const [lines, setLines] = useState<Line[]>(
    initial.items?.map((i: any) => ({ description: i.description, quantity: String(i.quantity), unit: String(i.unitCents / 100) })) ?? [{ description: "", quantity: "1", unit: "" }],
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const fee = fees.data?.feeAgreements.find((f: any) => f.id === feeAgreementId);
  const setLine = (i: number, k: keyof Line, v: string) => setLines(lines.map((l, j) => (j === i ? { ...l, [k]: v } : l)));
  const lineTotal = (l: Line) => Math.round((Number(l.quantity) || 0) * (toCents(l.unit) ?? 0));
  const total = lines.reduce((a, l) => a + lineTotal(l), 0);

  const fillFromFee = () => {
    if (!fee) return;
    const unit = fee.type === "HOURLY" ? fee.hourlyCents : fee.amountCents;
    setLines([{ description: `${fee.title}${fee.type === "HOURLY" ? " — hours worked" : ""}`, quantity: "1", unit: unit != null ? String(unit / 100) : "" }]);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      const body = {
        clientId, feeAgreementId: feeAgreementId || null, issueDate, dueDate, notes: notes || null,
        items: lines.filter((l) => l.description.trim()).map((l) => ({ description: l.description, quantity: Number(l.quantity), unitCents: toCents(l.unit) ?? 0 })),
      };
      const r = await api(initial.id ? `/invoices/${initial.id}` : "/invoices", { method: initial.id ? "PUT" : "POST", body });
      onSaved(r.invoice);
    } catch (err) { setError((err as Error).message); setBusy(false); }
  };

  return (
    <form onSubmit={submit} className="card max-w-4xl space-y-5 p-6">
      <ErrorBox error={error} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Client">
          <select className="input" required value={clientId} onChange={(e) => { setClientId(e.target.value); setFee(""); }}>
            <option value="">Choose…</option>
            {clients.data?.clients.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
        <Field label="Fee agreement (optional)">
          <div className="flex gap-2">
            <select className="input" value={feeAgreementId} onChange={(e) => setFee(e.target.value)} disabled={!clientId}>
              <option value="">None</option>
              {fees.data?.feeAgreements.map((f: any) => <option key={f.id} value={f.id}>{f.title}</option>)}
            </select>
            {fee && <button type="button" className="btn-secondary btn-sm whitespace-nowrap" onClick={fillFromFee}>Use its terms</button>}
          </div>
        </Field>
        <Field label="Issue date"><input type="date" className="input" value={issueDate} onChange={(e) => setIssue(e.target.value)} /></Field>
        <Field label="Due date"><input type="date" className="input" required value={dueDate} onChange={(e) => setDue(e.target.value)} /></Field>
      </div>
      <div>
        <span className="label">Lines</span>
        <div className="space-y-2">
          {lines.map((l, i) => (
            <div key={i} className="grid items-center gap-2 sm:grid-cols-[1fr_90px_130px_120px_32px]">
              <input className="input" placeholder="Description" value={l.description} onChange={(e) => setLine(i, "description", e.target.value)} />
              <input className="input text-right" inputMode="decimal" aria-label="Quantity" value={l.quantity} onChange={(e) => setLine(i, "quantity", e.target.value)} />
              <input className="input text-right" inputMode="decimal" aria-label="Unit price" placeholder={`Unit (${cur})`} value={l.unit} onChange={(e) => setLine(i, "unit", e.target.value)} />
              <span className="text-right text-sm font-medium">{money(lineTotal(l), cur)}</span>
              <button type="button" className="text-slate-400 hover:text-red-600" aria-label="Remove line" onClick={() => setLines(lines.filter((_, j) => j !== i))} disabled={lines.length === 1}>✕</button>
            </div>
          ))}
        </div>
        <div className="mt-3 flex items-center justify-between">
          <button type="button" className="btn-secondary btn-sm" onClick={() => setLines([...lines, { description: "", quantity: "1", unit: "" }])}>+ Add line</button>
          <span className="text-lg font-bold text-navy-900">Total {money(total, cur)}</span>
        </div>
      </div>
      <Field label="Notes (payment instructions, etc.)"><textarea className="input min-h-[70px]" value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
      <div className="flex justify-end"><button className="btn-primary" disabled={busy}>{busy ? "Saving…" : "Save invoice"}</button></div>
    </form>
  );
}
