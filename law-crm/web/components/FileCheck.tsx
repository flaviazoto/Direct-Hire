"use client";
import { useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import { ErrorBox } from "./ui";

/** Uploads a PDF and compares its SHA-256 with what the office issued. The file is not stored. */
export function FileCheck({ code }: { code?: string }) {
  const [result, setResult] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const check = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true); setError(null); setResult(null);
    const form = new FormData();
    form.append("file", file);
    if (code) form.append("code", code);
    try { setResult(await api("/verify/check", { form })); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };

  return (
    <div>
      <ErrorBox error={error} />
      <label className="flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-slate-300 bg-white px-6 py-8 text-center hover:border-navy-600">
        <span className="font-medium text-navy-800">{busy ? "Checking…" : "Choose the PDF you received"}</span>
        <span className="mt-1 text-xs text-slate-500">It is compared with our records on our server and not kept.</span>
        <input type="file" accept="application/pdf,.pdf" className="sr-only" onChange={(e) => check(e.target.files?.[0])} />
      </label>
      {result && (
        result.match === "signed" ? (
          <div className="mt-4 rounded-md border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
            <b>✓ Authentic.</b> This file is exactly the copy issued by our office.
            {!code && result.code && <> <Link className="underline" href={`/verify/${result.code}`}>See its details</Link>.</>}
          </div>
        ) : result.match === "original" ? (
          <div className="mt-4 rounded-md border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            This is the version that was <b>sent for signature</b>, before signing. It is genuine but is not the final signed copy.
          </div>
        ) : (
          <div className="mt-4 rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-900">
            <b>✗ No match.</b> This file is not identical to any document we issued{code ? " under this code" : ""}. It may have been changed, or it may be a scan or printout — in that case, compare its contents with the details on this page.
            <div className="mt-1 break-all font-mono text-xs opacity-70">SHA-256 {result.sha256}</div>
          </div>
        )
      )}
    </div>
  );
}
