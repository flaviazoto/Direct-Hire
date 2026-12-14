"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ClientForm } from "@/components/ClientForm";
import { Empty, ErrorBox, Loading, Modal, PageHeader, useApi } from "@/components/ui";

export default function Clients() {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [archived, setArchived] = useState(false);
  const [adding, setAdding] = useState(false);
  const { data, error } = useApi(`/clients?q=${encodeURIComponent(q)}&archived=${archived}`);

  return (
    <>
      <PageHeader title="Clients" actions={<button className="btn-primary" onClick={() => setAdding(true)}>Add client</button>} />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <input className="input max-w-xs" placeholder="Search name, email or ID…" value={q} onChange={(e) => setQ(e.target.value)} />
        <label className="flex items-center gap-2 text-sm text-slate-600"><input type="checkbox" checked={archived} onChange={(e) => setArchived(e.target.checked)} /> Show archived</label>
      </div>
      <ErrorBox error={error} />
      <div className="card overflow-x-auto">
        {!data ? <Loading /> : data.clients.length === 0 ? <Empty>{q ? "No clients match your search." : "No clients yet. Add your first client to start."}</Empty> : (
          <table className="table">
            <thead><tr><th>Name</th><th>Email</th><th>Phone</th><th>ID</th><th className="text-right">Documents</th><th className="text-right">Invoices</th></tr></thead>
            <tbody>
              {data.clients.map((c: any) => (
                <tr key={c.id} className="cursor-pointer" onClick={() => router.push(`/clients/${c.id}`)}>
                  <td><Link href={`/clients/${c.id}`} className="font-medium text-navy-700 hover:underline">{c.name}</Link>{c.type === "COMPANY" && <span className="ml-2 text-xs text-slate-400">company</span>}</td>
                  <td>{c.email ?? "—"}</td>
                  <td>{c.phone ?? "—"}</td>
                  <td>{c.taxId ?? "—"}</td>
                  <td className="text-right">{c._count.documents}</td>
                  <td className="text-right">{c._count.invoices}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {adding && (
        <Modal title="Add client" onClose={() => setAdding(false)}>
          <ClientForm onSaved={(c) => router.push(`/clients/${c.id}`)} />
        </Modal>
      )}
    </>
  );
}
