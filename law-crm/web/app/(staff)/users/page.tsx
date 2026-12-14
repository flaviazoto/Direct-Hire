"use client";
import { useState } from "react";
import { api, date } from "@/lib/api";
import { useUser } from "@/components/user";
import { Badge, ErrorBox, Field, Loading, Modal, PageHeader, useApi } from "@/components/ui";

export default function Users() {
  const me = useUser()!;
  const { data, error, reload } = useApi("/users");
  const [adding, setAdding] = useState(false);
  const [v, setV] = useState({ name: "", email: "", role: "LAWYER", password: "" });
  const [formError, setFormError] = useState<string | null>(null);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    try { await api("/users", { body: v }); setAdding(false); setV({ name: "", email: "", role: "LAWYER", password: "" }); reload(); }
    catch (err) { setFormError((err as Error).message); }
  };
  const toggle = async (u: any) => { await api(`/users/${u.id}`, { method: "PATCH", body: { active: !u.active } }).catch((e) => alert(e.message)); reload(); };

  return (
    <>
      <PageHeader title="Team" subtitle="People who can sign in to the CRM." actions={me.role === "ADMIN" && <button className="btn-primary" onClick={() => setAdding(true)}>Add person</button>} />
      <ErrorBox error={error} />
      <div className="card overflow-x-auto">
        {!data ? <Loading /> : (
          <table className="table">
            <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Since</th><th /></tr></thead>
            <tbody>{data.users.map((u: any) => (
              <tr key={u.id}>
                <td className="font-medium">{u.name}</td><td>{u.email}</td><td>{u.role.toLowerCase()}</td><td>{date(u.createdAt)}</td>
                <td className="text-right">{!u.active && <Badge status="VOID" label="Deactivated" />} {me.role === "ADMIN" && u.id !== me.id && <button className="btn-secondary btn-sm ml-2" onClick={() => toggle(u)}>{u.active ? "Deactivate" : "Reactivate"}</button>}</td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </div>
      {adding && (
        <Modal title="Add person" onClose={() => setAdding(false)}>
          <form onSubmit={create} className="space-y-4">
            <ErrorBox error={formError} />
            <Field label="Name"><input className="input" required value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></Field>
            <Field label="Email"><input className="input" type="email" required value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} /></Field>
            <Field label="Role" hint="Admins can also manage the team.">
              <select className="input" value={v.role} onChange={(e) => setV({ ...v, role: e.target.value })}>
                <option value="LAWYER">Lawyer</option><option value="STAFF">Staff</option><option value="ADMIN">Admin</option>
              </select>
            </Field>
            <Field label="First password" hint="At least 10 characters. Share it privately."><input className="input" type="password" autoComplete="new-password" required minLength={10} value={v.password} onChange={(e) => setV({ ...v, password: e.target.value })} /></Field>
            <div className="flex justify-end"><button className="btn-primary">Add</button></div>
          </form>
        </Modal>
      )}
    </>
  );
}
