"use client";
import Link from "next/link";
import { date, money } from "@/lib/api";
import { Badge, Empty, ErrorBox, Loading, PageHeader, Stat, useApi } from "@/components/ui";

export default function Dashboard() {
  const { data, error } = useApi("/dashboard");
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Loading />;
  const c = data.currency;
  return (
    <>
      <PageHeader
        title={data.office}
        subtitle="Overview of signatures and billing"
        actions={<>
          <Link href="/documents/new" className="btn-primary">New document</Link>
          <Link href="/invoices/new" className="btn-secondary">New invoice</Link>
        </>}
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Awaiting signature" value={data.documents.awaiting} href="/documents?status=SENT" />
        <Stat label="Signed this month" value={data.documents.completedThisMonth} tone="good" href="/documents?status=COMPLETED" />
        <Stat label="Outstanding invoices" value={money(data.invoices.outstandingCents, c)} href="/invoices?status=SENT" />
        <Stat label="Overdue" value={money(data.invoices.overdueCents, c)} tone={data.invoices.overdueCents ? "warn" : undefined} href="/invoices?status=OVERDUE" />
      </div>
      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <section className="card">
          <h2 className="border-b border-slate-200 px-5 py-3 font-semibold text-navy-900">Waiting for signatures</h2>
          {data.awaitingSignature.length === 0 ? <Empty>Nothing is waiting for a signature.</Empty> : (
            <ul className="divide-y divide-slate-100">
              {data.awaitingSignature.map((d: any) => (
                <li key={d.id}>
                  <Link href={`/documents/${d.id}`} className="block px-5 py-3 hover:bg-slate-50">
                    <div className="flex items-center justify-between gap-3">
                      <span className="font-medium text-slate-800">{d.title}</span>
                      <span className="text-xs text-slate-500">expires {date(d.expiresAt)}</span>
                    </div>
                    <div className="mt-1 flex flex-wrap gap-1.5 text-xs text-slate-500">
                      {d.client?.name && <span className="mr-1">{d.client.name} ·</span>}
                      {d.signers.map((s: any, i: number) => <Badge key={i} status={s.status} label={`${s.name}: ${s.status === "SIGNED" ? "signed" : "pending"}`} />)}
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="card">
          <h2 className="border-b border-slate-200 px-5 py-3 font-semibold text-navy-900">Overdue invoices</h2>
          {data.invoices.overdue.length === 0 ? <Empty>No overdue invoices. Paid this month: {money(data.invoices.paidThisMonthCents, c)}</Empty> : (
            <ul className="divide-y divide-slate-100">
              {data.invoices.overdue.map((i: any) => (
                <li key={i.id}>
                  <Link href={`/invoices/${i.id}`} className="flex items-center justify-between px-5 py-3 hover:bg-slate-50">
                    <span><span className="font-medium">#{i.number}</span> · {i.client}<span className="block text-xs text-slate-500">due {date(i.dueDate)}</span></span>
                    <span className="font-semibold text-red-700">{money(i.balanceCents, c)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
