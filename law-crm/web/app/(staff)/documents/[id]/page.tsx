"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, dateTime } from "@/lib/api";
import { useUser } from "@/components/user";
import { Badge, ErrorBox, Field, Loading, Modal, Notice, PageHeader, useApi } from "@/components/ui";

type SignerRow = { name: string; email: string; role: string };

const EVENT_LABEL: Record<string, string> = {
  CREATED: "Document created",
  SENT: "Sent for signature",
  SENT_TO_SIGNER: "Signing link emailed",
  REMINDER_SENT: "Reminder emailed",
  LINK_COPIED: "Signing link copied by staff",
  VIEWED: "Opened by signer",
  SIGNED: "Signed",
  DECLINED: "Declined",
  COMPLETED: "All signatures collected",
  ISSUED: "Issued and certified",
  VOIDED: "Cancelled",
  EXPIRED: "Expired",
};

function SignerEditor({ doc, onSent }: { doc: any; onSent: () => void }) {
  const me = useUser()!;
  const [rows, setRows] = useState<SignerRow[]>(doc.signers.map((s: any) => ({ name: s.name, email: s.email, role: s.role ?? "" })));
  const [order, setOrder] = useState(doc.signingOrder);
  const [message, setMessage] = useState(doc.message ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    // Start with the client as first signer when nothing is set yet.
    if (doc.signers.length === 0 && doc.client?.email) setRows([{ name: doc.client.name, email: doc.client.email, role: "Client" }]);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const update = (i: number, k: keyof SignerRow, v: string) => setRows(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const move = (i: number, d: number) => {
    const next = [...rows];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    setRows(next);
  };
  const add = (r: SignerRow) => setRows([...rows, r]);
  const has = (email?: string) => !!email && rows.some((r) => r.email.toLowerCase() === email.toLowerCase());

  const save = async () => {
    await api(`/documents/${doc.id}/signers`, { method: "PUT", body: { signingOrder: order, message, signers: rows.filter((r) => r.name || r.email) } });
  };
  const send = async () => {
    setBusy(true); setError(null);
    try {
      await save();
      await api(`/documents/${doc.id}/send`, { method: "POST" });
      setConfirming(false);
      onSent();
    } catch (e) { setError((e as Error).message); setConfirming(false); } finally { setBusy(false); }
  };
  const saveOnly = async () => {
    setBusy(true); setError(null);
    try { await save(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const count = rows.filter((r) => r.name || r.email).length;

  return (
    <section className="card p-5">
      <h2 className="font-semibold text-navy-900">Who signs?</h2>
      <p className="mb-4 mt-1 text-sm text-slate-500">Each person receives a personal link by email. Leave the list empty to issue the document as certified by the office, without signatures.</p>
      <ErrorBox error={error} />
      <div className="space-y-3">
        {rows.map((r, i) => (
          <div key={i} className="grid items-end gap-2 rounded-md border border-slate-200 p-3 sm:grid-cols-[24px_1fr_1fr_140px_auto]">
            <span className="hidden pb-2 text-center text-sm font-bold text-slate-400 sm:block">{i + 1}</span>
            <Field label="Name"><input className="input" value={r.name} onChange={(e) => update(i, "name", e.target.value)} /></Field>
            <Field label="Email"><input className="input" type="email" value={r.email} onChange={(e) => update(i, "email", e.target.value)} /></Field>
            <Field label="Role"><input className="input" value={r.role} placeholder="e.g. Client" onChange={(e) => update(i, "role", e.target.value)} /></Field>
            <div className="flex gap-1 pb-0.5">
              <button className="btn-secondary btn-sm" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move up">↑</button>
              <button className="btn-secondary btn-sm" disabled={i === rows.length - 1} onClick={() => move(i, 1)} aria-label="Move down">↓</button>
              <button className="btn-danger btn-sm" onClick={() => setRows(rows.filter((_, j) => j !== i))} aria-label="Remove">✕</button>
            </div>
          </div>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button className="btn-secondary btn-sm" onClick={() => add({ name: "", email: "", role: "" })}>+ Add signer</button>
        {doc.client?.email && !has(doc.client.email) && <button className="btn-secondary btn-sm" onClick={() => add({ name: doc.client.name, email: doc.client.email, role: "Client" })}>+ {doc.client.name} (client)</button>}
        {!has(me.email) && <button className="btn-secondary btn-sm" onClick={() => add({ name: me.name, email: me.email, role: "Attorney" })}>+ Me ({me.name})</button>}
      </div>
      {count > 1 && (
        <div className="mt-5 flex flex-wrap gap-5 text-sm">
          <label className="flex items-center gap-2"><input type="radio" checked={order === "PARALLEL"} onChange={() => setOrder("PARALLEL")} /> Everyone at once</label>
          <label className="flex items-center gap-2"><input type="radio" checked={order === "SEQUENTIAL"} onChange={() => setOrder("SEQUENTIAL")} /> One after another, in this order</label>
        </div>
      )}
      {count > 0 && (
        <Field label="Message to signers (optional)" className="mt-5">
          <textarea className="input min-h-[70px]" value={message} onChange={(e) => setMessage(e.target.value)} placeholder="e.g. Please review and sign the fee agreement we discussed." />
        </Field>
      )}
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <button className="btn-secondary" onClick={saveOnly} disabled={busy}>Save draft</button>
        <button className="btn-primary" onClick={() => setConfirming(true)} disabled={busy}>{count ? "Send for signature" : "Issue without signatures"}</button>
      </div>
      {confirming && (
        <Modal title={count ? "Send for signature?" : "Issue this document?"} onClose={() => setConfirming(false)}>
          <p className="text-sm text-slate-600">
            {count
              ? `${count} signer${count > 1 ? "s" : ""} will receive a signing link by email${count > 1 && order === "SEQUENTIAL" ? ", one after another" : ""}. The document can no longer be edited.`
              : "The document will be certified by the office right away: a QR code and verification code are added to every page."}
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <button className="btn-secondary" onClick={() => setConfirming(false)}>Back</button>
            <button className="btn-primary" onClick={send} disabled={busy}>{busy ? "Working…" : count ? "Send now" : "Issue now"}</button>
          </div>
        </Modal>
      )}
    </section>
  );
}

function SignerStatus({ doc, reload }: { doc: any; reload: () => void }) {
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const open = doc.status === "SENT";

  const remind = async (s: any) => {
    setError(null); setMsg(null);
    try { await api(`/documents/${doc.id}/signers/${s.id}/remind`, { method: "POST" }); setMsg(`Reminder sent to ${s.email}.`); reload(); }
    catch (e) { setError((e as Error).message); }
  };
  const copy = async (s: any) => {
    setError(null); setMsg(null);
    try {
      const { link } = await api(`/documents/${doc.id}/signers/${s.id}/link`);
      await navigator.clipboard.writeText(link).catch(() => window.prompt("Copy this link:", link));
      setMsg(`Signing link for ${s.name} copied. Share it only with them.`);
    } catch (e) { setError((e as Error).message); }
  };

  return (
    <section className="card overflow-x-auto">
      <h2 className="border-b border-slate-200 px-5 py-3 font-semibold text-navy-900">Signers{doc.signingOrder === "SEQUENTIAL" && doc.signers.length > 1 ? " (in order)" : ""}</h2>
      <div className="px-5 pt-4"><ErrorBox error={error} />{msg && <Notice tone="success">{msg}</Notice>}</div>
      <table className="table">
        <tbody>
          {doc.signers.map((s: any) => (
            <tr key={s.id}>
              <td><div className="font-medium">{s.name}</div><div className="text-xs text-slate-500">{s.email}{s.role ? ` · ${s.role}` : ""}</div></td>
              <td><Badge status={s.status} />{s.declineReason && <div className="mt-1 text-xs text-red-700">“{s.declineReason}”</div>}</td>
              <td className="text-xs text-slate-500">{s.signedAt ? `Signed ${dateTime(s.signedAt)}` : s.lastNotifiedAt ? `Emailed ${dateTime(s.lastNotifiedAt)}` : ""}</td>
              <td className="whitespace-nowrap text-right">
                {open && (s.status === "PENDING" || s.status === "VIEWED") && <>
                  <button className="btn-secondary btn-sm mr-1" onClick={() => remind(s)}>Remind</button>
                  <button className="btn-secondary btn-sm" onClick={() => copy(s)}>Copy link</button>
                </>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

export default function DocumentPage({ params }: { params: { id: string } }) {
  const router = useRouter();
  const { data, error, reload } = useApi(`/documents/${params.id}`);
  const [voiding, setVoiding] = useState(false);
  const [reason, setReason] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Loading />;
  const doc = data.document;
  const done = doc.status === "COMPLETED" && doc.signedSha256;
  const pdfUrl = done ? `/api/documents/${doc.id}/signed` : `/api/documents/${doc.id}/original`;

  const doVoid = async () => {
    try { await api(`/documents/${doc.id}/void`, { body: { reason } }); setVoiding(false); reload(); }
    catch (e) { setActionError((e as Error).message); setVoiding(false); }
  };
  const remove = async () => {
    if (!confirm("Delete this draft?")) return;
    await api(`/documents/${doc.id}`, { method: "DELETE" });
    router.replace("/documents");
  };
  const retry = async () => {
    try { await api(`/documents/${doc.id}/finalize`, { method: "POST" }); reload(); } catch (e) { setActionError((e as Error).message); }
  };

  return (
    <>
      <PageHeader
        back={{ href: "/documents", label: "Documents" }}
        title={doc.title}
        subtitle={<span className="flex flex-wrap items-center gap-2"><Badge status={doc.status} />
          {doc.client && <Link className="hover:underline" href={`/clients/${doc.client.id}`}>{doc.client.name}</Link>}
          {doc.template && <span>· from “{doc.template.name}”</span>}
          {doc.feeAgreement && <span>· fee agreement “{doc.feeAgreement.title}”</span>}
          <span>· created by {doc.createdBy.name}</span></span>}
        actions={<>
          {done && <a className="btn-primary" href={`${pdfUrl}?download=1`}>Download {doc.signers.length ? "signed" : "certified"} PDF</a>}
          <a className="btn-secondary" href={`/api/documents/${doc.id}/original?download=1`}>Original PDF</a>
          {doc.status === "SENT" && <button className="btn-danger" onClick={() => setVoiding(true)}>Cancel request</button>}
          {doc.status === "DRAFT" && <button className="btn-danger" onClick={remove}>Delete draft</button>}
        </>}
      />
      <ErrorBox error={actionError} />
      {done && (
        <Notice tone="success">
          <b>{doc.signers.length ? "Fully signed" : "Issued and certified"}</b> on {dateTime(doc.completedAt)}. Every page carries a QR code and the verification code{" "}
          <span className="font-mono font-semibold">{doc.verifyCode}</span>. Anyone can check it at{" "}
          <a className="font-semibold underline" target="_blank" href={`/verify/${doc.verifyCode}`}>the verification page</a>.
        </Notice>
      )}
      {doc.status === "COMPLETED" && !doc.signedSha256 && (
        <Notice tone="warn">Everyone has signed, but the signed copy has not been produced yet. <button className="font-semibold underline" onClick={retry}>Try again</button></Notice>
      )}
      {doc.status === "SENT" && <Notice>Waiting for signatures. Signers get automatic reminders, and the request expires on {dateTime(doc.expiresAt)}.</Notice>}

      <div className="grid gap-6 xl:grid-cols-[1fr_440px]">
        <div className="space-y-6">
          {doc.status === "DRAFT" ? <SignerEditor doc={doc} onSent={reload} /> : doc.signers.length > 0 && <SignerStatus doc={doc} reload={reload} />}
          <section className="card">
            <h2 className="border-b border-slate-200 px-5 py-3 font-semibold text-navy-900">Audit trail</h2>
            <ol className="divide-y divide-slate-100 text-sm">
              {doc.events.map((e: any) => (
                <li key={e.id} className="flex flex-wrap justify-between gap-2 px-5 py-2.5">
                  <span><span className="font-medium">{EVENT_LABEL[e.type] ?? e.type}</span>
                    {(e.signer || e.detail) && <span className="text-slate-500"> — {e.signer ? `${e.signer.name} <${e.signer.email}>` : e.detail}</span>}</span>
                  <span className="text-xs text-slate-400">{dateTime(e.at)}{e.ip ? ` · IP ${e.ip}` : ""}</span>
                </li>
              ))}
            </ol>
            <div className="border-t border-slate-100 px-5 py-3 text-xs text-slate-400">
              Original SHA-256: <span className="break-all font-mono">{doc.originalSha256}</span>
              {doc.signedSha256 && <><br />Final SHA-256: <span className="break-all font-mono">{doc.signedSha256}</span></>}
            </div>
          </section>
        </div>
        <section className="card overflow-hidden">
          <h2 className="border-b border-slate-200 px-5 py-3 font-semibold text-navy-900">{done ? "Final document" : "Preview"} · {doc.pageCount} page{doc.pageCount > 1 ? "s" : ""}</h2>
          <iframe title="Document preview" src={pdfUrl} className="h-[720px] w-full bg-slate-100" />
        </section>
      </div>
      {voiding && (
        <Modal title="Cancel signing request" onClose={() => setVoiding(false)}>
          <p className="mb-3 text-sm text-slate-600">The signing links stop working and pending signers are told by email.</p>
          <Field label="Reason"><input className="input" value={reason} onChange={(e) => setReason(e.target.value)} autoFocus /></Field>
          <div className="mt-5 flex justify-end gap-2">
            <button className="btn-secondary" onClick={() => setVoiding(false)}>Back</button>
            <button className="btn-danger" disabled={!reason.trim()} onClick={doVoid}>Cancel request</button>
          </div>
        </Modal>
      )}
    </>
  );
}
