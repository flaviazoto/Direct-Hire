import type { Document, Signer } from "@prisma/client";
import prisma from "./prisma";
import { config } from "./config";
import { emailHtml, sendMail } from "./mail";
import { newLinkNonce, parseSigningToken, signingToken, tokenMatches } from "./codes";
import { buildFinalPdf, verifyUrl } from "./pdf";
import { readFile, saveFile, sha256 } from "./storage";
import { HttpError } from "./http";

export interface Actor {
  ip?: string | null;
  userAgent?: string | null;
}

export async function logEvent(documentId: string, type: string, opts: Actor & { signerId?: string | null; detail?: string | null } = {}) {
  await prisma.auditEvent.create({
    data: {
      documentId,
      type,
      signerId: opts.signerId ?? null,
      detail: opts.detail ?? null,
      ip: opts.ip ?? null,
      userAgent: opts.userAgent?.slice(0, 400) ?? null,
    },
  });
}

export const signingLink = (signer: Pick<Signer, "id" | "linkNonce">) =>
  `${config.appUrl}/sign/${signingToken(signer.id, signer.linkNonce!, config.jwtSecret)}`;

async function emailSigner(doc: Document, signer: Signer, kind: "request" | "reminder") {
  const link = signingLink(signer);
  const subject = kind === "request" ? `Please sign: ${doc.title}` : `Reminder: please sign ${doc.title}`;
  const lines = [
    `Hello ${signer.name},`,
    `${config.officeName} has sent you "${doc.title}" to review and sign electronically.`,
    ...(doc.message ? [doc.message] : []),
    `The link is personal to you. It expires on ${doc.expiresAt?.toDateString() ?? "—"}.`,
  ];
  await sendMail({
    to: signer.email,
    subject,
    text: `${lines.join("\n\n")}\n\nReview and sign: ${link}\n`,
    html: emailHtml(kind === "request" ? "Document ready for your signature" : "Your signature is still needed", lines, {
      label: "Review and sign",
      url: link,
    }),
  });
  await prisma.signer.update({ where: { id: signer.id }, data: { lastNotifiedAt: new Date() } });
  await logEvent(doc.id, kind === "request" ? "SENT_TO_SIGNER" : "REMINDER_SENT", { signerId: signer.id, detail: signer.email });
}

/** Opens signing for a signer: gives them a fresh link and emails it. */
async function activate(doc: Document, signer: Signer) {
  const updated = await prisma.signer.update({
    where: { id: signer.id },
    data: { status: "PENDING", linkNonce: newLinkNonce() },
  });
  await emailSigner(doc, updated, "request");
}

/** Sends a draft for signature, or certifies it straight away when it has no signers. */
export async function sendForSignature(documentId: string, actor: Actor & { userName: string }) {
  const doc = await prisma.document.findUnique({ where: { id: documentId }, include: { signers: { orderBy: { position: "asc" } } } });
  if (!doc) throw new HttpError(404, "Document not found");
  if (doc.status !== "DRAFT") throw new HttpError(409, "This document has already been sent");

  const now = new Date();
  const claimed = await prisma.document.updateMany({
    where: { id: doc.id, status: "DRAFT" },
    data: {
      status: "SENT",
      sentAt: now,
      expiresAt: new Date(now.getTime() + config.signingExpiryDays * 86400_000),
    },
  });
  if (claimed.count === 0) throw new HttpError(409, "This document has already been sent");
  const sent = (await prisma.document.findUnique({ where: { id: doc.id } }))!;

  if (doc.signers.length === 0) {
    await logEvent(doc.id, "ISSUED", { ...actor, detail: `Issued by ${actor.userName} without signatures` });
    await prisma.document.update({ where: { id: doc.id }, data: { status: "COMPLETED", completedAt: now } });
    await finalize(doc.id);
    return;
  }

  await logEvent(doc.id, "SENT", { ...actor, detail: `Sent by ${actor.userName} to ${doc.signers.length} signer(s), ${doc.signingOrder.toLowerCase()} order` });
  if (doc.feeAgreementId) {
    await prisma.feeAgreement.update({ where: { id: doc.feeAgreementId }, data: { status: "AWAITING_SIGNATURE" } });
  }
  const first = doc.signingOrder === "SEQUENTIAL" ? doc.signers.slice(0, 1) : doc.signers;
  for (const s of first) await activate(sent, s);
}

/** Finds the signer and document behind a signing link, or explains why it cannot be used. */
export async function resolveToken(token: string) {
  const parsed = parseSigningToken(token);
  const invalid = new HttpError(404, "This signing link is not valid. Ask the office to send you a new one.");
  if (!parsed) throw invalid;
  const signer = await prisma.signer.findUnique({ where: { id: parsed.signerId }, include: { document: true } });
  if (!signer || !signer.linkNonce || !tokenMatches(token, signer.id, signer.linkNonce, config.jwtSecret)) throw invalid;
  const doc = signer.document;
  if (doc.status === "SENT" && doc.expiresAt && doc.expiresAt < new Date()) {
    await expire(doc.id);
    doc.status = "EXPIRED";
  }
  return { signer, doc };
}

