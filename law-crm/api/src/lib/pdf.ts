import { PDFDocument, PDFFont, PDFPage, StandardFonts, rgb } from "pdf-lib";
import QRCode from "qrcode";
import { config } from "./config";
import { formatMoney } from "./codes";

const LETTER: [number, number] = [612, 792];
const MARGIN = 64;
const INK = rgb(0.12, 0.14, 0.18);
const MUTED = rgb(0.42, 0.45, 0.5);
const NAVY = rgb(0.12, 0.23, 0.37);
const LINE = rgb(0.82, 0.84, 0.87);

export const verifyUrl = (code: string) => `${config.appUrl}/verify/${code}`;

/** Standard PDF fonts only cover Latin-1-ish text; swap anything else for "?" instead of crashing. */
function safe(font: PDFFont, text: string): string {
  let out = "";
  for (const ch of text.normalize("NFC")) {
    if (ch === "\t") { out += "    "; continue; }
    try {
      font.encodeText(ch);
      out += ch;
    } catch {
      out += "?";
    }
  }
  return out;
}

function wrap(font: PDFFont, size: number, text: string, width: number): string[] {
  const lines: string[] = [];
  for (const para of text.split("\n")) {
    const words = para.split(/(\s+)/);
    let line = "";
    for (const w of words) {
      const candidate = line + w;
      if (font.widthOfTextAtSize(candidate, size) <= width || line === "") {
        // A single word wider than the line is hard-broken.
        if (font.widthOfTextAtSize(candidate, size) > width && line === "") {
          let chunk = "";
          for (const ch of w) {
            if (font.widthOfTextAtSize(chunk + ch, size) > width) { lines.push(chunk); chunk = ""; }
            chunk += ch;
          }
          line = chunk;
        } else line = candidate;
      } else {
        lines.push(line.trimEnd());
        line = w.trimStart();
      }
    }
    lines.push(line.trimEnd());
  }
  return lines;
}

/** Writes flowing text across as many pages as needed. */
class Writer {
  page!: PDFPage;
  y = 0;
  constructor(public pdf: PDFDocument, public fonts: { regular: PDFFont; bold: PDFFont; italic: PDFFont }) {
    this.newPage();
  }
  newPage() {
    this.page = this.pdf.addPage(LETTER);
    this.y = LETTER[1] - MARGIN;
  }
  ensure(h: number) {
    if (this.y - h < MARGIN + 30) this.newPage();
  }
  text(text: string, opts: { size?: number; font?: PDFFont; color?: ReturnType<typeof rgb>; gap?: number; indent?: number } = {}) {
    const size = opts.size ?? 11;
    const font = opts.font ?? this.fonts.regular;
    const lh = size * 1.45;
    const x = MARGIN + (opts.indent ?? 0);
    for (const line of wrap(font, size, safe(font, text), LETTER[0] - MARGIN - x)) {
      this.ensure(lh);
      this.page.drawText(line, { x, y: this.y - size, size, font, color: opts.color ?? INK });
      this.y -= lh;
    }
    this.y -= opts.gap ?? 0;
  }
  rule(gap = 10) {
    this.ensure(gap * 2);
    this.y -= gap;
    this.page.drawLine({ start: { x: MARGIN, y: this.y }, end: { x: LETTER[0] - MARGIN, y: this.y }, thickness: 0.7, color: LINE });
    this.y -= gap;
  }
}

async function fonts(pdf: PDFDocument) {
  return {
    regular: await pdf.embedFont(StandardFonts.Helvetica),
    bold: await pdf.embedFont(StandardFonts.HelveticaBold),
    italic: await pdf.embedFont(StandardFonts.TimesRomanItalic),
  };
}

// ── Templates ────────────────────────────────────────────────────────────

const PLACEHOLDER = /\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}/g;

export function placeholdersIn(body: string): string[] {
  return [...new Set([...body.matchAll(PLACEHOLDER)].map((m) => m[1]))];
}

export function fillTemplate(
  body: string,
  values: Record<string, string>,
  mayBeBlank: (key: string) => boolean = () => false,
): { text: string; missing: string[] } {
  const missing = new Set<string>();
  const text = body.replace(PLACEHOLDER, (_m, key: string) => {
    const v = values[key];
    if (v === "" && mayBeBlank(key)) return "";
    if (v === undefined || v === "") {
      missing.add(key);
      return "________";
    }
    return v;
  });
  return { text, missing: [...missing] };
}

