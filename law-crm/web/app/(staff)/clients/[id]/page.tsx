"use client";
import Link from "next/link";
import { useState } from "react";
import { api, date, money } from "@/lib/api";
import { ClientForm } from "@/components/ClientForm";
import { useCurrency } from "@/components/user";
import { Badge, Empty, ErrorBox, Loading, Modal, PageHeader, useApi } from "@/components/ui";

export default function ClientPage({ params }: { params: { id: string } }) {
  const { data, error, reload } = useApi(`/clients/${params.id}`);
  const [editing, setEditing] = useState(false);
  const cur = useCurrency();
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Loading />;
  const c = data.client;

  const toggleArchive = async () => {
    await api(`/clients/${c.id}`, { method: "PUT", body: { ...c, archived: !c.archived } });
    reload();
  };

  return (
    <>
      <PageHeader
        back={{ href: "/clients", label: "Clients" }}
        title={c.name}
        subtitle={[c.type === "COMPANY" ? "Company" : "Person", c.taxId && `ID ${c.taxId}`, c.archived && "Archived"].filter(Boolean).join(" · ")}
        actions={<>
          <Link href={`/documents/new?clientId=${c.id}`} className="btn-primary">New document</Link>
          <Link href={`/fees?new=1&clientId=${c.id}`} className="btn-secondary">New fee agreement</Link>
          <Link href={`/invoices/new?clientId=${c.id}`} className="btn-secondary">New invoice</Link>
        </>}
      />
      <div className="grid gap-6 lg:grid-cols-3">
        <section className="card p-5 lg:col-span-1">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold text-navy-900">Contact</h2>
            <button className="text-sm text-navy-600 hover:underline" onClick={() => setEditing(true)}>Edit</button>
          </div>
          <dl className="space-y-3 text-sm">
            {[["Email", c.email], ["Phone", c.phone], ["Address", c.address], ["Client since", date(c.createdAt)]].map(([k, v]) => (
              <div key={k}><dt className="text-xs font-semibold uppercase text-slate-500">{k}</dt><dd className="mt-0.5 whitespace-pre-line">{v || "—"}</dd></div>
            ))}
            {c.notes && <div><dt className="text-xs font-semibold uppercase text-slate-500">Notes</dt><dd className="mt-0.5 whitespace-pre-line">{c.notes}</dd></div>}
          </dl>
          <button className="mt-5 text-xs text-slate-500 underline" onClick={toggleArchive}>{c.archived ? "Restore client" : "Archive client"}</button>
        </section>
        <div className="space-y-6 lg:col-span-2">
          <section className="card overflow-x-auto">
            <h2 className="border-b border-slate-200 px-5 py-3 font-semibold text-navy-900">Documents</h2>
            {c.documents.length === 0 ? <Empty>No documents yet.</Empty> : (
              <table className="table"><tbody>
                {c.documents.map((d: any) => (
                  <tr key={d.id}><td><Link className="font-medium text-navy-700 hover:underline" href={`/documents/${d.id}`}>{d.title}</Link></td><td><Badge status={d.status} /></td><td className="text-right text-slate-500">{date(d.completedAt ?? d.createdAt)}</td></tr>
                ))}
              </tbody></table>
            )}
          </section>
          <section className="card overflow-x-auto">
            <h2 className="border-b border-slate-200 px-5 py-3 font-semibold text-navy-900">Fee agreements</h2>
            {c.feeAgreements.length === 0 ? <Empty>No fee agreements yet.</Empty> : (
              <table className="table"><tbody>
                {c.feeAgreements.map((f: any) => (
                  <tr key={f.id}><td><Link className="font-medium text-navy-700 hover:underline" href={`/fees?open=${f.id}`}>{f.title}</Link></td><td className="text-slate-500">{f.type.toLowerCase()}</td><td><Badge status={f.status} /></td></tr>
                ))}
              </tbody></table>
            )}
          </section>
          <section className="card overflow-x-auto">
            <h2 className="border-b border-slate-200 px-5 py-3 font-semibold text-navy-900">Invoices</h2>
            {c.invoices.length === 0 ? <Empty>No invoices yet.</Empty> : (
              <table className="table"><tbody>
                {c.invoices.map((i: any) => (
                  <tr key={i.id}><td><Link className="font-medium text-navy-700 hover:underline" href={`/invoices/${i.id}`}>#{i.number}</Link></td><td>{money(i.totalCents, cur)}</td><td><Badge status={i.status} /></td><td className="text-right text-slate-500">due {date(i.dueDate)}</td></tr>
                ))}
              </tbody></table>
            )}
          </section>
        </div>
      </div>
      {editing && (
        <Modal title="Edit client" onClose={() => setEditing(false)}>
          <ClientForm id={c.id} initial={c} onSaved={() => { setEditing(false); reload(); }} />
        </Modal>
      )}
    </>
  );
}
