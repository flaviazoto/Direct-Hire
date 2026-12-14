import { Router, type Request, type Response } from "express";
import multer from "multer";
import { PDFDocument } from "pdf-lib";
import { z } from "zod";
import prisma from "../lib/prisma";
import { badRequest, clientIp, h, HttpError, notFound } from "../lib/http";
import { fillTemplate, textToPdf } from "../lib/pdf";
import { builtInValues, isOptionalWhenLinked } from "../lib/fields";
import { readFile, saveFile, sha256 } from "../lib/storage";
import { newVerifyCode } from "../lib/codes";
import { finalize, logEvent, remind, sendForSignature, signingLink, voidDocument } from "../lib/signing";

const r = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 20 * 1024 * 1024, files: 1 } });

const actor = (req: Request) => ({
  ip: clientIp(req),
  userAgent: req.get("user-agent") ?? null,
  userName: req.user!.name,
});

async function createDocument(opts: {
  title: string;
  pdf: Buffer;
  clientId: string | null;
  templateId?: string | null;
  feeAgreementId?: string | null;
  userId: string;
  userName: string;
  source: string;
}) {
  let pageCount: number;
  try {
    const parsed = await PDFDocument.load(opts.pdf);
    pageCount = parsed.getPageCount();
  } catch {
    throw badRequest("This PDF could not be read. Password-protected or damaged PDFs cannot be signed.");
  }
  const file = await saveFile("original", opts.pdf);
  const doc = await prisma.document.create({
    data: {
      title: opts.title,
      verifyCode: newVerifyCode(),
      clientId: opts.clientId,
      templateId: opts.templateId ?? null,
      feeAgreementId: opts.feeAgreementId ?? null,
      createdById: opts.userId,
      originalFile: file,
      originalSha256: sha256(opts.pdf),
      pageCount,
    },
  });
  await logEvent(doc.id, "CREATED", { detail: `Created by ${opts.userName} ${opts.source}` });
  return doc;
}