/**
 * Turns template text into a PDF. Formatting: a line starting with "# " is a heading,
 * "## " a subheading, blank lines separate paragraphs.
 */
export async function textToPdf(title: string, body: string): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(title);
  pdf.setProducer(config.officeName);
  const f = await fonts(pdf);
  const w = new Writer(pdf, f);
  w.text(config.officeName.toUpperCase(), { size: 9, font: f.bold, color: MUTED, gap: 18 });
  for (const raw of body.replace(/\r\n/g, "\n").split("\n")) {
    if (raw.startsWith("# ")) w.text(raw.slice(2), { size: 16, font: f.bold, color: NAVY, gap: 8 });
    else if (raw.startsWith("## ")) w.text(raw.slice(3), { size: 12.5, font: f.bold, gap: 4 });
    else if (raw.trim() === "") w.y -= 8;
    else w.text(raw);
  }
  return Buffer.from(await pdf.save());
}

export async function countPages(data: Buffer): Promise<number> {
  const pdf = await PDFDocument.load(data, { ignoreEncryption: false });
  return pdf.getPageCount();
}

// ── Verification stamp (QR code + code on every page) ─────────────────────

async function qrPng(url: string): Promise<Buffer> {
  return QRCode.toBuffer(url, { type: "png", margin: 1, width: 240, errorCorrectionLevel: "M" });
}

async function stampEveryPage(pdf: PDFDocument, code: string, label: string) {
  const qr = await pdf.embedPng(await qrPng(verifyUrl(code)));
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const pages = pdf.getPages();
  pages.forEach((page, i) => {
    const { x: bx, y: by, width } = page.getCropBox();
    const size = 46;
    const x = bx + width - size - 14;
    const y = by + 10;
    page.drawRectangle({ x: x - 3, y: y - 3, width: size + 6, height: size + 6, color: rgb(1, 1, 1) });
    page.drawImage(qr, { x, y, width: size, height: size });
    const lines = [
      safe(bold, `${label} · ${config.officeName}`),
      `Verify authenticity: ${verifyUrl(code)}`,
      `Verification code ${code} · Page ${i + 1} of ${pages.length}`,
    ];
    lines.forEach((t, li) => {
      const f = li === 0 ? bold : font;
      const s = 6.5;
      const tw = f.widthOfTextAtSize(t, s);
      const tx = x - 8 - tw;
      const ty = y + size - 10 - li * 9;
      page.drawRectangle({ x: tx - 2, y: ty - 2, width: tw + 4, height: s + 3, color: rgb(1, 1, 1), opacity: 0.85 });
      page.drawText(t, { x: tx, y: ty, size: s, font: f, color: MUTED });
    });
  });
}

// ── Signed / issued document ─────────────────────────────────────────────

export interface FinalSigner {
  name: string;
  email: string;
  role: string | null;
  signatureKind: "DRAWN" | "TYPED" | null;
  signaturePng: Buffer | null;
  signedName: string | null;
  signedAt: Date | null;
  signedIp: string | null;
  signedAgent: string | null;
}

export interface FinalEvent {
  at: Date;
  type: string;
  who: string;
  ip: string | null;
}

export interface FinalInput {
  original: Buffer;
  documentId: string;
  title: string;
  verifyCode: string;
  originalSha256: string;
  originalPages: number;
  issuedBy: string;
  issuedAt: Date;
  completedAt: Date;
  signers: FinalSigner[];
  events: FinalEvent[];
}

const fmtDate = (d: Date) =>
  d.toLocaleString("en-US", { timeZone: "UTC", dateStyle: "medium", timeStyle: "medium" }) + " UTC";

/**
 * Builds the final PDF: the original pages, a signature page (if anyone signed),
 * a certificate of completion with the audit trail, and a verification QR on every page.
 */
