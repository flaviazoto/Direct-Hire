import "dotenv/config";
import path from "node:path";

function required(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing required environment variable ${name} (see .env.example)`);
  return v;
}

export const config = {
  port: Number(process.env.PORT ?? 4100),
  jwtSecret: required("JWT_SECRET"),
  appUrl: (process.env.APP_URL ?? "http://localhost:3100").replace(/\/$/, ""),
  officeName: process.env.OFFICE_NAME ?? "Law Office",
  officeEmail: process.env.OFFICE_EMAIL ?? "",
  currency: process.env.CURRENCY ?? "USD",
  storageDir: path.resolve(process.env.STORAGE_DIR ?? "./storage"),
  smtp: {
    host: process.env.SMTP_HOST ?? "",
    port: Number(process.env.SMTP_PORT ?? 587),
    user: process.env.SMTP_USER ?? "",
    pass: process.env.SMTP_PASS ?? "",
    from: process.env.SMTP_FROM ?? "Law Office <no-reply@example.com>",
  },
  signingExpiryDays: Number(process.env.SIGNING_EXPIRY_DAYS ?? 30),
  reminderEveryDays: Number(process.env.REMINDER_EVERY_DAYS ?? 3),
  disableScheduler: process.env.DISABLE_SCHEDULER === "true",
  production: process.env.NODE_ENV === "production",
};

if (config.production && config.jwtSecret.length < 32) {
  throw new Error("JWT_SECRET must be at least 32 characters in production");
}
