"use client";
import Link from "next/link";
import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { date } from "@/lib/api";
import { Badge, Empty, ErrorBox, Loading, PageHeader, useApi } from "@/components/ui";

const FILTERS = [["", "All"], ["DRAFT", "Drafts"], ["SENT", "Awaiting signature"], ["COMPLETED", "Completed"], ["DECLINED", "Declined"], ["VOIDED", "Cancelled"], ["EXPIRED", "Expired"]];

function DocumentList() {
  const router = useRouter();
  const params = useSearchParams();
  const status = params.get("status") ?? "";
  const [q, setQ] = useState("");
  const { data, error } = useApi(`/documents?status=${status}&q=${encodeURIComponent(q)}`);

  return (
    <>
      <PageHeader title="Documents & signatures" actions={<Link href="/documents/new" className="btn-primary">New document</Link>} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {FILTERS.map(([v, l]) => (
          <button key={v} onClick={() => router.replace(v ? `/documents?status=${v}` : "/documents")} className={`rounded-full px-3 py-1 text-sm font-medium ${status === v ? "bg-navy-700 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50"}`}>{l}</button>
        ))}
        <input className="input ml-auto max-w-xs" placeholder="Search title or client…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <ErrorBox error={error} />
      <div className="card overflow-x-auto">
        {!data ? <Loading /> : data.documents.length === 0 ? <Empty>No documents here yet.</Empty> : (
          <table className="table">
            <thead><tr><th>Document</th><th>Client</th><th>Signers</th><th>Status</th><th className="text-right">Date</th></tr></thead>
            <tbody>
              {data.documents.map((d: any) => {
                const signed = d.signers.filter((s: any) => s.status === "SIGNED").length;
                return (
                  <tr key={d.id} className="cursor-pointer" onClick={() => router.push(`/documents/${d.id}`)}>
                    <td><Link href={`/documents/${d.id}`} className="font-medium text-navy-700 hover:underline">{d.title}</Link></td>
                    <td>{d.client?.name ?? "—"}</td>
                    <td className="text-slate-600">{d.signers.length ? `${signed}/${d.signers.length} signed` : "—"}</td>
                    <td><Badge status={d.status} /></td>
                    <td className="text-right text-slate-500">{date(d.completedAt ?? d.sentAt ?? d.createdAt)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}

export default function Page() {
  return <Suspense><DocumentList /></Suspense>;
}