export function assertCanSign(doc: Document, signer: Signer) {
  if (signer.status === "SIGNED") throw new HttpError(409, "You have already signed this document");
  if (signer.status === "DECLINED") throw new HttpError(409, "You declined to sign this document");
  const why: Partial<Record<Document["status"], string>> = {
    VOIDED: "The office has cancelled this signing request",
    EXPIRED: "This signing request has expired. Ask the office to send it again.",
    DECLINED: "Another signer declined, so this signing request is closed",
    COMPLETED: "This document is already fully signed",
  };
  if (doc.status !== "SENT") throw new HttpError(409, why[doc.status] ?? "This document is not open for signing");
  if (signer.status === "WAITING") throw new HttpError(409, "It is not your turn to sign yet");
}

export async function markViewed(signer: Signer, actor: Actor) {
  if (signer.status !== "PENDING") return;
  await prisma.signer.update({ where: { id: signer.id }, data: { status: "VIEWED" } });
  await logEvent(signer.documentId, "VIEWED", { ...actor, signerId: signer.id, detail: signer.email });
}

export interface SignatureInput {
  kind: "DRAWN" | "TYPED";
  png: Buffer | null;
  typedName: string;
}

export async function sign(token: string, input: SignatureInput, actor: Actor) {
  const { signer, doc } = await resolveToken(token);
  assertCanSign(doc, signer);

  const done = await prisma.signer.updateMany({
    where: { id: signer.id, status: { in: ["PENDING", "VIEWED"] } },
    data: {
      status: "SIGNED",
      signatureKind: input.kind,
      signaturePng: input.png,
      signedName: input.typedName,
      signedAt: new Date(),
      signedIp: actor.ip ?? null,
      signedAgent: actor.userAgent?.slice(0, 400) ?? null,
    },
  });
  if (done.count === 0) throw new HttpError(409, "You have already signed this document");
  await logEvent(doc.id, "SIGNED", { ...actor, signerId: signer.id, detail: `${signer.name} <${signer.email}> (${input.kind.toLowerCase()})` });

  const signers = await prisma.signer.findMany({ where: { documentId: doc.id }, orderBy: { position: "asc" } });
  const remaining = signers.filter((s) => s.status !== "SIGNED");
  if (remaining.length > 0) {
    if (doc.signingOrder === "SEQUENTIAL") {
      const next = remaining[0];
      if (next.status === "WAITING") await activate(doc, next);
    }
    return { completed: false };
  }

  // Only the request that flips the status builds the final PDF.
  const flipped = await prisma.document.updateMany({ where: { id: doc.id, status: "SENT" }, data: { status: "COMPLETED", completedAt: new Date() } });
  if (flipped.count === 1) {
    await logEvent(doc.id, "COMPLETED", { detail: "All signers have signed" });
    await finalize(doc.id);
  }
  return { completed: true };
}

export async function decline(token: string, reason: string, actor: Actor) {
  const { signer, doc } = await resolveToken(token);
  assertCanSign(doc, signer);
  await prisma.signer.update({ where: { id: signer.id }, data: { status: "DECLINED", declineReason: reason, linkNonce: null } });
  await prisma.document.updateMany({ where: { id: doc.id, status: "SENT" }, data: { status: "DECLINED" } });
  await prisma.signer.updateMany({ where: { documentId: doc.id, status: { not: "SIGNED" } }, data: { linkNonce: null } });
  await logEvent(doc.id, "DECLINED", { ...actor, signerId: signer.id, detail: `${signer.name}: ${reason}` });
  const creator = await prisma.user.findUnique({ where: { id: doc.createdById } });
  if (creator) {
    const lines = [`${signer.name} (${signer.email}) declined to sign "${doc.title}".`, `Reason: ${reason}`];
    await sendMail({ to: creator.email, subject: `Declined: ${doc.title}`, text: lines.join("\n\n"), html: emailHtml("A signer declined", lines) });
  }
}

export async function voidDocument(documentId: string, reason: string, actor: Actor & { userName: string }) {
  const doc = await prisma.document.findUnique({ where: { id: documentId }, include: { signers: true } });
  if (!doc) throw new HttpError(404, "Document not found");
  if (!["DRAFT", "SENT"].includes(doc.status)) throw new HttpError(409, "Only drafts and documents awaiting signature can be cancelled");
  await prisma.document.update({ where: { id: doc.id }, data: { status: "VOIDED" } });
  await prisma.signer.updateMany({ where: { documentId: doc.id }, data: { linkNonce: null } });
  await logEvent(doc.id, "VOIDED", { ...actor, detail: `Cancelled by ${actor.userName}: ${reason}` });
  if (doc.feeAgreementId) await prisma.feeAgreement.update({ where: { id: doc.feeAgreementId }, data: { status: "DRAFT" } });
  if (doc.status === "SENT") {
    for (const s of doc.signers.filter((s) => s.status === "PENDING" || s.status === "VIEWED")) {
      const lines = [`Hello ${s.name},`, `${config.officeName} has cancelled the signing request for "${doc.title}". You do not need to do anything.`];
      await sendMail({ to: s.email, subject: `Cancelled: ${doc.title}`, text: lines.join("\n\n"), html: emailHtml("Signing request cancelled", lines) });
    }
  }
}

