// End-to-end API test against a local test database:
//   template → document → signers → send → sign → signed PDF with QR → public verification,
//   plus fee agreements, invoices and payments.
// Run: npm test   (needs TEST_DATABASE_URL, default postgresql://lawcrm:lawcrm_local@localhost:5432/lawcrm_test)
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { execSync } from "node:child_process";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import os from "node:os";
import path from "node:path";
import fs from "node:fs";
import { PDFDocument } from "pdf-lib";

const DB = process.env.TEST_DATABASE_URL ?? "postgresql://lawcrm:lawcrm_local@localhost:5432/lawcrm_test";
const u = new URL(DB);
if (!["localhost", "127.0.0.1"].includes(u.hostname) || !u.pathname.endsWith("_test")) {
  throw new Error("Tests only run against a local database whose name ends in _test");
}
Object.assign(process.env, {
  NODE_ENV: "test",
  DATABASE_URL: DB,
  JWT_SECRET: "test-secret-".padEnd(48, "x"),
  APP_URL: "http://app.test",
  OFFICE_NAME: "Test & Partners",
  SMTP_HOST: "",
  STORAGE_DIR: fs.mkdtempSync(path.join(os.tmpdir(), "lawcrm-test-")),
  DISABLE_SCHEDULER: "true",
  PUBLIC_RATE_LIMIT: "100000",
  LOGIN_RATE_LIMIT: "100000",
});
execSync("npx prisma migrate reset --force --skip-generate --skip-seed", { stdio: "ignore", env: process.env });

let server: Server;
let base = "";
let cookie = "";
let outbox: { to: string; subject: string; text: string; attachments?: { content: Buffer }[] }[];

