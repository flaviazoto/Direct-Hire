"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { ErrorBox, Field, Loading, Notice, PageHeader, useApi } from "@/components/ui";

const STARTER = `# Title of the document

This agreement is made on {{today}} between {{office.name}} and {{client.name}}, ID {{client.taxId}}.

## 1. First clause
Write the text here. Use {{matter}} or any other name in double braces for details you will fill in each time.
`;

export default function TemplateEditor({ params }: { params: { id: string } }) {
  const isNew = params.id === "new";
  const router = useRouter();
  const { data, error: loadError } = useApi(isNew ? "/templates" : `/templates/${params.id}`);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [body, setBody] = useState(isNew ? STARTER : "");
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!isNew && data?.template) {
      setName(data.template.name);
      setDescription(data.template.description ?? "");
      setBody(data.template.body);
    }
  }, [data, isNew]);

  if (loadError) return <ErrorBox error={loadError} />;
  if (!data) return <Loading />;

  const insert = (key: string) => {
    const el = area.current;
    const token = `{{${key}}}`;
    if (!el) return setBody(body + token);
    const { selectionStart: a, selectionEnd: b } = el;
    setBody(body.slice(0, a) + token + body.slice(b));
    requestAnimationFrame(() => { el.focus(); el.selectionStart = el.selectionEnd = a + token.length; });
  };

  const save = async () => {
    setBusy(true); setError(null); setSaved(false);
    try {
      const r = await api(isNew ? "/templates" : `/templates/${params.id}`, { method: isNew ? "POST" : "PUT", body: { name, description, body } });
      if (isNew) router.replace(`/templates/${r.template.id}`);
      else setSaved(true);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };

  const remove = async () => {
    if (!confirm("Delete this template?")) return;
    try { await api(`/templates/${params.id}`, { method: "DELETE" }); router.replace("/templates"); }
    catch (e) { setError((e as Error).message); }
  };

  const custom = [...new Set([...body.matchAll(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g)].map((m) => m[1]))].filter((k) => k !== "today");

  return (
    <>
      <PageHeader
        back={{ href: "/templates", label: "Templates" }}
        title={isNew ? "New template" : name || "Template"}
        actions={<>
          {!isNew && <button className="btn-danger" onClick={remove}>Delete</button>}
          {!isNew && <button className="btn-secondary" onClick={() => router.push(`/documents/new?templateId=${params.id}`)}>Use template</button>}
          <button className="btn-primary" onClick={save} disabled={busy || !name.trim() || !body.trim()}>{busy ? "Saving…" : "Save"}</button>
        </>}
      />
      <ErrorBox error={error} />
      {saved && <Notice tone="success">Template saved.</Notice>}
      <div className="grid gap-6 lg:grid-cols-[1fr_280px]">
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Name"><input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Power of attorney" /></Field>
            <Field label="Description"><input className="input" value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
          </div>
          <Field label="Text" hint='"# " starts a heading, "## " a subheading. Leave a blank line between paragraphs.'>
            <textarea ref={area} className="input min-h-[520px] font-mono text-[13px] leading-6" value={body} onChange={(e) => setBody(e.target.value)} spellCheck />
          </Field>
        </div>
        <aside className="card h-fit p-4 lg:sticky lg:top-6">
          <h2 className="mb-1 text-sm font-semibold text-navy-900">Automatic fields</h2>
          <p className="mb-3 text-xs text-slate-500">Click to insert. Filled from the client and fee agreement.</p>
          <div className="flex flex-wrap gap-1.5">
            {data.builtInFields.map((f: any) => (
              <button key={f.key} title={f.label} onClick={() => insert(f.key)} className="rounded border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[11px] text-navy-700 hover:border-navy-600">{f.key}</button>
            ))}
          </div>
          <h2 className="mb-1 mt-5 text-sm font-semibold text-navy-900">Your own fields</h2>
          <p className="mb-2 text-xs text-slate-500">Any other {"{{name}}"} is asked for when the document is created.</p>
          {custom.length === 0 ? <p className="text-xs text-slate-400">None yet</p> : (
            <div className="flex flex-wrap gap-1.5">{custom.map((k) => <span key={k} className="rounded bg-amber-50 px-2 py-1 font-mono text-[11px] text-amber-800">{k}</span>)}</div>
          )}
        </aside>
      </div>
    </>
  );
}