export async function buildFinalPdf(input: FinalInput): Promise<Buffer> {
  const pdf = await PDFDocument.load(input.original);
  pdf.setTitle(input.title);
  pdf.setProducer(`${config.officeName} — electronic signature`);
  pdf.setModificationDate(input.completedAt);
  const f = await fonts(pdf);
  const w = new Writer(pdf, f);
  const signed = input.signers.length > 0;

  if (signed) {
    w.text("SIGNATURES", { size: 9, font: f.bold, color: MUTED, gap: 6 });
    w.text(input.title, { size: 16, font: f.bold, color: NAVY, gap: 16 });
    for (const s of input.signers) {
      w.ensure(130);
      const top = w.y;
      w.page.drawRectangle({ x: MARGIN, y: top - 112, width: LETTER[0] - 2 * MARGIN, height: 112, borderColor: LINE, borderWidth: 0.8 });
      if (s.signatureKind === "DRAWN" && s.signaturePng) {
        const img = await pdf.embedPng(s.signaturePng);
        const scale = Math.min(220 / img.width, 58 / img.height);
        w.page.drawImage(img, { x: MARGIN + 14, y: top - 72, width: img.width * scale, height: img.height * scale });
      } else {
        w.page.drawText(safe(f.italic, s.signedName ?? s.name), { x: MARGIN + 14, y: top - 56, size: 26, font: f.italic, color: NAVY });
      }
      w.page.drawLine({ start: { x: MARGIN + 14, y: top - 78 }, end: { x: MARGIN + 250, y: top - 78 }, thickness: 0.6, color: MUTED });
      w.page.drawText(safe(f.bold, s.name), { x: MARGIN + 14, y: top - 92, size: 10, font: f.bold, color: INK });
      w.page.drawText(safe(f.regular, [s.role, s.email].filter(Boolean).join(" · ")), { x: MARGIN + 14, y: top - 104, size: 8.5, font: f.regular, color: MUTED });
      const meta = [
        `Signed: ${s.signedAt ? fmtDate(s.signedAt) : "—"}`,
        `Method: ${s.signatureKind === "DRAWN" ? "drawn signature" : "typed signature"} via emailed link`,
        `IP address: ${s.signedIp ?? "—"}`,
      ];
      meta.forEach((m, i) =>
        w.page.drawText(safe(f.regular, m), { x: MARGIN + 280, y: top - 30 - i * 14, size: 8.5, font: f.regular, color: INK }),
      );
      w.y = top - 128;
    }
    w.newPage();
  }

  w.text(signed ? "CERTIFICATE OF COMPLETION" : "CERTIFICATE OF ISSUE", { size: 9, font: f.bold, color: MUTED, gap: 6 });
  w.text(input.title, { size: 16, font: f.bold, color: NAVY, gap: 12 });
  const rows: [string, string][] = [
    ["Issued by", config.officeName],
    ["Prepared by", input.issuedBy],
    ["Document ID", input.documentId],
    ["Verification code", input.verifyCode],
    ["Verify online", verifyUrl(input.verifyCode)],
    [signed ? "Sent for signature" : "Issued", fmtDate(input.issuedAt)],
    [signed ? "Completed" : "Certified", fmtDate(input.completedAt)],
    ["Original pages", String(input.originalPages)],
    ["Original SHA-256", input.originalSha256],
  ];
  for (const [k, v] of rows) {
    w.ensure(16);
    w.page.drawText(k, { x: MARGIN, y: w.y - 10, size: 9, font: f.bold, color: MUTED });
    const before = w.y;
    w.text(v, { size: 9, indent: 120 });
    if (w.y > before - 14) w.y = before - 14;
  }
  w.rule();
  if (signed) {
    w.text("Signers", { size: 11, font: f.bold, gap: 4 });
    for (const s of input.signers) {
      w.text(`${s.name} <${s.email}>${s.role ? " — " + s.role : ""}`, { size: 9.5, font: f.bold });
      w.text(`Signed ${s.signedAt ? fmtDate(s.signedAt) : "—"} from IP ${s.signedIp ?? "—"}`, { size: 8.5, indent: 12 });
      if (s.signedAgent) w.text(`Device: ${s.signedAgent.slice(0, 160)}`, { size: 8, indent: 12, color: MUTED, gap: 4 });
    }
    w.rule();
  }
  w.text("Audit trail", { size: 11, font: f.bold, gap: 4 });
  for (const e of input.events) {
    w.text(`${fmtDate(e.at)}  ·  ${e.type}  ·  ${e.who}${e.ip ? "  ·  IP " + e.ip : ""}`, { size: 8.5 });
  }
  w.rule();
  w.text(
    signed
      ? "Each signer was identified by a unique link sent to their email address, reviewed the document and agreed to sign it electronically. " +
          "The SHA-256 fingerprint above identifies the document exactly as it was sent for signature. Scan the QR code or visit the verification " +
          "address and upload this file to confirm it is the authentic copy issued by " + config.officeName + "."
      : "This document was issued by " + config.officeName + ". Scan the QR code or visit the verification address and upload this file to confirm it is the authentic, unaltered copy.",
    { size: 8.5, color: MUTED },
  );

  await stampEveryPage(pdf, input.verifyCode, signed ? "Electronically signed" : "Issued");
  return Buffer.from(await pdf.save());
}