r.get("/documents", h(async (req, res) => {
  const q = String(req.query.q ?? "").trim();
  const status = typeof req.query.status === "string" && req.query.status ? req.query.status : undefined;
  const documents = await prisma.document.findMany({
    where: {
      ...(status ? { status: status as never } : {}),
      ...(req.query.clientId ? { clientId: String(req.query.clientId) } : {}),
      ...(q ? { OR: [{ title: { contains: q, mode: "insensitive" } }, { client: { name: { contains: q, mode: "insensitive" } } }] } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: 300,
    select: {
      id: true, title: true, status: true, createdAt: true, sentAt: true, completedAt: true, expiresAt: true, verifyCode: true,
      client: { select: { id: true, name: true } },
      signers: { select: { name: true, status: true }, orderBy: { position: "asc" } },
    },
  });
  res.json({ documents });
}));

/** Fills a template with client / fee data and custom values, producing a draft PDF. */
r.post("/documents/from-template", h(async (req, res) => {
  const b = z.object({
    templateId: z.string(),
    clientId: z.string().nullable().optional(),
    feeAgreementId: z.string().nullable().optional(),
    title: z.string().trim().min(1).max(200),
    values: z.record(z.string().max(5000)).default({}),
    allowBlanks: z.boolean().default(false),
  }).parse(req.body);
  const template = await prisma.template.findUnique({ where: { id: b.templateId } });
  if (!template) throw notFound("Template not found");
  const fee = b.feeAgreementId ? await prisma.feeAgreement.findUnique({ where: { id: b.feeAgreementId } }) : null;
  if (b.feeAgreementId && !fee) throw notFound("Fee agreement not found");
  const clientId = b.clientId ?? fee?.clientId ?? null;
  const client = clientId ? await prisma.client.findUnique({ where: { id: clientId } }) : null;
  if (clientId && !client) throw notFound("Client not found");
  if (fee && fee.clientId !== clientId) throw badRequest("The fee agreement belongs to a different client");
  if (fee && (await prisma.document.findUnique({ where: { feeAgreementId: fee.id } }))) {
    throw new HttpError(409, "This fee agreement already has a document. Cancel it first to create a new one.");
  }

  const custom = Object.fromEntries(Object.entries(b.values).filter(([k]) => !k.includes(".") && k !== "today"));
  const { text, missing } = fillTemplate(template.body, { ...builtInValues(client, fee), ...custom }, (k) => !!fee && isOptionalWhenLinked(k));
  if (missing.length && !b.allowBlanks) {
    return res.status(422).json({ error: `Some fields are empty: ${missing.join(", ")}`, missing });
  }
  const pdf = await textToPdf(b.title, text);
  const doc = await createDocument({
    title: b.title, pdf, clientId, templateId: template.id, feeAgreementId: fee?.id ?? null,
    userId: req.user!.id, userName: req.user!.name, source: `from template "${template.name}"`,
  });
  res.status(201).json({ document: doc });
}));

/** Uploads an existing PDF to be signed or certified. */
r.post("/documents/upload", upload.single("file"), h(async (req, res) => {
  const file = req.file;
  if (!file) throw badRequest("Choose a PDF file");
  if (file.buffer.subarray(0, 5).toString("latin1") !== "%PDF-") throw badRequest("Only PDF files can be uploaded");
  const b = z.object({ title: z.string().trim().min(1).max(200), clientId: z.string().optional().transform((v) => v || null) }).parse(req.body);
  if (b.clientId && !(await prisma.client.findUnique({ where: { id: b.clientId } }))) throw notFound("Client not found");
  const doc = await createDocument({
    title: b.title, pdf: file.buffer, clientId: b.clientId, userId: req.user!.id, userName: req.user!.name, source: "by uploading a PDF",
  });
  res.status(201).json({ document: doc });
}));

r.get("/documents/:id", h(async (req, res) => {
  const document = await prisma.document.findUnique({
    where: { id: req.params.id },
    include: {
      client: { select: { id: true, name: true, email: true } },
      template: { select: { id: true, name: true } },
      feeAgreement: { select: { id: true, title: true, status: true } },
      createdBy: { select: { id: true, name: true } },
      signers: {
        orderBy: { position: "asc" },
        select: { id: true, name: true, email: true, role: true, position: true, status: true, signedAt: true, signedIp: true, declineReason: true, lastNotifiedAt: true },
      },
      events: { orderBy: { at: "asc" }, include: { signer: { select: { name: true, email: true } } } },
    },
  });
  if (!document) throw notFound("Document not found");
  res.json({ document });
}));

/** Sets who signs a draft, in what order, and the message they receive. */
r.put("/documents/:id/signers", h(async (req, res) => {
  const b = z.object({
    signingOrder: z.enum(["PARALLEL", "SEQUENTIAL"]),
    message: z.string().trim().max(2000).optional().nullable(),
    signers: z.array(z.object({
      name: z.string().trim().min(1).max(120),
      email: z.string().trim().toLowerCase().email(),
      role: z.string().trim().max(80).optional().nullable(),
    })).max(20),
  }).parse(req.body);
  const emails = b.signers.map((s) => s.email);
  if (new Set(emails).size !== emails.length) throw badRequest("Each signer needs a different email address");
  const doc = await prisma.document.findUnique({ where: { id: req.params.id } });
  if (!doc) throw notFound("Document not found");
  if (doc.status !== "DRAFT") throw new HttpError(409, "Signers can only be changed before the document is sent");
  await prisma.$transaction([
    prisma.signer.deleteMany({ where: { documentId: doc.id } }),
    prisma.signer.createMany({ data: b.signers.map((s, i) => ({ ...s, role: s.role || null, documentId: doc.id, position: i + 1 })) }),
    prisma.document.update({ where: { id: doc.id }, data: { signingOrder: b.signingOrder, message: b.message || null } }),
  ]);
  res.json({ ok: true });
}));

r.post("/documents/:id/send", h(async (req, res) => {
  await sendForSignature(req.params.id, actor(req));
  res.json({ ok: true });
}));

r.post("/documents/:id/void", h(async (req, res) => {
  const { reason } = z.object({ reason: z.string().trim().min(1, "Give a reason").max(500) }).parse(req.body);
  await voidDocument(req.params.id, reason, actor(req));
  res.json({ ok: true });
}));

r.delete("/documents/:id", h(async (req, res) => {
  const r2 = await prisma.document.deleteMany({ where: { id: req.params.id, status: "DRAFT" } });
  if (!r2.count) throw new HttpError(409, "Only drafts can be deleted; sent documents can be cancelled instead");
  res.json({ ok: true });
}));

r.post("/documents/:id/signers/:signerId/remind", h(async (req, res) => {
  await remind(req.params.id, req.params.signerId);
  res.json({ ok: true });
}));

/** Lets staff copy a signer's personal link, e.g. to send it over WhatsApp. */
r.get("/documents/:id/signers/:signerId/link", h(async (req, res) => {
  const signer = await prisma.signer.findFirst({ where: { id: req.params.signerId, documentId: req.params.id }, include: { document: true } });
  if (!signer) throw notFound("Signer not found");
  if (!signer.linkNonce || signer.document.status !== "SENT" || !["PENDING", "VIEWED"].includes(signer.status)) {
    throw new HttpError(409, "This signer has no open signing link");
  }
  await logEvent(signer.documentId, "LINK_COPIED", { ip: clientIp(req), signerId: signer.id, detail: `Link for ${signer.email} copied by ${req.user!.name}` });
  res.json({ link: signingLink(signer) });
}));

r.post("/documents/:id/finalize", h(async (req, res) => {
  const doc = await finalize(req.params.id);
  res.json({ ok: true, signedSha256: doc.signedSha256 });
}));

async function sendPdf(res: Response, name: string, title: string, suffix: string, inline: boolean) {
  const data = await readFile(name);
  const safeName = `${title.replace(/[^\w .-]+/g, "").trim() || "document"}${suffix}.pdf`;
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `${inline ? "inline" : "attachment"}; filename="${safeName}"`);
  res.setHeader("Cache-Control", "private, no-store");
  res.send(data);
}

r.get("/documents/:id/original", h(async (req, res) => {
  const doc = await prisma.document.findUnique({ where: { id: req.params.id } });
  if (!doc) throw notFound("Document not found");
  await sendPdf(res, doc.originalFile, doc.title, "", req.query.download !== "1");
}));

r.get("/documents/:id/signed", h(async (req, res) => {
  const doc = await prisma.document.findUnique({ where: { id: req.params.id } });
  if (!doc?.signedFile) throw notFound("The signed copy is not ready");
  await sendPdf(res, doc.signedFile, doc.title, " - signed", req.query.download !== "1");
}));

export default r;
