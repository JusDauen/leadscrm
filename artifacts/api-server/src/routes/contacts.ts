import { Router, type IRouter } from "express";
import { eq, ilike, or, and } from "drizzle-orm";
import { db, contactsTable, officesTable } from "@workspace/db";
import { requireAdmin } from "../middleware/auth";
import {
  CreateContactBody,
  UpdateContactBody,
  GetContactParams,
  UpdateContactParams,
  DeleteContactParams,
  ListContactsQueryParams,
  ListContactsResponse,
  GetContactResponse,
  UpdateContactResponse,
  DeactivateContactParams,
  DeactivateContactResponse,
  ReactivateContactParams,
  ReactivateContactResponse,
} from "@workspace/api-zod";

const router: IRouter = Router();

async function serializeContact(c: typeof contactsTable.$inferSelect) {
  let officeName: string | null = null;
  if (c.officeId) {
    const [office] = await db.select().from(officesTable).where(eq(officesTable.id, c.officeId));
    if (office) officeName = office.name;
  }
  return {
    ...c,
    defaultFeePercent: c.defaultFeePercent != null ? parseFloat(c.defaultFeePercent) : null,
    officeName,
  };
}

router.get("/contacts", requireAdmin, async (req, res): Promise<void> => {
  const query = ListContactsQueryParams.safeParse(req.query);
  if (!query.success) {
    res.status(400).json({ error: query.error.message });
    return;
  }

  const conditions = [];

  if (query.data.search) {
    const s = `%${query.data.search}%`;
    conditions.push(
      or(
        ilike(contactsTable.firstName, s),
        ilike(contactsTable.lastName, s),
        ilike(contactsTable.email, s),
        ilike(contactsTable.company, s),
      )!,
    );
  }
  if (query.data.type) {
    conditions.push(eq(contactsTable.type, query.data.type));
  }
  if (query.data.isActive !== undefined) {
    conditions.push(eq(contactsTable.isActive, query.data.isActive));
  }

  const whereClause = conditions.length === 0
    ? undefined
    : conditions.length === 1
      ? conditions[0]
      : and(...conditions);

  const contacts = await db
    .select()
    .from(contactsTable)
    .where(whereClause)
    .orderBy(contactsTable.createdAt);

  const serialized = await Promise.all(contacts.map(serializeContact));
  res.json(ListContactsResponse.parse(serialized));
});

router.post("/contacts", async (req, res): Promise<void> => {
  if (req.appSession?.role === "agent") {
    res.status(403).json({ error: "Admin access required" });
    return;
  }

  const parsed = CreateContactBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const insertData = {
    ...parsed.data,
    defaultFeePercent: parsed.data.defaultFeePercent != null ? String(parsed.data.defaultFeePercent) : undefined,
  };

  const [contact] = await db.insert(contactsTable).values(insertData).returning();
  res.status(201).json(GetContactResponse.parse(await serializeContact(contact)));
});

router.get("/contacts/:id", requireAdmin, async (req, res): Promise<void> => {
  const params = GetContactParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [contact] = await db
    .select()
    .from(contactsTable)
    .where(eq(contactsTable.id, params.data.id));

  if (!contact) {
    res.status(404).json({ error: "Contact not found" });
    return;
  }

  res.json(GetContactResponse.parse(await serializeContact(contact)));
});

router.patch("/contacts/:id/deactivate", requireAdmin, async (req, res): Promise<void> => {
  const params = DeactivateContactParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  if (req.appSession?.contactId != null && req.appSession.contactId === params.data.id) {
    res.status(403).json({ error: "You cannot deactivate your own account" });
    return;
  }

  const [contact] = await db
    .update(contactsTable)
    .set({ isActive: false, updatedAt: new Date() })
    .where(eq(contactsTable.id, params.data.id))
    .returning();

  if (!contact) {
    res.status(404).json({ error: "Contact not found" });
    return;
  }

  res.json(DeactivateContactResponse.parse(await serializeContact(contact)));
});

router.patch("/contacts/:id/reactivate", requireAdmin, async (req, res): Promise<void> => {
  const params = ReactivateContactParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [contact] = await db
    .update(contactsTable)
    .set({ isActive: true, updatedAt: new Date() })
    .where(eq(contactsTable.id, params.data.id))
    .returning();

  if (!contact) {
    res.status(404).json({ error: "Contact not found" });
    return;
  }

  res.json(ReactivateContactResponse.parse(await serializeContact(contact)));
});

router.patch("/contacts/:id", async (req, res): Promise<void> => {
  if (req.appSession?.role === "agent") {
    res.status(403).json({ error: "Admin access required" });
    return;
  }

  const params = UpdateContactParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const parsed = UpdateContactBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const updateData: Record<string, unknown> = { ...parsed.data, updatedAt: new Date() };
  if (parsed.data.defaultFeePercent != null) {
    updateData.defaultFeePercent = String(parsed.data.defaultFeePercent);
  }

  const [contact] = await db
    .update(contactsTable)
    .set(updateData)
    .where(eq(contactsTable.id, params.data.id))
    .returning();

  if (!contact) {
    res.status(404).json({ error: "Contact not found" });
    return;
  }

  res.json(UpdateContactResponse.parse(await serializeContact(contact)));
});

router.delete("/contacts/:id", async (req, res): Promise<void> => {
  if (req.appSession?.role === "agent") {
    res.status(403).json({ error: "Admin access required" });
    return;
  }

  const params = DeleteContactParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [contact] = await db
    .delete(contactsTable)
    .where(eq(contactsTable.id, params.data.id))
    .returning();

  if (!contact) {
    res.status(404).json({ error: "Contact not found" });
    return;
  }

  res.sendStatus(204);
});

export default router;