// ── Invoice ──────────────────────────────────────────────────────────────

export interface InvoicePdfInput {
  number: number;
  verifyCode: string;
  issueDate: Date;
  dueDate: Date;
  status: string;
  client: { name: string; email: string | null; address: string | null; taxId: string | null };
  items: { description: string; quantity: number; unitCents: number }[];
  totalCents: number;
  paidCents: number;
  notes: string | null;
  feeAgreementTitle: string | null;
}

export async function buildInvoicePdf(inv: InvoicePdfInput): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Invoice #${inv.number}`);
  pdf.setProducer(config.officeName);
  pdf.setCreationDate(inv.issueDate);
  pdf.setModificationDate(inv.issueDate);
  const f = await fonts(pdf);
  const w = new Writer(pdf, f);
  const money = (c: number) => formatMoney(c, config.currency);
  const day = (d: Date) => d.toLocaleDateString("en-US", { timeZone: "UTC", dateStyle: "long" });

  w.text(config.officeName, { size: 15, font: f.bold, color: NAVY });
  if (config.officeEmail) w.text(config.officeEmail, { size: 9, color: MUTED });
  w.y -= 14;
  w.text(`INVOICE #${inv.number}`, { size: 20, font: f.bold, gap: 4 });
  w.text(`Issued ${day(inv.issueDate)}  ·  Due ${day(inv.dueDate)}  ·  ${inv.status}`, { size: 9.5, color: MUTED, gap: 12 });
  w.text("Bill to", { size: 9, font: f.bold, color: MUTED });
  w.text(inv.client.name, { size: 11, font: f.bold });
  for (const l of [inv.client.taxId && `Tax ID ${inv.client.taxId}`, inv.client.address, inv.client.email].filter(Boolean) as string[]) {
    w.text(l, { size: 9.5 });
  }
  if (inv.feeAgreementTitle) w.text(`Fee agreement: ${inv.feeAgreementTitle}`, { size: 9.5, color: MUTED });
  w.rule(12);

  const cols = { desc: MARGIN, qty: 360, unit: 420, amt: LETTER[0] - MARGIN };
  const right = (t: string, x: number, font = f.regular, size = 9.5) =>
    w.page.drawText(t, { x: x - font.widthOfTextAtSize(t, size), y: w.y - size, size, font, color: INK });
  w.ensure(16);
  w.page.drawText("Description", { x: cols.desc, y: w.y - 9, size: 9, font: f.bold, color: MUTED });
  right("Qty", cols.qty + 30, f.bold, 9);
  right("Unit", cols.unit + 60, f.bold, 9);
  right("Amount", cols.amt, f.bold, 9);
  w.y -= 18;
  for (const it of inv.items) {
    const lines = wrap(f.regular, 9.5, safe(f.regular, it.description), cols.qty - cols.desc - 20);
    w.ensure(lines.length * 14 + 4);
    right(String(it.quantity), cols.qty + 30);
    right(money(it.unitCents), cols.unit + 60);
    right(money(Math.round(it.quantity * it.unitCents)), cols.amt);
    for (const l of lines) {
      w.page.drawText(l, { x: cols.desc, y: w.y - 9.5, size: 9.5, font: f.regular, color: INK });
      w.y -= 14;
    }
    w.y -= 4;
  }
  w.rule(8);
  for (const [k, v, bold] of [
    ["Total", money(inv.totalCents), true],
    ["Paid", money(inv.paidCents), false],
    ["Balance due", money(Math.max(0, inv.totalCents - inv.paidCents)), true],
  ] as [string, string, boolean][]) {
    w.ensure(16);
    const font = bold ? f.bold : f.regular;
    w.page.drawText(k, { x: cols.unit - 40, y: w.y - 10.5, size: 10.5, font, color: INK });
    right(v, cols.amt, font, 10.5);
    w.y -= 17;
  }
  if (inv.notes) {
    w.y -= 12;
    w.text("Notes", { size: 9, font: f.bold, color: MUTED });
    w.text(inv.notes, { size: 9.5 });
  }
  await stampEveryPage(pdf, inv.verifyCode, "Issued");
  return Buffer.from(await pdf.save());
}
