"use client";
import Link from "next/link";
import { date } from "@/lib/api";
import { Empty, ErrorBox, Loading, PageHeader, useApi } from "@/components/ui";

export default function Templates() {
  const { data, error } = useApi("/templates");
  return (
    <>
      <PageHeader
        title="Document templates"
        subtitle="Write a document once with {{fields}}; the CRM fills in client and fee details for you."
        actions={<Link href="/templates/new" className="btn-primary">New template</Link>}
      />
      <ErrorBox error={error} />
      {!data ? <Loading /> : data.templates.length === 0 ? <div className="card"><Empty>No templates yet.</Empty></div> : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {data.templates.map((t: any) => (
            <div key={t.id} className="card flex flex-col p-5">
              <Link href={`/templates/${t.id}`} className="font-serif text-lg font-bold text-navy-900 hover:underline">{t.name}</Link>
              <p className="mt-1 flex-1 text-sm text-slate-500">{t.description || "—"}</p>
              <div className="mt-4 flex items-center justify-between">
                <span className="text-xs text-slate-400">Updated {date(t.updatedAt)}</span>
                <Link href={`/documents/new?templateId=${t.id}`} className="btn-secondary btn-sm">Use template</Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
