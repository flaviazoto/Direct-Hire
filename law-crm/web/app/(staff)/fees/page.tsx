"use client";
import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { api, money, toCents } from "@/lib/api";
import { useCurrency } from "@/components/user";
import { Badge, Empty, ErrorBox, Field, Loading, Modal, PageHeader, useApi } from "@/components/ui";

const TYPES = { FIXED: "Fixed fee", HOURLY: "Hourly", CONTINGENCY: "Contingency (% of result)", RETAINER: "Retainer" } as const;
type FeeType = keyof typeof TYPES;

function terms(f: any, cur: string) {
  if (f.type === "HOURLY") return `${money(f.hourlyCents, cur)} / hour`;
  if (f.type === "CONTINGENCY") return `${f.percentage}%${f.amountCents ? ` + ${money(f.amountCents, cur)}` : ""}`;
  return money(f.amountCents, cur);
}

function FeeForm({ initial, onSaved }: { initial: any; onSaved: () => void }) {
  const clients = useApi("/clients");
  const cur = useCurrency();
  const editing = !!initial.id;
  const [v, setV] = useState({
    clientId: initial.clientId ?? "",
    title: initial.title ?? "",
    type: (initial.type ?? "FIXED") as FeeType,
    amount: initial.amountCents != null ? String(initial.amountCents / 100) : "",
    hourly: initial.hourlyCents != null ? String(initial.hourlyCents / 100) : "",
    percentage: initial.percentage != null ? String(initial.percentage) : "",
    notes: initial.notes ?? "",
  });
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<any>) => setV({ ...v, [k]: e.target.value });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const body = {
      clientId: v.clientId, title: v.title, type: v.type, notes: v.notes || null,
      amountCents: toCents(v.amount), hourlyCents: v.type === "HOURLY" ? toCents(v.hourly) : null,
      percentage: v.type === "CONTINGENCY" && v.percentage ? Number(v.percentage) : null,
    };
    try {
      await api(editing ? `/fee-agreements/${initial.id}` : "/fee-agreements", { method: editing ? "PUT" : "POST", body });
      onSaved();
    } catch (err) { setError((err as Error).message); }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <ErrorBox error={error} />
      <Field label="Client">
        <select className="input" required disabled={editing} value={v.clientId} onChange={set("clientId")}>
          <option value="">Choose…</option>
          {clients.data?.clients.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </Field>
      <Field label="Matter / title"><input className="input" required value={v.title} onChange={set("title")} placeholder="e.g. Labor claim against ACME" /></Field>
      <Field label="Fee type">
        <select className="input" value={v.type} onChange={set("type")}>
          {Object.entries(TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        {v.type === "HOURLY" && <Field label={`Hourly rate (${cur})`}><input className="input" inputMode="decimal" value={v.hourly} onChange={set("hourly")} /></Field>}
        {v.type === "CONTINGENCY" && <Field label="Percentage of result"><input className="input" inputMode="decimal" value={v.percentage} onChange={set("percentage")} /></Field>}
        <Field label={v.type === "HOURLY" ? `Advance / minimum (${cur}, optional)` : v.type === "CONTINGENCY" ? `Upfront amount (${cur}, optional)` : `Amount (${cur})`}>
          <input className="input" inputMode="decimal" value={v.amount} onChange={set("amount")} />
        </Field>
      </div>
      <Field label="Payment terms / notes" hint="Shown in documents through {{fee.notes}}"><textarea className="input min-h-[70px]" value={v.notes} onChange={set("notes")} placeholder="e.g. 50% on signing, 50% at the end of the case." /></Field>
      <div className="flex justify-end"><button className="btn-primary">Save</button></div>
    </form>
  );
}

function Fees() {
  const router = useRouter();
  const params = useSearchParams();
  const cur = useCurrency();
  const { data, error, reload } = useApi("/fee-agreements");
  const [form, setForm] = useState<any>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    if (params.get("new")) setForm({ clientId: params.get("clientId") ?? "" });
  }, [params]);
  useEffect(() => {
    const id = params.get("open");
    if (id && data) {
      const f = data.feeAgreements.find((x: any) => x.id === id);
      if (f) document.getElementById(`fee-${f.id}`)?.scrollIntoView({ block: "center" });
    }
  }, [params, data]);

  const setStatus = async (f: any, status: string) => {
    try { await api(`/fee-agreements/${f.id}/status`, { body: { status } }); reload(); } catch (e) { setActionError((e as Error).message); }
  };

  return (
    <>
      <PageHeader title="Fee agreements" subtitle="Agree fees, send the agreement to sign, then bill against it." actions={<button className="btn-primary" onClick={() => setForm({})}>New fee agreement</button>} />
      <ErrorBox error={error ?? actionError} />
      <div className="card overflow-x-auto">
        {!data ? <Loading /> : data.feeAgreements.length === 0 ? <Empty>No fee agreements yet.</Empty> : (
          <table className="table">
            <thead><tr><th>Matter</th><th>Client</th><th>Terms</th><th>Status</th><th className="text-right">Invoiced / paid</th><th /></tr></thead>
            <tbody>
              {data.feeAgreements.map((f: any) => (
                <tr key={f.id} id={`fee-${f.id}`} className={params.get("open") === f.id ? "bg-amber-50" : ""}>
                  <td className="font-medium">{f.title}</td>
                  <td><Link className="text-navy-700 hover:underline" href={`/clients/${f.client.id}`}>{f.client.name}</Link></td>
                  <td>{TYPES[f.type as FeeType]}<div className="text-xs text-slate-500">{terms(f, cur)}</div></td>
                  <td><Badge status={f.status} /></td>
                  <td className="text-right">{money(f.invoicedCents, cur)}<div className="text-xs text-slate-500">{money(f.paidCents, cur)} paid</div></td>
                  <td className="whitespace-nowrap text-right">
                    {f.document ? <Link className="btn-secondary btn-sm mr-1" href={`/documents/${f.document.id}`}>Agreement</Link>
                      : <Link className="btn-secondary btn-sm mr-1" href={`/documents/new?clientId=${f.client.id}&feeAgreementId=${f.id}`}>Create document</Link>}
                    {f.status === "DRAFT" && <button className="btn-secondary btn-sm mr-1" onClick={() => setForm(f)}>Edit</button>}
                    {f.status === "ACTIVE" && <Link className="btn-secondary btn-sm mr-1" href={`/invoices/new?clientId=${f.client.id}&feeAgreementId=${f.id}`}>Invoice</Link>}
                    {f.status === "DRAFT" && <button className="btn-secondary btn-sm mr-1" onClick={() => setStatus(f, "ACTIVE")} title="Use when signed on paper">Mark active</button>}
                    {f.status === "ACTIVE" && <button className="btn-secondary btn-sm" onClick={() => setStatus(f, "ENDED")}>End</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {form && (
        <Modal title={form.id ? "Edit fee agreement" : "New fee agreement"} onClose={() => { setForm(null); router.replace("/fees"); }}>
          <FeeForm initial={form} onSaved={() => { setForm(null); router.replace("/fees"); reload(); }} />
        </Modal>
      )}
    </>
  );
}

export default function Page() {
  return <Suspense><Fees /></Suspense>;
}
