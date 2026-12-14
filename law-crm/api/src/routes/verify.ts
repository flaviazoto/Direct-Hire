// Public: anyone holding a printed or digital copy can check it was issued by the office.
import { Router } from "express";
import multer from "multer";
import rateLimit from "express-rate-limit";
import prisma from "../lib/prisma";
import { config } from "../lib/config";
import { badRequest, h, notFound } from "../lib/http";
import { normalizeVerifyCode } from "../lib/codes";
import { sha256 } from "../lib/storage";

const r = Router();
r.use("/verify", rateLimit({ windowMs: 60_000, limit: Number(process.env.PUBLIC_RATE_LIMIT ?? 60), standardHeaders: true, legacyHeaders: false }));
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 30 * 1024 * 1024, files: 1 } });

const maskEmail = (e: string) => {
  const [user, domain] = e.split("@");
  return `${user.slice(0, 2)}${"•".repeat(Math.max(1, user.length - 2))}@${domain}`;
};

async function lookup(code: string) {
  const doc = await prisma.document.findUnique({
    where: { verifyCode: code },
    include: { signers: { orderBy: { position: "asc" } } },
  });
  if (doc) {
    return {
      kind: "document" as const,
      office: config.officeName,
      code: doc.verifyCode,
      title: doc.title,
      status: doc.status,
      valid: doc.status === "COMPLETED" && !!doc.signedSha256,
      issuedAt: doc.sentAt,
      completedAt: doc.completedAt,
      pageCount: doc.pageCount,
      signedSha256: doc.signedSha256,
      originalSha256: doc.originalSha256,
      signers: doc.signers.map((s) => ({ name: s.name, role: s.role, email: maskEmail(s.email), status: s.status, signedAt: s.signedAt })),
    };
  }
  const inv = await prisma.invoice.findUnique({ where: { verifyCode: code }, include: { client: true, payments: true } });
  if (inv) {
    const paid = inv.payments.reduce((a, p) => a + p.amountCents, 0);
    return {
      kind: "invoice" as const,
      office: config.officeName,
      code: inv.verifyCode,
      title: `Invoice #${inv.number}`,
      status: inv.status,
      valid: inv.status !== "VOID" && inv.status !== "DRAFT",
      number: inv.number,
      clientName: inv.client.name,
      issueDate: inv.issueDate,
      dueDate: inv.dueDate,
      currency: config.currency,
      totalCents: inv.totalCents,
      paidCents: paid,
    };
  }
  return null;
}

r.get("/verify/:code", h(async (req, res) => {
  const found = await lookup(normalizeVerifyCode(req.params.code));
  if (!found) throw notFound("No document was issued with this verification code");
  res.json(found);
}));

/** Compares an uploaded file with what the office issued: byte-for-byte via SHA-256. */
r.post("/verify/check", upload.single("file"), h(async (req, res) => {
  if (!req.file) throw badRequest("Choose the PDF file to check");
  const hash = sha256(req.file.buffer);
  const code = typeof req.body.code === "string" && req.body.code ? normalizeVerifyCode(req.body.code) : null;
  const doc = await prisma.document.findFirst({
    where: code ? { verifyCode: code } : { signedSha256: hash },
    select: { verifyCode: true, signedSha256: true, originalSha256: true, status: true },
  });
  let match: "signed" | "original" | "none" = "none";
  if (doc?.signedSha256 === hash) match = "signed";
  else if (doc?.originalSha256 === hash) match = "original";
  res.json({ sha256: hash, match, code: match === "none" ? null : doc!.verifyCode });
}));

export default r;
