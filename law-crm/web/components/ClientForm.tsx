"use client";
import { useState } from "react";
import { api } from "@/lib/api";
import { ErrorBox, Field } from "./ui";

export type ClientInput = { type: "PERSON" | "COMPANY"; name: string; email: string; phone: string; taxId: string; address: string; notes: string };
const EMPTY: ClientInput = { type: "PERSON", name: "", email: "", phone: "", taxId: "", address: "", notes: "" };

export function ClientForm({ initial, id, onSaved }: { initial?: Partial<ClientInput>; id?: string; onSaved: (client: any) => void }) {
  const [v, setV] = useState<ClientInput>({ ...EMPTY, ...Object.fromEntries(Object.entries(initial ?? {}).map(([k, x]) => [k, x ?? ""])) });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof ClientInput) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setV({ ...v, [k]: e.target.value });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await api(id ? `/clients/${id}` : "/clients", { method: id ? "PUT" : "POST", body: v });
      onSaved(r.client);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <ErrorBox error={error} />
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Type">
          <select className="input" value={v.type} onChange={set("type")}>
            <option value="PERSON">Person</option>
            <option value="COMPANY">Company</option>
          </select>
        </Field>
        <Field label={v.type === "COMPANY" ? "Company name" : "Full name"} className="sm:col-span-2">
          <input className="input" required value={v.name} onChange={set("name")} autoFocus />
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Email" hint="Used for signing requests and invoices"><input className="input" type="email" value={v.email} onChange={set("email")} /></Field>
        <Field label="Phone"><input className="input" value={v.phone} onChange={set("phone")} /></Field>
        <Field label={v.type === "COMPANY" ? "Company registration / tax ID" : "ID / tax number"}><input className="input" value={v.taxId} onChange={set("taxId")} /></Field>
        <Field label="Address"><input className="input" value={v.address} onChange={set("address")} /></Field>
      </div>
      <Field label="Notes"><textarea className="input min-h-[80px]" value={v.notes} onChange={set("notes")} /></Field>
      <div className="flex justify-end"><button className="btn-primary" disabled={busy}>{busy ? "Saving…" : "Save client"}</button></div>
    </form>
  );
}
