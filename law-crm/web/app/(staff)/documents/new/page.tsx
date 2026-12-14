"use client";
import { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { api } from "@/lib/api";
import { ErrorBox, Field, Notice, PageHeader, useApi } from "@/components/ui";

function NewDocument() {
  const router = useRouter();
  const params = useSearchParams();
  const [mode, setMode] = useState<"template" | "upload">("template");
  const [templateId, setTemplateId] = useState(params.get("templateId") ?? "");
  const [clientId, setClientId] = useState(params.get("clientId") ?? "");
  const [feeAgreementId, setFeeAgreementId] = useState(params.get("feeAgreementId") ?? "");
  const [title, setTitle] = useState("");
  const [values, setValues] = useState<Record<string, string>>({});
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [missing, setMissing] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const templates = useApi("/templates");
  const clients = useApi("/clients");
  const fees = useApi(clientId ? `/fee-agreements?clientId=${clientId}` : null);
  const tpl = useApi(templateId ? `/templates/${templateId}` : null);

  const client = clients.data?.clients.find((c: any) => c.id === clientId);
  useEffect(() => {
    if (tpl.data?.template && !title) setTitle(client ? `${tpl.data.template.name} — ${client.name}` : tpl.data.template.name);
  }, [tpl.data, client]); // eslint-disable-line react-hooks/exhaustive-deps
  const customFields: string[] = useMemo(() => (templateId && tpl.data?.customFields) || [], [templateId, tpl.data]);
  const availableFees = (fees.data?.feeAgreements ?? []).filter((f: any) => !f.document || f.id === feeAgreementId);

  const create = async (allowBlanks = false) => {
    setBusy(true); setError(null); setMissing([]);
    try {
      let r;
      if (mode === "template") {
        r = await api("/documents/from-template", { body: { templateId, clientId: clientId || null, feeAgreementId: feeAgreementId || null, title, values, allowBlanks } });
      } else {
        const form = new FormData();
        form.append("file", file!);
        form.append("title", title);
        if (clientId) form.append("clientId", clientId);
        r = await api("/documents/upload", { form });
      }
      router.push(`/documents/${r.document.id}`);
    } catch (e: any) {
      setError(e.message);
      if (e.data?.missing) setMissing(e.data.missing);
      setBusy(false);
    }
  };

  const ready = title.trim() && (mode === "template" ? !!templateId : !!file);

  return (
    <>
      <PageHeader back={{ href: "/documents", label: "Documents" }} title="New document" subtitle="Create it, then choose who signs." />
      <div className="mb-6 inline-flex rounded-lg bg-white p-1 ring-1 ring-slate-200">
        {(["template", "upload"] as const).map((m) => (
          <button key={m} onClick={() => setMode(m)} className={`rounded-md px-4 py-2 text-sm font-semibold ${mode === m ? "bg-navy-700 text-white" : "text-slate-600"}`}>
            {m === "template" ? "From a template" : "Upload a PDF"}
          </button>
        ))}
      </div>
      <div className="card max-w-3xl space-y-5 p-6">
        <ErrorBox error={error} />
        {missing.length > 0 && (
          <Notice tone="warn">
            Some fields have no value: <b>{missing.join(", ")}</b>. Fill them in, or{" "}
            <button className="font-semibold underline" onClick={() => create(true)}>create it with blank lines</button> to complete by hand.
          </Notice>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          {mode === "template" && (
            <Field label="Template">
              <select className="input" value={templateId} onChange={(e) => { setTemplateId(e.target.value); setTitle(""); setValues({}); }}>
                <option value="">Choose…</option>
                {templates.data?.templates.map((t: any) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </Field>
          )}
          <Field label="Client">
            <select className="input" value={clientId} onChange={(e) => { setClientId(e.target.value); setFeeAgreementId(""); }}>
              <option value="">{mode === "upload" ? "None" : "Choose…"}</option>
              {clients.data?.clients.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
          {mode === "template" && clientId && (
            <Field label="Fee agreement (optional)" hint="Fills the {{fee.*}} fields; the agreement becomes active when signed.">
              <select className="input" value={feeAgreementId} onChange={(e) => setFeeAgreementId(e.target.value)}>
                <option value="">None</option>
                {availableFees.map((f: any) => <option key={f.id} value={f.id}>{f.title}</option>)}
              </select>
            </Field>
          )}
          <Field label="Document title" className="sm:col-span-2">
            <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Power of attorney — Maria Silva" />
          </Field>
        </div>

        {mode === "upload" && (
          <Field label="PDF file" hint="Up to 20 MB. Password-protected PDFs cannot be signed.">
            <input type="file" accept="application/pdf,.pdf" className="block w-full text-sm file:mr-3 file:rounded-md file:border-0 file:bg-navy-50 file:px-4 file:py-2 file:font-semibold file:text-navy-700"
              onChange={(e) => { const f = e.target.files?.[0] ?? null; setFile(f); if (f && !title) setTitle(f.name.replace(/\.pdf$/i, "")); }} />
          </Field>
        )}

        {mode === "template" && customFields.length > 0 && (
          <div>
            <h2 className="mb-3 text-sm font-semibold text-navy-900">Details for this document</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              {customFields.map((k) => (
                <Field key={k} label={k.replace(/_/g, " ")}>
                  <input className={`input ${missing.includes(k) ? "border-amber-400" : ""}`} value={values[k] ?? ""} onChange={(e) => setValues({ ...values, [k]: e.target.value })} />
                </Field>
              ))}
            </div>
          </div>
        )}
        <div className="flex justify-end">
          <button className="btn-primary" disabled={!ready || busy} onClick={() => create(false)}>{busy ? "Creating…" : "Create document"}</button>
        </div>
      </div>
    </>
  );
}

export default function Page() {
  return <Suspense><NewDocument /></Suspense>;
}
