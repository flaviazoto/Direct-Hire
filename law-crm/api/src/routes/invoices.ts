import { Router } from "express";
import { z } from "zod";
import type { Invoice, Payment } from "@prisma/client";
import prisma from "../lib/prisma";
import { config } from "../lib/config";
import { badRequest, h, HttpError, notFound } from "../lib/http";
import { formatMoney, newVerifyCode } from "../lib/codes";
import { buildInvoicePdf, verifyUrl } from "../lib/pdf";
import { emailHtml, sendMail } from "../lib/mail";

const r = Router();

const itemsSchema = z.array(z.object({
  description: z.string().trim().min(1).max(500),
  quantity: z.number().positive().max(100_000),
  unitCents: z.number().int().min(0).max(1_000_000_000),
})).min(1, "Add at least one line");

const body = z.object({
  clientId: z.string(),
  feeAgreementId: z.string().nullable().optional(),
  issueDate: z.coerce.date().optional(),
  dueDate: z.coerce.date(),
  notes: z.string().trim().max(5000).nullable().optional(),
  items: itemsSchema,
});

const totalOf = (items: z.infer<typeof itemsSchema>) => items.reduce((a, i) => a + Math.round(i.quantity * i.unitCents), 0);

/** Adds paid / balance / overdue, which are always computed and never stored. */
export function withBalance<T extends Invoice & { payments: Pick<Payment, "amountCents">[] }>(inv: T) {
  const paidCents = inv.payments.reduce((a, p) => a + p.amountCents, 0);
  const balanceCents = inv.status === "VOID" ? 0 : Math.max(0, inv.totalCents - paidCents);
  const overdue = inv.status === "SENT" && balanceCents > 0 && inv.dueDate < new Date();
  return { ...inv, paidCents, balanceCents, overdue };
}

async function validateRefs(clientId: string, feeAgreementId?: string | null) {
  if (!(await prisma.client.findUnique({ where: { id: clientId } }))) throw notFound("Client not found");
  if (feeAgreementId) {
    const fee = await prisma.feeAgreement.findUnique({ where: { id: feeAgreementId } });
    if (!fee || fee.clientId !== clientId) throw badRequest("The fee agreement does not belong to this client");
  }
}

r.get("/invoices", h(async (req, res) => {
  const invoices = await prisma.invoice.findMany({
    where: {
      ...(req.query.clientId ? { clientId: String(req.query.clientId) } : {}),
      ...(req.query.status && req.query.status !== "OVERDUE" ? { status: String(req.query.status) as never } : {}),
    },
    orderBy: { number: "desc" },
    take: 500,
    include: { client: { select: { id: true, name: true } }, payments: { select: { amountCents: true } } },
  });
  let list = invoices.map(withBalance);
  if (req.query.status === "OVERDUE") list = list.filter((i) => i.overdue);
  res.json({ invoices: list, currency: config.currency });
}));

r.post("/invoices", h(async (req, res) => {
  const b = body.parse(req.body);
  await validateRefs(b.clientId, b.feeAgreementId);
  const invoice = await prisma.invoice.create({
    data: {
      clientId: b.clientId,
      feeAgreementId: b.feeAgreementId || null,
      verifyCode: newVerifyCode(),
      issueDate: b.issueDate ?? new Date(),
      dueDate: b.dueDate,
      notes: b.notes || null,
      totalCents: totalOf(b.items),
      items: { create: b.items.map((it, i) => ({ ...it, position: i })) },
    },
  });
  res.status(201).json({ invoice });
}));

async function load(id: string) {
  const inv = await prisma.invoice.findUnique({
    where: { id },
    include: {
      client: true,
      feeAgreement: { select: { id: true, title: true } },
      items: { orderBy: { position: "asc" } },
      payments: { orderBy: { paidAt: "asc" } },
    },
  });
  if (!inv) throw notFound("Invoice not found");
  return withBalance(inv);
}

r.get("/invoices/:id", h(async (req, res) => {
  res.json({ invoice: await load(req.params.id), currency: config.currency });
}));

r.put("/invoices/:id", h(async (req, res) => {
  const b = body.parse(req.body);
  const current = await prisma.invoice.findUnique({ where: { id: req.params.id } });
  if (!current) throw notFound("Invoice not found");
  if (current.status !== "DRAFT") throw new HttpError(409, "Only draft invoices can be edited");
  await validateRefs(b.clientId, b.feeAgreementId);
  await prisma.$transaction([
    prisma.invoiceItem.deleteMany({ where: { invoiceId: current.id } }),
    prisma.invoice.update({
      where: { id: current.id },
      data: {
        clientId: b.clientId,
        feeAgreementId: b.feeAgreementId || null,
        issueDate: b.issueDate ?? current.issueDate,
        dueDate: b.dueDate,
        notes: b.notes || null,
        totalCents: totalOf(b.items),
        items: { create: b.items.map((it, i) => ({ ...it, position: i })) },
      },
    }),
  ]);
  res.json({ invoice: await load(current.id) });
}));

