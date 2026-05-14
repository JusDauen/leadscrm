import { Router, type IRouter } from "express";
import { eq, and, lte, gte } from "drizzle-orm";
import { db, remindersTable, contactsTable, referralsTable } from "@workspace/db";

const router: IRouter = Router();

async function enrichReminder(r: typeof remindersTable.$inferSelect) {
  const [contact] = r.contactId
    ? await db.select().from(contactsTable).where(eq(contactsTable.id, r.contactId))
    : [null];
  const [referral] = r.referralId
    ? await db.select().from(referralsTable).where(eq(referralsTable.id, r.referralId))
    : [null];
  return {
    ...r,
    contactName: contact ? `${contact.firstName} ${contact.lastName}` : null,
    referralTitle: referral?.title ?? null,
  };
}

router.get("/reminders", async (req, res): Promise<void> => {
  const { status, type, contactId, referralId, overdue } = req.query as Record<string, string>;

  const conditions = [];
  if (status && status !== "all") conditions.push(eq(remindersTable.status, status));
  if (type && type !== "all") conditions.push(eq(remindersTable.type, type));
  if (contactId) conditions.push(eq(remindersTable.contactId, parseInt(contactId, 10)));
  if (referralId) conditions.push(eq(remindersTable.referralId, parseInt(referralId, 10)));
  if (overdue === "true") conditions.push(lte(remindersTable.dueDate, new Date()));

  const rows = await db
    .select()
    .from(remindersTable)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(remindersTable.dueDate);

  const enriched = await Promise.all(rows.map(enrichReminder));
  res.json(enriched);
});

router.post("/reminders", async (req, res): Promise<void> => {
  const { title, notes, dueDate, type, contactId, referralId } = req.body ?? {};
  if (!title || typeof title !== "string" || title.trim().length < 1) {
    res.status(400).json({ error: "title is required" }); return;
  }
  if (!dueDate) {
    res.status(400).json({ error: "dueDate is required" }); return;
  }

  const [row] = await db.insert(remindersTable).values({
    title: title.trim(),
    notes: notes ?? null,
    dueDate: new Date(dueDate),
    type: type ?? "follow_up",
    status: "pending",
    contactId: contactId ? parseInt(contactId, 10) : null,
    referralId: referralId ? parseInt(referralId, 10) : null,
  }).returning();

  res.status(201).json(await enrichReminder(row));
});

router.patch("/reminders/:id", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }

  const { title, notes, dueDate, type, status, contactId, referralId } = req.body ?? {};
  const updates: Record<string, unknown> = { updatedAt: new Date() };
  if (title !== undefined) updates.title = title;
  if (notes !== undefined) updates.notes = notes;
  if (dueDate !== undefined) updates.dueDate = new Date(dueDate);
  if (type !== undefined) updates.type = type;
  if (status !== undefined) updates.status = status;
  if (contactId !== undefined) updates.contactId = contactId ? parseInt(contactId, 10) : null;
  if (referralId !== undefined) updates.referralId = referralId ? parseInt(referralId, 10) : null;

  const [row] = await db.update(remindersTable).set(updates).where(eq(remindersTable.id, id)).returning();
  if (!row) { res.status(404).json({ error: "Reminder not found" }); return; }

  res.json(await enrichReminder(row));
});

router.patch("/reminders/:id/complete", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }

  const [row] = await db
    .update(remindersTable)
    .set({ status: "completed", updatedAt: new Date() })
    .where(eq(remindersTable.id, id))
    .returning();

  if (!row) { res.status(404).json({ error: "Reminder not found" }); return; }
  res.json(await enrichReminder(row));
});

router.delete("/reminders/:id", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }

  const [row] = await db.delete(remindersTable).where(eq(remindersTable.id, id)).returning();
  if (!row) { res.status(404).json({ error: "Reminder not found" }); return; }
  res.sendStatus(204);
});

export default router;
