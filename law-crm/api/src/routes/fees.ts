import { Router } from "express";
import { z } from "zod";
import prisma from "../lib/prisma";
import { badRequest, h, HttpError, notFound } from "../lib/http";

const r = Router();
const money = z.number().int().min(0).max(1_000_000_000).nullable().optional();
const body = z.object({
  clientId: z.string(),
  title: z.string().trim().min(1).max(200),
  type: z.enum(["FIXED", "HOURLY", "CONTINGENCY", "RETAINER"]),
  amountCents: money,
  hourlyCents: money,
  percentage: z.number().min(0).max(100).nullable().optional(),
  notes: z.string().trim().max(5000).nullable().optional(),
});

function check(b: z.infer<typeof body>) {
  if ((b.type === "FIXED" || b.type === "RETAINER") && b.amountCents == null) throw badRequest("Enter the fee amount");
  if (b.type === "HOURLY" && b.hourlyCents == null) throw badRequest("Enter the hourly rate");
  if (b.type === "CONTINGENCY" && b.percentage == null) throw badRequest("Enter the contingency percentage");
}

r.get("/fee-agreements", h(async (req, res) => {
  const feeAgreements = await prisma.feeAgreement.findMany({
    where: req.query.clientId ? { clientId: String(req.query.clientId) } : {},
    orderBy: { createdAt: "desc" },
    include: {
      client: { select: { id: true, name: true } },
      document: { select: { id: true, status: true } },
      invoices: { select: { totalCents: true, status: true, payments: { select: { amountCents: true } } } },
    },
  });
  res.json({
    feeAgreements: feeAgreements.map(({ invoices, ...f }) => ({
      ...f,
      invoicedCents: invoices.filter((i) => i.status !== "VOID").reduce((a, i) => a + i.totalCents, 0),
      paidCents: invoices.flatMap((i) => i.payments).reduce((a, p) => a + p.amountCents, 0),
    })),
  });
}));

r.post("/fee-agreements", h(async (req, res) => {
  const b = body.parse(req.body);
  check(b);
  if (!(await prisma.client.findUnique({ where: { id: b.clientId } }))) throw notFound("Client not found");
  const feeAgreement = await prisma.feeAgreement.create({ data: b });
  res.status(201).json({ feeAgreement });
}));

r.get("/fee-agreements/:id", h(async (req, res) => {
  const feeAgreement = await prisma.feeAgreement.findUnique({
    where: { id: req.params.id },
    include: { client: true, document: { select: { id: true, title: true, status: true } }, invoices: { include: { payments: true }, orderBy: { number: "desc" } } },
  });
  if (!feeAgreement) throw notFound("Fee agreement not found");
  res.json({ feeAgreement });
}));

r.put("/fee-agreements/:id", h(async (req, res) => {
  const b = body.omit({ clientId: true }).parse(req.body);
  check({ ...b, clientId: "" });
  const current = await prisma.feeAgreement.findUnique({ where: { id: req.params.id } });
  if (!current) throw notFound("Fee agreement not found");
  if (current.status === "AWAITING_SIGNATURE" || current.status === "ACTIVE") {
    throw new HttpError(409, "Terms cannot change once the agreement was sent for signature. End it and create a new one.");
  }
  const feeAgreement = await prisma.feeAgreement.update({ where: { id: req.params.id }, data: b });
  res.json({ feeAgreement });
}));

r.post("/fee-agreements/:id/status", h(async (req, res) => {
  const { status } = z.object({ status: z.enum(["ACTIVE", "ENDED"]) }).parse(req.body);
  const feeAgreement = await prisma.feeAgreement.update({ where: { id: req.params.id }, data: { status } });
  res.json({ feeAgreement });
}));

export default r;
