import { Router } from "express";
import bcrypt from "bcryptjs";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import prisma from "../lib/prisma";
import { config } from "../lib/config";
import { clearSession, issueSession, requireAuth, requireRole } from "../lib/auth";
import { h, HttpError } from "../lib/http";

const r = Router();
const loginLimiter = rateLimit({ windowMs: 15 * 60_000, limit: Number(process.env.LOGIN_RATE_LIMIT ?? 20), standardHeaders: true, legacyHeaders: false });

r.post("/auth/login", loginLimiter, h(async (req, res) => {
  const { email, password } = z.object({ email: z.string().email(), password: z.string().min(1) }).parse(req.body);
  const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
  const ok = user && user.active && (await bcrypt.compare(password, user.passwordHash));
  if (!ok) throw new HttpError(401, "Wrong email or password");
  await issueSession(res, user.id);
  res.json({ user: { id: user.id, name: user.name, email: user.email, role: user.role } });
}));

r.post("/auth/logout", (_req, res) => {
  clearSession(res);
  res.json({ ok: true });
});

r.get("/auth/me", requireAuth, (req, res) => res.json({ user: { ...req.user, office: config.officeName, currency: config.currency } }));

const userBody = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().toLowerCase().email(),
  role: z.enum(["ADMIN", "LAWYER", "STAFF"]),
  password: z.string().min(10, "must be at least 10 characters").max(200),
});

r.get("/users", requireAuth, h(async (_req, res) => {
  const users = await prisma.user.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, email: true, role: true, active: true, createdAt: true } });
  res.json({ users });
}));

r.post("/users", requireAuth, requireRole("ADMIN"), h(async (req, res) => {
  const b = userBody.parse(req.body);
  if (await prisma.user.findUnique({ where: { email: b.email } })) throw new HttpError(409, "A user with this email already exists");
  const user = await prisma.user.create({
    data: { name: b.name, email: b.email, role: b.role, passwordHash: await bcrypt.hash(b.password, 12) },
    select: { id: true, name: true, email: true, role: true, active: true },
  });
  res.status(201).json({ user });
}));

r.patch("/users/:id", requireAuth, requireRole("ADMIN"), h(async (req, res) => {
  const b = userBody.partial().extend({ active: z.boolean().optional() }).parse(req.body);
  if (req.params.id === req.user!.id && (b.active === false || (b.role && b.role !== "ADMIN"))) {
    throw new HttpError(400, "You cannot deactivate yourself or remove your own admin role");
  }
  const user = await prisma.user.update({
    where: { id: req.params.id },
    data: {
      name: b.name, email: b.email, role: b.role, active: b.active,
      ...(b.password ? { passwordHash: await bcrypt.hash(b.password, 12) } : {}),
    },
    select: { id: true, name: true, email: true, role: true, active: true },
  });
  res.json({ user });
}));

r.post("/auth/password", requireAuth, h(async (req, res) => {
  const b = z.object({ current: z.string(), next: z.string().min(10, "must be at least 10 characters").max(200) }).parse(req.body);
  const user = await prisma.user.findUniqueOrThrow({ where: { id: req.user!.id } });
  if (!(await bcrypt.compare(b.current, user.passwordHash))) throw new HttpError(400, "Current password is wrong");
  await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await bcrypt.hash(b.next, 12) } });
  res.json({ ok: true });
}));

export default r;