async function pdfFor(id: string) {
  const inv = await load(id);
  return {
    inv,
    pdf: await buildInvoicePdf({
      number: inv.number,
      verifyCode: inv.verifyCode,
      issueDate: inv.issueDate,
      dueDate: inv.dueDate,
      status: inv.status === "SENT" && inv.overdue ? "OVERDUE" : inv.status,
      client: inv.client,
      items: inv.items,
      totalCents: inv.totalCents,
      paidCents: inv.paidCents,
      notes: inv.notes,
      feeAgreementTitle: inv.feeAgreement?.title ?? null,
    }),
  };
}

r.get("/invoices/:id/pdf", h(async (req, res) => {
  const { inv, pdf } = await pdfFor(req.params.id);
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `${req.query.download === "1" ? "attachment" : "inline"}; filename="invoice-${inv.number}.pdf"`);
  res.setHeader("Cache-Control", "private, no-store");
  res.send(pdf);
}));

/** Issues the invoice and emails it to the client (if they have an email). */
r.post("/invoices/:id/send", h(async (req, res) => {
  const current = await prisma.invoice.findUnique({ where: { id: req.params.id } });
  if (!current) throw notFound("Invoice not found");
  if (current.status === "VOID") throw new HttpError(409, "This invoice is void");
  if (current.status === "DRAFT") await prisma.invoice.update({ where: { id: current.id }, data: { status: "SENT" } });
  const { inv, pdf } = await pdfFor(current.id);
  let emailed = false;
  if (inv.client.email) {
    const lines = [
      `Dear ${inv.client.name},`,
      `Please find attached invoice #${inv.number} for ${formatMoney(inv.balanceCents, config.currency)}, due on ${inv.dueDate.toDateString()}.`,
      `You can confirm this invoice was issued by ${config.officeName} at ${verifyUrl(inv.verifyCode)}.`,
    ];
    await sendMail({
      to: inv.client.email,
      subject: `Invoice #${inv.number} from ${config.officeName}`,
      text: lines.join("\n\n"),
      html: emailHtml(`Invoice #${inv.number}`, lines),
      attachments: [{ filename: `invoice-${inv.number}.pdf`, content: pdf }],
    });
    emailed = true;
  }
  res.json({ invoice: inv, emailed });
}));

r.post("/invoices/:id/void", h(async (req, res) => {
  const inv = await load(req.params.id);
  if (inv.paidCents > 0) throw new HttpError(409, "Remove the recorded payments before voiding this invoice");
  await prisma.invoice.update({ where: { id: inv.id }, data: { status: "VOID" } });
  res.json({ ok: true });
}));

r.delete("/invoices/:id", h(async (req, res) => {
  const d = await prisma.invoice.deleteMany({ where: { id: req.params.id, status: "DRAFT" } });
  if (!d.count) throw new HttpError(409, "Only draft invoices can be deleted; void issued ones instead");
  res.json({ ok: true });
}));

async function syncPaidStatus(invoiceId: string) {
  const inv = await load(invoiceId);
  if (inv.status === "VOID" || inv.status === "DRAFT") return;
  const status = inv.paidCents >= inv.totalCents ? "PAID" : "SENT";
  if (status !== inv.status) await prisma.invoice.update({ where: { id: inv.id }, data: { status } });
}

r.post("/invoices/:id/payments", h(async (req, res) => {
  const b = z.object({
    amountCents: z.number().int().positive(),
    paidAt: z.coerce.date(),
    method: z.string().trim().max(60).nullable().optional(),
    note: z.string().trim().max(500).nullable().optional(),
  }).parse(req.body);
  const inv = await load(req.params.id);
  if (inv.status === "VOID") throw new HttpError(409, "This invoice is void");
  if (inv.status === "DRAFT") await prisma.invoice.update({ where: { id: inv.id }, data: { status: "SENT" } });
  if (b.amountCents > inv.balanceCents) throw badRequest(`The payment is more than the balance due (${formatMoney(inv.balanceCents, config.currency)})`);
  await prisma.payment.create({ data: { ...b, method: b.method || null, note: b.note || null, invoiceId: inv.id } });
  await syncPaidStatus(inv.id);
  res.status(201).json({ invoice: await load(inv.id) });
}));

r.delete("/invoices/:id/payments/:paymentId", h(async (req, res) => {
  const d = await prisma.payment.deleteMany({ where: { id: req.params.paymentId, invoiceId: req.params.id } });
  if (!d.count) throw notFound("Payment not found");
  await syncPaidStatus(req.params.id);
  res.json({ invoice: await load(req.params.id) });
}));

export default r;
