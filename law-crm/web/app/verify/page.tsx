"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { VerifyShell } from "@/components/VerifyShell";
import { FileCheck } from "@/components/FileCheck";

export default function VerifyHome() {
  const router = useRouter();
  const [code, setCode] = useState("");
  return (
    <VerifyShell>
      <section className="card p-6">
        <h1 className="font-serif text-xl font-bold text-navy-900">Enter the verification code</h1>
        <p className="mt-1 text-sm text-slate-500">You find it next to the QR code at the bottom of every page, e.g. K7QM3-XPA9T-WE4RZ. Or simply scan the QR code with your phone camera.</p>
        <form className="mt-4 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (code.trim()) router.push(`/verify/${encodeURIComponent(code.trim())}`); }}>
          <input className="input font-mono uppercase" value={code} onChange={(e) => setCode(e.target.value)} placeholder="XXXXX-XXXXX-XXXXX" aria-label="Verification code" />
          <button className="btn-primary">Verify</button>
        </form>
      </section>
      <section className="card mt-6 p-6">
        <h2 className="mb-3 font-serif text-lg font-bold text-navy-900">Or check a PDF file</h2>
        <FileCheck />
      </section>
    </VerifyShell>
  );
}
