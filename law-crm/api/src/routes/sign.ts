// Public: what a signer sees through their personal emailed link.
import { Router } from "express";
import rateLimit from "express-rate-limit";
import { PDFDocument } from "pdf-lib";
import { z } from "zod";
import prisma from "../lib/prisma";
import { config } from "../lib/config";
import { badRequest, clientIp, h } from "../lib/http";
import { readFile } from "../lib/storage";
import { assertCanSign, decline, markViewed, resolveToken, sign } from "../lib/signing";

const r = Router();
r.use("/sign", rateLimit({ windowMs: 60_000, limit: Number(process.env.PUBLIC_RATE_LIMIT ?? 60), standardHeaders: true, legacyHeaders: false }));

const actorOf = (req: Parameters<typeof clientIp>[0]) => ({ ip: clientIp(req), userAgent: req.get("user-agent") ?? null });

r.get("/sign/:token", h(async (req, res) => {
  const { signer, doc } = await resolveToken(req.params.token);
  let canSign = true;
  let reason: string | null = null;
  try {
    assertCanSign(doc, signer);
  } catch (e) {
    canSign = false;
    reason = (e as Error).message;
  }
  if (canSign) await markViewed(signer, actorOf(req));
  const signers = await prisma.signer.findMany({ where: { documentId: doc.id }, orderBy: { position: "asc" }, select: { name: true, role: true, status: true } });
  res.json({
    office: { name: config.officeName, email: config.officeEmail },
    document: { title: doc.title, status: doc.status, message: doc.message, pageCount: doc.pageCount, expiresAt: doc.expiresAt, hasSignedCopy: !!doc.signedFile, verifyCode: doc.signedFile ? doc.verifyCode : null },
    signer: { name: signer.name, email: signer.email, role: signer.role, status: signer.status, signedAt: signer.signedAt },
    signers,
    canSign,
    reason,
  });
}));

r.get("/sign/:token/pdf", h(async (req, res) => {
  const { doc } = await resolveToken(req.params.token);
  const signedCopy = req.query.signed === "1" && doc.signedFile;
  const data = await readFile(signedCopy ? doc.signedFile! : doc.originalFile);
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `${req.query.download === "1" ? "attachment" : "inline"}; filename="document.pdf"`);
  res.setHeader("Cache-Control", "private, no-store");
  res.send(data);
}));

const PNG_DATA_URL = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/;

r.post("/sign/:token", h(async (req, res) => {
  const b = z.object({
    kind: z.enum(["DRAWN", "TYPED"]),
    typedName: z.string().trim().min(2, "Type your full name").max(120),
    signature: z.string().max(700_000).optional(),
    consent: z.literal(true, { errorMap: () => ({ message: "You must agree to sign electronically" }) }),
  }).parse(req.body);

  let png: Buffer | null = null;
  if (b.kind === "DRAWN") {
    const m = PNG_DATA_URL.exec(b.signature ?? "");
    if (!m) throw badRequest("Draw your signature first");
    png = Buffer.from(m[1], "base64");
    try {
      await (await PDFDocument.create()).embedPng(png);
    } catch {
      throw badRequest("The signature image could not be read; please draw it again");
    }
  }
  const result = await sign(req.params.token, { kind: b.kind, png, typedName: b.typedName }, actorOf(req));
  res.json(result);
}));

r.post("/sign/:token/decline", h(async (req, res) => {
  const { reason } = z.object({ reason: z.string().trim().min(3, "Tell the office why").max(1000) }).parse(req.body);
  await decline(req.params.token, reason, actorOf(req));
  res.json({ ok: true });
}));

export default r;
