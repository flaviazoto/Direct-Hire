import { Router } from "express";
import { z } from "zod";
import prisma from "../lib/prisma";
import { h, notFound } from "../lib/http";

const r = Router();
const opt = (max: number) => z.string().trim().max(max).optional().nullable().transform((v) => (v ? v : null));
const clientBody = z.object({
  type: z.enum(["PERSON", "COMPANY"]).default("PERSON"),
  name: z.string().trim().min(1).max(200),
  email: z.string().trim().toLowerCase().email().optional().nullable().or(z.literal("")).transform((v) => (v ? v : null)),
  phone: opt(60),
  taxId: opt(60),
  address: opt(400),
  notes: opt(5000),
});

r.get("/clients", h(async (req, res) => {
  const q = String(req.query.q ?? "").trim();
  const archived = req.query.archived === "true";
  const clients = await prisma.client.findMany({
    where: {
      archived,
      ...(q ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { email: { contains: q, mode: "insensitive" } }, { taxId: { contains: q } }] } : {}),
    },
    orderBy: { name: "asc" },
    take: 500,
    include: { _count: { select: { documents: true, invoices: true } } },
  });
  res.json({ clients });
}));

r.post("/clients", h(async (req, res) => {
  const client = await prisma.client.create({ data: clientBody.parse(req.body) });
  res.status(201).json({ client });
}));

r.get("/clients/:id", h(async (req, res) => {
  const client = await prisma.client.findUnique({
    where: { id: req.params.id },
    include: {
      documents: { orderBy: { createdAt: "desc" }, select: { id: true, title: true, status: true, createdAt: true, completedAt: true } },
      feeAgreements: { orderBy: { createdAt: "desc" } },
      invoices: { orderBy: { number: "desc" }, include: { payments: { select: { amountCents: true } } } },
    },
  });
  if (!client) throw notFound("Client not found");
  res.json({ client });
}));

r.put("/clients/:id", h(async (req, res) => {
  const body = clientBody.extend({ archived: z.boolean().optional() }).parse(req.body);
  const client = await prisma.client.update({ where: { id: req.params.id }, data: body });
  res.json({ client });
}));

export default r;