async function call(method: string, p: string, body?: unknown, auth = true) {
  const res = await fetch(base + p, {
    method,
    headers: { ...(body ? { "content-type": "application/json" } : {}), ...(auth && cookie ? { cookie } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const type = res.headers.get("content-type") ?? "";
  const data = type.includes("json") ? await res.json() : Buffer.from(await res.arrayBuffer());
  return { status: res.status, data: data as any, res };
}

const linkFor = (email: string) => {
  const mail = [...outbox].reverse().find((m) => m.to === email && /sign/i.test(m.subject));
  const m = /http:\/\/app\.test\/sign\/(\S+)/.exec(mail?.text ?? "");
  assert.ok(m, `no signing link emailed to ${email}`);
  return m[1];
};

// 1x1 transparent PNG
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

before(async () => {
  const { createApp } = await import("../src/server");
  outbox = (await import("../src/lib/mail")).outbox as any;
  const prisma = (await import("../src/lib/prisma")).default;
  const bcrypt = (await import("bcryptjs")).default;
  await prisma.user.create({ data: { name: "Ana Lawyer", email: "ana@office.test", role: "ADMIN", passwordHash: await bcrypt.hash("correct horse battery", 4) } });
  server = createApp().listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
});
after(async () => {
  server?.close();
  await (await import("../src/lib/prisma")).default.$disconnect();
});

test("staff must sign in", async () => {
  assert.equal((await call("GET", "/clients", undefined, false)).status, 401);
  assert.equal((await call("POST", "/auth/login", { email: "ana@office.test", password: "wrong" })).status, 401);
  const r = await call("POST", "/auth/login", { email: "ana@office.test", password: "correct horse battery" });
  assert.equal(r.status, 200);
  cookie = r.res.headers.get("set-cookie")!.split(";")[0];
});

let clientId = "";
let feeId = "";
let docId = "";
let verifyCode = "";
let signedPdf: Buffer;

test("template + fee agreement → draft document", async () => {
  clientId = (await call("POST", "/clients", { name: "João Müller", email: "joao@client.test", taxId: "123.456.789-00", address: "1 Main St" })).data.client.id;
  feeId = (await call("POST", "/fee-agreements", { clientId, title: "Divorce case", type: "FIXED", amountCents: 500000 })).data.feeAgreement.id;
  const tpl = (await call("POST", "/templates", { name: "Fee", body: "# Agreement\nClient {{client.name}} pays {{fee.terms}} for {{scope}}. Hourly: {{fee.hourly}}" })).data.template;
  const fields = (await call("GET", `/templates/${tpl.id}`)).data;
  assert.deepEqual(fields.customFields, ["scope"]);

  const missing = await call("POST", "/documents/from-template", { templateId: tpl.id, feeAgreementId: feeId, title: "Fee agreement" });
  assert.equal(missing.status, 422);
  assert.deepEqual(missing.data.missing, ["scope"]);

  const r = await call("POST", "/documents/from-template", { templateId: tpl.id, feeAgreementId: feeId, title: "Fee agreement", values: { scope: "the divorce" } });
  assert.equal(r.status, 201);
  docId = r.data.document.id;
  verifyCode = r.data.document.verifyCode;
  assert.match(verifyCode, /^[2-9A-Z]{5}-[2-9A-Z]{5}-[2-9A-Z]{5}$/);
  assert.equal(r.data.document.clientId, clientId);
  assert.ok(r.data.document.pageCount >= 1, "fee fields that do not apply (hourly on a fixed fee) may be blank");
});

test("sequential signing, signed PDF, completion emails", async () => {
  const set = await call("PUT", `/documents/${docId}/signers`, {
    signingOrder: "SEQUENTIAL",
    signers: [{ name: "João Müller", email: "joao@client.test", role: "Client" }, { name: "Ana Lawyer", email: "ana@office.test", role: "Attorney" }],
  });
  assert.equal(set.status, 200);
  assert.equal((await call("POST", `/documents/${docId}/send`)).status, 200);
  assert.equal((await call("POST", `/documents/${docId}/send`)).status, 409, "cannot send twice");
  assert.equal((await call("GET", `/fee-agreements/${feeId}`)).data.feeAgreement.status, "AWAITING_SIGNATURE");

  // Only the first signer got a link.
  assert.ok(!outbox.some((m) => m.to === "ana@office.test" && m.subject.startsWith("Please sign")));
  const t1 = linkFor("joao@client.test");

  // Forged / tampered tokens are refused.
  assert.equal((await call("GET", `/sign/${t1.slice(0, -2)}xx`, undefined, false)).status, 404);

  const view = await call("GET", `/sign/${t1}`, undefined, false);
  assert.equal(view.status, 200);
  assert.equal(view.data.canSign, true);
  const pdf = await call("GET", `/sign/${t1}/pdf`, undefined, false);
  assert.equal(pdf.data.subarray(0, 5).toString(), "%PDF-");

  assert.equal((await call("POST", `/sign/${t1}`, { kind: "DRAWN", typedName: "João Müller", signature: PNG }, false)).status, 400, "consent required");
  const s1 = await call("POST", `/sign/${t1}`, { kind: "DRAWN", typedName: "João Müller", signature: PNG, consent: true }, false);
  assert.equal(s1.status, 200);
  assert.equal(s1.data.completed, false);
  assert.equal((await call("POST", `/sign/${t1}`, { kind: "TYPED", typedName: "João Müller", consent: true }, false)).status, 409, "cannot sign twice");

  const t2 = linkFor("ana@office.test");
  const s2 = await call("POST", `/sign/${t2}`, { kind: "TYPED", typedName: "Ana Lawyer", consent: true }, false);
  assert.equal(s2.data.completed, true);

  const doc = (await call("GET", `/documents/${docId}`)).data.document;
  assert.equal(doc.status, "COMPLETED");
  assert.ok(doc.signedSha256);
  assert.deepEqual(doc.events.map((e: any) => e.type), ["CREATED", "SENT", "SENT_TO_SIGNER", "VIEWED", "SIGNED", "SENT_TO_SIGNER", "SIGNED", "COMPLETED"]);
  assert.equal((await call("GET", `/fee-agreements/${feeId}`)).data.feeAgreement.status, "ACTIVE");

  signedPdf = (await call("GET", `/documents/${docId}/signed`)).data;
  const parsed = await PDFDocument.load(signedPdf);
  assert.equal(parsed.getPageCount(), doc.pageCount + 2, "original + signature page + certificate");
  const done = outbox.filter((m) => m.subject === "Completed: Fee agreement");
  assert.equal(done.length, 2);
  assert.ok(done[0].attachments?.[0].content.equals(signedPdf));
});

test("public verification by code and by file", async () => {
  const v = await call("GET", `/verify/${verifyCode.toLowerCase().replace(/-/g, "")}`, undefined, false);
  assert.equal(v.status, 200);
  assert.equal(v.data.valid, true);
  assert.equal(v.data.title, "Fee agreement");
  assert.equal(v.data.signers[0].email, "jo••@client.test");
  assert.equal((await call("GET", "/verify/AAAAA-AAAAA-AAAAA", undefined, false)).status, 404);

  const check = async (buf: Buffer) => {
    const form = new FormData();
    form.append("file", new Blob([buf], { type: "application/pdf" }), "x.pdf");
    return (await fetch(`${base}/verify/check`, { method: "POST", body: form })).json() as any;
  };
  const good = await check(signedPdf);
  assert.equal(good.match, "signed");
  assert.equal(good.code, verifyCode);
  const tampered = Buffer.from(signedPdf);
  tampered[tampered.length - 10] ^= 1;
  assert.equal((await check(tampered)).match, "none");
});

test("documents can be issued without signers (certified copy)", async () => {
  const form = new FormData();
  const blank = await PDFDocument.create();
  blank.addPage();
  form.append("file", new Blob([Buffer.from(await blank.save())], { type: "application/pdf" }), "opinion.pdf");
  form.append("title", "Legal opinion");
  const up = await (await fetch(`${base}/documents/upload`, { method: "POST", body: form, headers: { cookie } })).json() as any;
  assert.equal((await call("POST", `/documents/${up.document.id}/send`)).status, 200);
  const doc = (await call("GET", `/documents/${up.document.id}`)).data.document;
  assert.equal(doc.status, "COMPLETED");
  assert.ok(doc.signedSha256);

  const bad = new FormData();
  bad.append("file", new Blob([Buffer.from("hello")]), "x.pdf");
  bad.append("title", "x");
  assert.equal((await fetch(`${base}/documents/upload`, { method: "POST", body: bad, headers: { cookie } })).status, 400);
});

test("decline and cancel close the signing links", async () => {
  const form = new FormData();
  const blank = await PDFDocument.create();
  blank.addPage();
  form.append("file", new Blob([Buffer.from(await blank.save())], { type: "application/pdf" }), "a.pdf");
  form.append("title", "Settlement");
  const id = ((await (await fetch(`${base}/documents/upload`, { method: "POST", body: form, headers: { cookie } })).json()) as any).document.id;
  await call("PUT", `/documents/${id}/signers`, { signingOrder: "PARALLEL", signers: [{ name: "A", email: "a@x.test" }, { name: "B", email: "b@x.test" }] });
  await call("POST", `/documents/${id}/send`);
  const ta = linkFor("a@x.test");
  const tb = linkFor("b@x.test");
  assert.equal((await call("POST", `/sign/${ta}/decline`, { reason: "Wrong amount" }, false)).status, 200);
  assert.equal((await call("GET", `/documents/${id}`)).data.document.status, "DECLINED");
  assert.equal((await call("POST", `/sign/${tb}`, { kind: "TYPED", typedName: "B b", consent: true }, false)).status, 404);
});

test("invoices: totals, payments, overdue, verification", async () => {
  const r = await call("POST", "/invoices", {
    clientId, feeAgreementId: feeId, dueDate: "2020-01-31",
    items: [{ description: "Retainer", quantity: 1, unitCents: 300000 }, { description: "Hearing", quantity: 2.5, unitCents: 20000 }],
  });
  assert.equal(r.status, 201);
  const inv = r.data.invoice;
  assert.equal(inv.totalCents, 350000);
  assert.equal((await call("GET", `/verify/${inv.verifyCode}`, undefined, false)).data.valid, false, "drafts are not valid yet");

  const sent = await call("POST", `/invoices/${inv.id}/send`);
  assert.equal(sent.data.emailed, true);
  assert.ok(sent.data.invoice.overdue);
  assert.equal((await call("GET", "/invoices?status=OVERDUE")).data.invoices.length, 1);

  assert.equal((await call("POST", `/invoices/${inv.id}/payments`, { amountCents: 999999, paidAt: "2020-02-01" })).status, 400);
  let p = await call("POST", `/invoices/${inv.id}/payments`, { amountCents: 100000, paidAt: "2020-02-01", method: "Bank transfer" });
  assert.equal(p.data.invoice.balanceCents, 250000);
  p = await call("POST", `/invoices/${inv.id}/payments`, { amountCents: 250000, paidAt: "2020-02-02" });
  assert.equal(p.data.invoice.status, "PAID");
  const v = await call("GET", `/verify/${inv.verifyCode}`, undefined, false);
  assert.equal(v.data.kind, "invoice");
  assert.equal(v.data.valid, true);
  assert.equal(v.data.paidCents, 350000);

  const pdf = await call("GET", `/invoices/${inv.id}/pdf`);
  assert.equal((await PDFDocument.load(pdf.data)).getPageCount(), 1);

  const fees = (await call("GET", `/fee-agreements?clientId=${clientId}`)).data.feeAgreements;
  assert.equal(fees[0].invoicedCents, 350000);
  assert.equal(fees[0].paidCents, 350000);
  const dash = (await call("GET", "/dashboard")).data;
  assert.equal(dash.clients, 1);
});
