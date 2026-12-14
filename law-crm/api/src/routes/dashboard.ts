import { Router } from "express";
import prisma from "../lib/prisma";
import { config } from "../lib/config";
import { h } from "../lib/http";
import { withBalance } from "./invoices";

const r = Router();

r.get("/dashboard", h(async (_req, res) => {
  const monthStart = new Date();
  monthStart.setUTCDate(1);
  monthStart.setUTCHours(0, 0, 0, 0);
  const [awaiting, completedThisMonth, drafts, clients, openInvoices, paidThisMonth, recent] = await Promise.all([
    prisma.document.count({ where: { status: "SENT" } }),
    prisma.document.count({ where: { status: "COMPLETED", completedAt: { gte: monthStart } } }),
    prisma.document.count({ where: { status: "DRAFT" } }),
    prisma.client.count({ where: { archived: false } }),
    prisma.invoice.findMany({ where: { status: "SENT" }, include: { payments: { select: { amountCents: true } }, client: { select: { name: true } } } }),
    prisma.payment.aggregate({ _sum: { amountCents: true }, where: { paidAt: { gte: monthStart } } }),
    prisma.document.findMany({
      where: { status: "SENT" },
      orderBy: { sentAt: "asc" },
      take: 8,
      select: { id: true, title: true, sentAt: true, expiresAt: true, client: { select: { name: true } }, signers: { select: { name: true, status: true } } },
    }),
  ]);
  const open = openInvoices.map(withBalance);
  res.json({
    currency: config.currency,
    office: config.officeName,
    documents: { awaiting, completedThisMonth, drafts },
    clients,
    invoices: {
      outstandingCents: open.reduce((a, i) => a + i.balanceCents, 0),
      overdueCents: open.filter((i) => i.overdue).reduce((a, i) => a + i.balanceCents, 0),
      overdue: open.filter((i) => i.overdue).map((i) => ({ id: i.id, number: i.number, client: i.client.name, balanceCents: i.balanceCents, dueDate: i.dueDate })),
      paidThisMonthCents: paidThisMonth._sum.amountCents ?? 0,
    },
    awaitingSignature: recent,
  });
}));

export default r;
