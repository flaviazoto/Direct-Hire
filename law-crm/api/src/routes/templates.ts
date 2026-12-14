import { Router } from "express";
import { z } from "zod";
import prisma from "../lib/prisma";
import { h, HttpError, notFound } from "../lib/http";
import { placeholdersIn } from "../lib/pdf";
import { BUILT_IN_FIELDS } from "../lib/fields";

const r = Router();
const body = z.object({
  name: z.string().trim().min(1).max(200),
  description: z.string().trim().max(500).optional().nullable(),
  body: z.string().min(1).max(200_000),
});

r.get("/templates", h(async (_req, res) => {
  const templates = await prisma.template.findMany({ orderBy: { name: "asc" } });
  res.json({ templates, builtInFields: BUILT_IN_FIELDS });
}));

r.post("/templates", h(async (req, res) => {
  const template = await prisma.template.create({ data: body.parse(req.body) });
  res.status(201).json({ template });
}));

r.get("/templates/:id", h(async (req, res) => {
  const template = await prisma.template.findUnique({ where: { id: req.params.id } });
  if (!template) throw notFound("Template not found");
  const fields = placeholdersIn(template.body);
  res.json({
    template,
    builtInFields: BUILT_IN_FIELDS,
    customFields: fields.filter((f) => !BUILT_IN_FIELDS.some((b) => b.key === f)),
  });
}));

r.put("/templates/:id", h(async (req, res) => {
  const template = await prisma.template.update({ where: { id: req.params.id }, data: body.parse(req.body) });
  res.json({ template });
}));

r.delete("/templates/:id", h(async (req, res) => {
  const used = await prisma.document.count({ where: { templateId: req.params.id } });
  if (used) throw new HttpError(409, `This template was used for ${used} document(s) and is kept for the record`);
  await prisma.template.delete({ where: { id: req.params.id } });
  res.json({ ok: true });
}));

export default r;
