"use client";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { api, date, isoDay, money, toCents } from "@/lib/api";
import { InvoiceForm } from "@/components/InvoiceForm";
import { Badge, ErrorBox, Field, Loading, Modal, Notice, PageHeader, useApi } from "@/components/ui";

export default function InvoicePage({ params }: { params: { id: string } }) {
  const router = useRouter();
  const { data, error, reload } = useApi(`/invoices/${params.id}`);
  const [editing, setEditing] = useState(false);
  const [paying, setPaying] = useState(false);
  const [pay, setPay] = useState({ amount: "", paidAt: isoDay(new Date()), method: "", note: "" });
  const [msg, setMsg] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Loading />;
  const inv = data.invoice;
  const cur = data.currency;

  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    setActionError(null); setMsg(null);
    try { await fn(); if (ok) setMsg(ok); reload(); } catch (e) { setActionError((e as Error).message); }
  };
  const send = () => run(async () => {
    const r = await api(`/invoices/${inv.id}/send`, { method: "POST" });
    if (!r.emailed) throw new Error("The invoice is issued, but the client has no email address. Download the PDF and send it yourself.");
  }, `Invoice emailed to ${inv.client.email}.`);
  const addPayment = () => run(async () => {
    await api(`/invoices/${inv.id}/payments`, { body: { amountCents: toCents(pay.amount), paidAt: pay.paidAt, method: pay.method || null, note: pay.note || null } });
    setPaying(false);
    setPay({ amount: "", paidAt: isoDay(new Date()), method: "", note: "" });
  }, "Payment recorded.");

  if (editing) {
    return (
      <>
        <PageHeader title={`Edit invoice #${inv.number}`} actions={<button className="btn-secondary" onClick={() => setEditing(false)}>Cancel</button>} />
        <InvoiceForm initial={inv} onSaved={() => { setEditing(false); reload(); }} />
      </>
    );
  }

  return (
    <>
      <PageHeader
        back={{ href: "/invoices", label: "Invoices" }}
        title={`Invoice #${inv.number}`}
        subtitle={<span className="flex flex-wrap items-center gap-2"><Badge status={inv.overdue ? "OVERDUE" : inv.status} label={inv.status === "SENT" && !inv.overdue ? (inv.paidCents > 0 ? "Partly paid" : "Unpaid") : undefined} />
          <Link className="hover:underline" href={`/clients/${inv.client.id}`}>{inv.client.name}</Link>
          {inv.feeAgreement && <span>· {inv.feeAgreement.title}</span>}</span>}
        actions={<>
          <a className="btn-secondary" href={`/api/invoices/${inv.id}/pdf?download=1`}>Download PDF</a>
          {inv.status === "DRAFT" && <button className="btn-secondary" onClick={() => setEditing(true)}>Edit</button>}
          {inv.status !== "VOID" && inv.status !== "PAID" && <button className="btn-primary" onClick={send}>{inv.status === "DRAFT" ? "Issue & email" : "Email again"}</button>}
          {inv.status !== "VOID" && inv.status !== "PAID" && <button className="btn-secondary" onClick={() => setPaying(true)}>Record payment</button>}
          {inv.status === "DRAFT" && <button className="btn-danger" onClick={() => confirm("Delete this draft?") && api(`/invoices/${inv.id}`, { method: "DELETE" }).then(() => router.replace("/invoices"))}>Delete</button>}
          {inv.status === "SENT" && inv.paidCents === 0 && <button className="btn-danger" onClick={() => confirm("Void this invoice? It will show as void on the verification page.") && run(() => api(`/invoices/${inv.id}/void`, { method: "POST" }))}>Void</button>}
        </>}
      />
      <ErrorBox error={actionError} />
      {msg && <Notice tone="success">{msg}</Notice>}
      <div className="grid gap-6 xl:grid-cols-[1fr_440px]">
        <div className="space-y-6">
          <section className="card p-5">
            <div className="grid gap-4 text-sm sm:grid-cols-4">
              <div><div className="label">Issued</div>{date(inv.issueDate)}</div>
              <div><div className="label">Due</div><span className={inv.overdue ? "font-semibold text-red-700" : ""}>{date(inv.dueDate)}</span></div>
              <div><div className="label">Total</div>{money(inv.totalCents, cur)}</div>
              <div><div className="label">Balance</div><span className="text-lg font-bold text-navy-900">{money(inv.balanceCents, cur)}</span></div>
            </div>
            <p className="mt-4 text-xs text-slate-500">Verification code <span className="font-mono font-semibold">{inv.verifyCode}</span> — printed as a QR code on the PDF. {inv.status === "DRAFT" && "It becomes valid once the invoice is issued."}</p>
          </section>
          <section className="card overflow-x-auto">
            <h2 className="border-b border-slate-200 px-5 py-3 font-semibold text-navy-900">Lines</h2>
            <table className="table">
              <thead><tr><th>Description</th><th className="text-right">Qty</th><th className="text-right">Unit</th><th className="text-right">Amount</th></tr></thead>
              <tbody>{inv.items.map((i: any) => (
                <tr key={i.id}><td>{i.description}</td><td className="text-right">{i.quantity}</td><td className="text-right">{money(i.unitCents, cur)}</td><td className="text-right">{money(Math.round(i.quantity * i.unitCents), cur)}</td></tr>
              ))}</tbody>
            </table>
          </section>
          <section className="card overflow-x-auto">
            <h2 className="border-b border-slate-200 px-5 py-3 font-semibold text-navy-900">Payments</h2>
            {inv.payments.length === 0 ? <p className="px-5 py-6 text-sm text-slate-500">No payments recorded.</p> : (
              <table className="table"><tbody>{inv.payments.map((p: any) => (
                <tr key={p.id}>
                  <td>{date(p.paidAt)}</td><td>{p.method ?? "—"}{p.note && <div className="text-xs text-slate-500">{p.note}</div>}</td>
                  <td className="text-right font-medium">{money(p.amountCents, cur)}</td>
                  <td className="text-right"><button className="text-xs text-red-600 hover:underline" onClick={() => confirm("Remove this payment?") && run(() => api(`/invoices/${inv.id}/payments/${p.id}`, { method: "DELETE" }))}>Remove</button></td>
                </tr>
              ))}</tbody></table>
            )}
          </section>
        </div>
        <section className="card overflow-hidden">
          <h2 className="border-b border-slate-200 px-5 py-3 font-semibold text-navy-900">PDF</h2>
          <iframe title="Invoice PDF" src={`/api/invoices/${inv.id}/pdf?v=${inv.updatedAt}-${inv.paidCents}`} className="h-[640px] w-full bg-slate-100" />
        </section>
      </div>
      {paying && (
        <Modal title="Record payment" onClose={() => setPaying(false)}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={`Amount (${cur})`} hint={`Balance due ${money(inv.balanceCents, cur)}`}><input className="input" inputMode="decimal" autoFocus value={pay.amount} onChange={(e) => setPay({ ...pay, amount: e.target.value })} /></Field>
            <Field label="Date"><input type="date" className="input" value={pay.paidAt} onChange={(e) => setPay({ ...pay, paidAt: e.target.value })} /></Field>
            <Field label="Method"><input className="input" placeholder="Bank transfer, card…" value={pay.method} onChange={(e) => setPay({ ...pay, method: e.target.value })} /></Field>
            <Field label="Note"><input className="input" value={pay.note} onChange={(e) => setPay({ ...pay, note: e.target.value })} /></Field>
          </div>
          <div className="mt-5 flex justify-end gap-2">
            <button className="btn-secondary" onClick={() => setPay({ ...pay, amount: String(inv.balanceCents / 100) })}>Full balance</button>
            <button className="btn-primary" onClick={addPayment} disabled={!toCents(pay.amount)}>Save payment</button>
          </div>
        </Modal>
      )}
    </>
  );
}
