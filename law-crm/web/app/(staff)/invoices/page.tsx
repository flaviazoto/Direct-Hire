"use client";
import Link from "next/link";
import { Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { date, money } from "@/lib/api";
import { Badge, Empty, ErrorBox, Loading, PageHeader, useApi } from "@/components/ui";

const FILTERS = [["", "All"], ["DRAFT", "Drafts"], ["SENT", "Unpaid"], ["OVERDUE", "Overdue"], ["PAID", "Paid"], ["VOID", "Void"]];

function Invoices() {
  const router = useRouter();
  const status = useSearchParams().get("status") ?? "";
  const { data, error } = useApi(`/invoices?status=${status}`);
  const total = (k: string) => data?.invoices.reduce((a: number, i: any) => a + i[k], 0) ?? 0;

  return (
    <>
      <PageHeader title="Invoices" actions={<Link href="/invoices/new" className="btn-primary">New invoice</Link>} />
      <div className="mb-4 flex flex-wrap gap-2">
        {FILTERS.map(([v, l]) => (
          <button key={v} onClick={() => router.replace(v ? `/invoices?status=${v}` : "/invoices")} className={`rounded-full px-3 py-1 text-sm font-medium ${status === v ? "bg-navy-700 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50"}`}>{l}</button>
        ))}
      </div>
      <ErrorBox error={error} />
      <div className="card overflow-x-auto">
        {!data ? <Loading /> : data.invoices.length === 0 ? <Empty>No invoices here.</Empty> : (
          <table className="table">
            <thead><tr><th>#</th><th>Client</th><th>Issued</th><th>Due</th><th>Status</th><th className="text-right">Total</th><th className="text-right">Balance</th></tr></thead>
            <tbody>
              {data.invoices.map((i: any) => (
                <tr key={i.id} className="cursor-pointer" onClick={() => router.push(`/invoices/${i.id}`)}>
                  <td><Link href={`/invoices/${i.id}`} className="font-medium text-navy-700 hover:underline">#{i.number}</Link></td>
                  <td>{i.client.name}</td>
                  <td>{date(i.issueDate)}</td>
                  <td className={i.overdue ? "font-semibold text-red-700" : ""}>{date(i.dueDate)}</td>
                  <td><Badge status={i.overdue ? "OVERDUE" : i.status} label={i.status === "SENT" && !i.overdue ? (i.paidCents > 0 ? "Partly paid" : "Unpaid") : undefined} /></td>
                  <td className="text-right">{money(i.totalCents, data.currency)}</td>
                  <td className="text-right font-medium">{money(i.balanceCents, data.currency)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr className="font-semibold"><td colSpan={5} className="px-4 py-3 text-right text-slate-500">Total</td><td className="px-4 py-3 text-right">{money(total("totalCents"), data.currency)}</td><td className="px-4 py-3 text-right">{money(total("balanceCents"), data.currency)}</td></tr></tfoot>
          </table>
        )}
      </div>
    </>
  );
}

export default function Page() {
  return <Suspense><Invoices /></Suspense>;
}
