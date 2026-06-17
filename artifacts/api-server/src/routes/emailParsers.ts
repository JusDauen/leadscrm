import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import { db, emailParserConfigsTable } from "@workspace/db";
import type { ParserRule } from "@workspace/db";
import { applyParser } from "../lib/emailParser";

const router: IRouter = Router();

// List all parser configs
router.get("/email-parsers", async (_req, res): Promise<void> => {
  const rows = await db
    .select()
    .from(emailParserConfigsTable)
    .orderBy(emailParserConfigsTable.createdAt);
  res.json(rows);
});

// Get one
router.get("/email-parsers/:id", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }
  const [row] = await db.select().from(emailParserConfigsTable).where(eq(emailParserConfigsTable.id, id));
  if (!row) { res.status(404).json({ error: "Parser config not found" }); return; }
  res.json(row);
});

// Create
router.post("/email-parsers", async (req, res): Promise<void> => {
  const { name, description, matchSenderDomain, matchSubjectContains, isActive, rules } = req.body ?? {};
  if (!name || typeof name !== "string") {
    res.status(400).json({ error: "name required" });
    return;
  }
  const [row] = await db.insert(emailParserConfigsTable).values({
    name: name.trim(),
    description: description ?? null,
    matchSenderDomain: matchSenderDomain?.trim() || null,
    matchSubjectContains: matchSubjectContains?.trim() || null,
    isActive: isActive !== false,
    rules: (rules as ParserRule[]) ?? [],
  }).returning();
  req.log.info({ id: row!.id }, "Email parser config created");
  res.status(201).json(row);
});

// Update
router.put("/email-parsers/:id", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }
  const { name, description, matchSenderDomain, matchSubjectContains, isActive, rules } = req.body ?? {};
  const [row] = await db
    .update(emailParserConfigsTable)
    .set({
      ...(name !== undefined && { name: (name as string).trim() }),
      ...(description !== undefined && { description: description || null }),
      ...(matchSenderDomain !== undefined && { matchSenderDomain: (matchSenderDomain as string)?.trim() || null }),
      ...(matchSubjectContains !== undefined && { matchSubjectContains: (matchSubjectContains as string)?.trim() || null }),
      ...(isActive !== undefined && { isActive: isActive as boolean }),
      ...(rules !== undefined && { rules: rules as ParserRule[] }),
      updatedAt: new Date(),
    })
    .where(eq(emailParserConfigsTable.id, id))
    .returning();
  if (!row) { res.status(404).json({ error: "Parser config not found" }); return; }
  req.log.info({ id }, "Email parser config updated");
  res.json(row);
});

// Delete
router.delete("/email-parsers/:id", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }
  await db.delete(emailParserConfigsTable).where(eq(emailParserConfigsTable.id, id));
  req.log.info({ id }, "Email parser config deleted");
  res.status(204).send();
});

// Test a set of rules against sample text
router.post("/email-parsers/test", async (req, res): Promise<void> => {
  const { rules, emailText } = req.body ?? {};
  if (!Array.isArray(rules) || typeof emailText !== "string") {
    res.status(400).json({ error: "rules (array) and emailText (string) required" });
    return;
  }
  const extracted = applyParser(rules as ParserRule[], emailText);
  res.json({ extracted });
});

export default router;
