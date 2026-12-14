"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api, date, dateTime, money } from "@/lib/api";
import { VerifyShell } from "@/components/VerifyShell";
import { FileCheck } from "@/components/FileCheck";

const STATUS_TEXT: Record<string, string> = {
  SENT: "This document was sent for signature but has not been signed by everyone yet.",
  DRAFT: "This document has not been issued yet.",
  DECLINED: "A signer declined this document. It is not valid.",
  VOIDED: "This document was cancelled by the office. It is not valid.",
  EXPIRED: "The signing period ended before everyone signed. It is not valid.",
  VOID: "This invoice was voided by the office. It is not valid.",
};

export default function VerifyCode({ params }: { params: { code: string } }) {
  const [d, setD] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { api(`/verify/${encodeURIComponent(params.code)}`).then(setD).catch((e) => setError(e.message)); }, [params.code]);

  return (
    <VerifyShell>
      {error ? (
        <div className="card border-red-200 p-6">
          <h1 className="font-serif text-xl font-bold text-red-800">✗ Not found</h1>
          <p className="mt-2 text-sm text-slate-600">{error}. Check the code for typing mistakes. If it is correct, this document did not come from our office.</p>
          <Link href="/verify" className="btn-secondary mt-4">Try another code</Link>
        </div>
      ) : !d ? <p className="py-20 text-center text-sm text-slate-400">Checking…</p> : (
        <>
          <div className={`card p-6 ${d.valid ? "border-emerald-300" : "border-amber-300"}`}>
            <div className="flex items-start gap-4">
              <div className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-2xl ${d.valid ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"}`}>{d.valid ? "✓" : "!"}</div>
              <div>
                <h1 className="font-serif text-xl font-bold text-navy-900">{d.valid ? `Issued by ${d.office}` : "Not a valid final document"}</h1>
                <p className="mt-1 text-sm text-slate-600">
                  {d.valid
                    ? d.kind === "document"
                      ? d.signers.length ? "This document was electronically signed by everyone listed below and certified by the office." : "This document was issued and certified by the office."
                      : "This invoice was issued by the office."
                    : STATUS_TEXT[d.status] ?? "This document is not valid."}
                </p>
              </div>
            </div>
            <dl className="mt-6 grid gap-4 text-sm sm:grid-cols-2">
              <div><dt className="label">{d.kind === "invoice" ? "Invoice" : "Document"}</dt><dd className="font-medium">{d.title}</dd></div>
              <div><dt className="label">Verification code</dt><dd className="font-mono">{d.code}</dd></div>
              {d.kind === "document" ? <>
                <div><dt className="label">{d.signers.length ? "Sent for signature" : "Issued"}</dt><dd>{dateTime(d.issuedAt)}</dd></div>
                <div><dt className="label">{d.signers.length ? "Completed" : "Certified"}</dt><dd>{dateTime(d.completedAt)}</dd></div>
                <div><dt className="label">Pages (before certificate)</dt><dd>{d.pageCount}</dd></div>
              </> : <>
                <div><dt className="label">Billed to</dt><dd>{d.clientName}</dd></div>
                <div><dt className="label">Issued / due</dt><dd>{date(d.issueDate)} / {date(d.dueDate)}</dd></div>
                <div><dt className="label">Total</dt><dd>{money(d.totalCents, d.currency)}</dd></div>
                <div><dt className="label">Paid</dt><dd>{money(d.paidCents, d.currency)}{d.status === "PAID" && " — paid in full"}</dd></div>
              </>}
            </dl>
            {d.kind === "document" && d.signers.length > 0 && (
              <div className="mt-6">
                <h2 className="label">Signers</h2>
                <ul className="divide-y divide-slate-100 rounded-md border border-slate-200 text-sm">
                  {d.signers.map((s: any, i: number) => (
                    <li key={i} className="flex flex-wrap justify-between gap-2 px-4 py-2.5">
                      <span><span className="font-medium">{s.name}</span>{s.role && <span className="text-slate-500"> · {s.role}</span>}<span className="block text-xs text-slate-500">{s.email}</span></span>
                      <span className="text-xs text-slate-600">{s.signedAt ? `Signed ${dateTime(s.signedAt)}` : s.status.toLowerCase()}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {d.signedSha256 && <p className="mt-4 break-all text-xs text-slate-400">SHA-256 of the issued file: <span className="font-mono">{d.signedSha256}</span></p>}
          </div>
          {d.kind === "document" && d.valid && (
            <section className="card mt-6 p-6">
              <h2 className="font-serif text-lg font-bold text-navy-900">Is your copy unaltered?</h2>
              <p className="mb-4 mt-1 text-sm text-slate-500">If you have the PDF file, check that it is identical to the one we issued.</p>
              <FileCheck code={d.code} />
            </section>
          )}
        </>
      )}
    </VerifyShell>
  );
}