/** Re-sends the email (same link) to one signer who still has to sign. */
export async function remind(documentId: string, signerId: string) {
  const signer = await prisma.signer.findFirst({ where: { id: signerId, documentId }, include: { document: true } });
  if (!signer) throw new HttpError(404, "Signer not found");
  assertCanSign(signer.document, signer);
  await emailSigner(signer.document, signer, "reminder");
}

async function expire(documentId: string) {
  const r = await prisma.document.updateMany({ where: { id: documentId, status: "SENT" }, data: { status: "EXPIRED" } });
  if (r.count) {
    await prisma.signer.updateMany({ where: { documentId }, data: { linkNonce: null } });
    await logEvent(documentId, "EXPIRED", { detail: "The signing period ended before everyone signed" });
  }
}

/** Builds and stores the signed (or certified) PDF, then emails it to everyone involved. */
export async function finalize(documentId: string) {
  const doc = await prisma.document.findUnique({
    where: { id: documentId },
    include: {
      signers: { orderBy: { position: "asc" } },
      events: { orderBy: { at: "asc" }, include: { signer: true } },
      createdBy: true,
    },
  });
  if (!doc || doc.status !== "COMPLETED") throw new HttpError(409, "Document is not complete");
  if (doc.signedFile) return doc;

  const original = await readFile(doc.originalFile);
  if (sha256(original) !== doc.originalSha256) throw new Error(`Original file of ${doc.id} does not match its recorded fingerprint`);

  const pdf = await buildFinalPdf({
    original,
    documentId: doc.id,
    title: doc.title,
    verifyCode: doc.verifyCode,
    originalSha256: doc.originalSha256,
    originalPages: doc.pageCount,
    issuedBy: `${doc.createdBy.name} <${doc.createdBy.email}>`,
    issuedAt: doc.sentAt ?? doc.createdAt,
    completedAt: doc.completedAt ?? new Date(),
    signers: doc.signers.map((s) => ({ ...s, signaturePng: s.signaturePng ? Buffer.from(s.signaturePng) : null })),
    events: doc.events.map((e) => ({
      at: e.at,
      type: e.type,
      who: e.signer ? `${e.signer.name} <${e.signer.email}>` : e.detail ?? "",
      ip: e.ip,
    })),
  });
  const file = await saveFile("signed", pdf);
  const updated = await prisma.document.update({
    where: { id: doc.id },
    data: { signedFile: file, signedSha256: sha256(pdf) },
  });
  if (doc.feeAgreementId && doc.signers.length > 0) {
    await prisma.feeAgreement.update({ where: { id: doc.feeAgreementId }, data: { status: "ACTIVE" } });
  }

  const filename = `${doc.title.replace(/[^\w .-]+/g, "").trim() || "document"} - signed.pdf`;
  const recipients = new Set([...doc.signers.map((s) => s.email.toLowerCase()), doc.createdBy.email.toLowerCase()]);
  if (doc.signers.length > 0) {
    for (const to of recipients) {
      const lines = [
        `"${doc.title}" has been signed by everyone. Your copy is attached.`,
        `You can check that a copy is authentic at any time by scanning its QR code or visiting ${verifyUrl(doc.verifyCode)}.`,
      ];
      await sendMail({
        to,
        subject: `Completed: ${doc.title}`,
        text: lines.join("\n\n"),
        html: emailHtml("Document fully signed", lines, { label: "Verify document", url: verifyUrl(doc.verifyCode) }),
        attachments: [{ filename, content: pdf }],
      });
    }
  }
  return updated;
}

/** Hourly housekeeping: expire old requests and remind signers who have not signed yet. */
export async function runHousekeeping() {
  const now = new Date();
  const overdue = await prisma.document.findMany({ where: { status: "SENT", expiresAt: { lt: now } }, select: { id: true } });
  for (const d of overdue) await expire(d.id);

  if (config.reminderEveryDays <= 0) return;
  const cutoff = new Date(now.getTime() - config.reminderEveryDays * 86400_000);
  const due = await prisma.signer.findMany({
    where: {
      status: { in: ["PENDING", "VIEWED"] },
      linkNonce: { not: null },
      lastNotifiedAt: { lt: cutoff },
      document: { status: "SENT" },
    },
    include: { document: true },
    take: 200,
  });
  for (const s of due) await emailSigner(s.document, s, "reminder");
}
