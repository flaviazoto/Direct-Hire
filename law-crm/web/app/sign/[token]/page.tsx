"use client";
import { useEffect, useRef, useState } from "react";
import { api, date, dateTime } from "@/lib/api";
import { SignaturePad, type SignaturePadHandle } from "@/components/SignaturePad";
import { Badge, ErrorBox, Modal } from "@/components/ui";

export default function SignPage({ params }: { params: { token: string } }) {
  const [info, setInfo] = useState<any>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [mode, setMode] = useState<"DRAWN" | "TYPED">("DRAWN");
  const [name, setName] = useState("");
  const [consent, setConsent] = useState(false);
  const [drawn, setDrawn] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState("");
  const [done, setDone] = useState<null | "signed" | "declined">(null);
  const pad = useRef<SignaturePadHandle>(null);
  const t = encodeURIComponent(params.token);

  const load = () => api(`/sign/${t}`).then((d) => { setInfo(d); setName((n) => n || d.signer.name); }).catch((e) => setLoadError(e.message));
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = async () => {
    setError(null);
    const signature = mode === "DRAWN" ? pad.current?.toDataURL() : undefined;
    if (mode === "DRAWN" && !signature) return setError("Please draw your signature in the box.");
    setBusy(true);
    try {
      await api(`/sign/${t}`, { body: { kind: mode, typedName: name, signature, consent } });
      setDone("signed");
      await load();
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const doDecline = async () => {
    setError(null);
    try { await api(`/sign/${t}/decline`, { body: { reason } }); setDeclining(false); setDone("declined"); await load(); }
    catch (e) { setError((e as Error).message); setDeclining(false); }
  };

  if (loadError) {
    return <Shell><div className="card mx-auto max-w-lg p-8 text-center"><h1 className="font-serif text-xl font-bold text-navy-900">Link not available</h1><p className="mt-2 text-sm text-slate-600">{loadError}</p></div></Shell>;
  }
  if (!info) return <Shell><p className="py-20 text-center text-sm text-slate-400">Loading document…</p></Shell>;
  const pdf = `/api/sign/${t}/pdf`;

  return (
    <Shell office={info.office.name}>
      <div className="mb-6">
        <p className="text-sm text-slate-500">{info.office.name} asks you to sign</p>
        <h1 className="font-serif text-2xl font-bold text-navy-900 sm:text-3xl">{info.document.title}</h1>
        {info.document.message && <p className="mt-3 rounded-md border-l-4 border-gold-500 bg-white px-4 py-3 text-sm text-slate-700 shadow-sm">{info.document.message}</p>}
      </div>
      <div className="grid gap-6 lg:grid-cols-[1fr_400px]">
        <section className="card overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-2.5 text-sm">
            <span className="font-medium">Read the document · {info.document.pageCount} page{info.document.pageCount > 1 ? "s" : ""}</span>
            <a className="text-navy-600 hover:underline" href={`${pdf}?download=1`}>Download</a>
          </div>
          <iframe title="Document" src={pdf} className="h-[70vh] min-h-[480px] w-full bg-slate-100" />
          <a href={pdf} target="_blank" className="block border-t border-slate-200 px-4 py-2.5 text-center text-sm font-medium text-navy-600 lg:hidden">Open the document full screen</a>
        </section>

        <aside className="space-y-4">
          {done === "signed" && (
            <div className="card border-emerald-200 bg-emerald-50 p-5 text-sm text-emerald-900">
              <p className="font-semibold">Thank you — your signature has been recorded.</p>
              {info.document.status === "COMPLETED"
                ? <p className="mt-1">Everyone has signed. A copy has been emailed to you.</p>
                : <p className="mt-1">You will receive the final copy by email when everyone has signed.</p>}
            </div>
          )}
          {done === "declined" && <div className="card border-slate-200 p-5 text-sm">You declined to sign. The office has been told.</div>}

          {info.canSign && !done ? (
            <div className="card p-5">
              <h2 className="font-semibold text-navy-900">Your signature</h2>
              <p className="mb-4 text-xs text-slate-500">Signing as {info.signer.email}{info.signer.role ? ` · ${info.signer.role}` : ""}</p>
              <ErrorBox error={error} />
              <label className="mb-4 block"><span className="label">Full name</span>
                <input className="input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
              </label>
              <div className="mb-3 inline-flex rounded-md bg-slate-100 p-1 text-sm">
                {(["DRAWN", "TYPED"] as const).map((m) => (
                  <button key={m} onClick={() => setMode(m)} className={`rounded px-3 py-1.5 font-medium ${mode === m ? "bg-white text-navy-900 shadow-sm" : "text-slate-500"}`}>{m === "DRAWN" ? "Draw" : "Type"}</button>
                ))}
              </div>
              {mode === "DRAWN" ? (
                <>
                  <SignaturePad ref={pad} onChange={(empty) => setDrawn(!empty)} />
                  {drawn && <button className="mt-1 text-xs text-slate-500 underline" onClick={() => pad.current?.clear()}>Clear</button>}
                </>
              ) : (
                <div className="flex h-44 items-center justify-center rounded-md border-2 border-dashed border-slate-300 bg-white px-4">
                  <span className="truncate font-serif text-4xl italic text-navy-900">{name || "Your name"}</span>
                </div>
              )}
              <label className="mt-4 flex items-start gap-2 text-sm text-slate-700">
                <input type="checkbox" className="mt-1" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
                <span>I have read this document and agree to sign it electronically. I understand my electronic signature is as binding as a handwritten one.</span>
              </label>
              <button className="btn-primary mt-4 w-full py-3 text-base" disabled={!consent || busy || name.trim().length < 2} onClick={submit}>{busy ? "Signing…" : "Sign document"}</button>
              <button className="mt-3 w-full text-center text-xs text-slate-500 underline" onClick={() => setDeclining(true)}>I do not want to sign</button>
            </div>
          ) : !done && (
            <div className="card p-5 text-sm">
              <p className="font-semibold text-navy-900">{info.signer.status === "SIGNED" ? `You signed on ${dateTime(info.signer.signedAt)}.` : "This document cannot be signed right now."}</p>
              {info.signer.status !== "SIGNED" && info.reason && <p className="mt-1 text-slate-600">{info.reason}</p>}
            </div>
          )}

          {info.document.hasSignedCopy && (
            <div className="card p-5 text-sm">
              <p className="font-semibold text-navy-900">Final signed copy</p>
              <a className="btn-primary mt-3 w-full" href={`${pdf}?signed=1&download=1`}>Download signed PDF</a>
              <a className="mt-2 block text-center text-xs text-navy-600 underline" href={`/verify/${info.document.verifyCode}`}>Verification page</a>
            </div>
          )}

          <div className="card p-5">
            <h2 className="mb-3 text-sm font-semibold text-navy-900">Signers</h2>
            <ul className="space-y-2 text-sm">
              {info.signers.map((s: any, i: number) => (
                <li key={i} className="flex items-center justify-between gap-2"><span>{s.name}{s.role && <span className="text-xs text-slate-500"> · {s.role}</span>}</span><Badge status={s.status === "SIGNED" ? "SIGNED" : s.status === "DECLINED" ? "DECLINED" : "PENDING"} label={s.status === "SIGNED" ? "Signed" : s.status === "DECLINED" ? "Declined" : "Pending"} /></li>
              ))}
            </ul>
            {info.document.expiresAt && info.document.status === "SENT" && <p className="mt-3 text-xs text-slate-400">Open until {date(info.document.expiresAt)}</p>}
          </div>
        </aside>
      </div>
      {declining && (
        <Modal title="Decline to sign" onClose={() => setDeclining(false)}>
          <p className="mb-3 text-sm text-slate-600">Tell {info.office.name} why, so they can follow up. The signing request will be closed for everyone.</p>
          <textarea className="input min-h-[90px]" value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />
          <div className="mt-4 flex justify-end gap-2">
            <button className="btn-secondary" onClick={() => setDeclining(false)}>Back</button>
            <button className="btn-danger" disabled={reason.trim().length < 3} onClick={doDecline}>Decline</button>
          </div>
        </Modal>
      )}
    </Shell>
  );
}

function Shell({ children, office }: { children: React.ReactNode; office?: string }) {
  return (
    <div className="min-h-screen">
      <header className="bg-navy-900 px-4 py-4 text-white sm:px-8">
        <div className="mx-auto flex max-w-6xl items-center justify-between">
          <span className="font-serif text-lg font-bold">{office ?? "Secure document signing"}</span>
          <span className="text-xs text-slate-300">🔒 Secure electronic signature</span>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-8">{children}</main>
    </div>
  );
}
