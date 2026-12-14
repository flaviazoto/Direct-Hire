import nodemailer from "nodemailer";
import { config } from "./config";

export interface Mail {
  to: string;
  subject: string;
  text: string;
  html?: string;
  attachments?: { filename: string; content: Buffer }[];
}

/** Emails sent while SMTP is not configured (dev/test); newest last. */
export const outbox: Mail[] = [];

const transport = config.smtp.host
  ? nodemailer.createTransport({
      host: config.smtp.host,
      port: config.smtp.port,
      secure: config.smtp.port === 465,
      auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.pass } : undefined,
    })
  : null;

export async function sendMail(mail: Mail): Promise<void> {
  if (!transport) {
    outbox.push(mail);
    if (outbox.length > 200) outbox.shift();
    if (process.env.NODE_ENV !== "test") {
      console.log(`\n[email — SMTP not configured, not sent]\nTo: ${mail.to}\nSubject: ${mail.subject}\n\n${mail.text}\n`);
    }
    return;
  }
  try {
    await transport.sendMail({ from: config.smtp.from, ...mail });
  } catch (err) {
    // A failed email must not undo a signature; staff can resend from the document page.
    console.error(`Email to ${mail.to} failed:`, err);
  }
}

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** Simple branded email with one call-to-action button. */
export function emailHtml(heading: string, paragraphs: string[], button?: { label: string; url: string }): string {
  const ps = paragraphs.map((p) => `<p style="margin:0 0 14px;line-height:1.5">${escapeHtml(p)}</p>`).join("");
  const btn = button
    ? `<p style="margin:24px 0"><a href="${escapeHtml(button.url)}" style="background:#1e3a5f;color:#fff;padding:12px 22px;border-radius:6px;text-decoration:none;font-weight:600">${escapeHtml(button.label)}</a></p>`
    : "";
  return `<div style="font-family:Arial,sans-serif;color:#1f2937;max-width:560px;margin:auto;padding:24px">
<p style="font-size:13px;color:#6b7280;margin:0 0 18px">${escapeHtml(config.officeName)}</p>
<h2 style="margin:0 0 16px;font-size:20px">${escapeHtml(heading)}</h2>${ps}${btn}
<p style="font-size:12px;color:#9ca3af;margin-top:28px">Sent by ${escapeHtml(config.officeName)}${config.officeEmail ? " · " + escapeHtml(config.officeEmail) : ""}</p></div>`;
}
