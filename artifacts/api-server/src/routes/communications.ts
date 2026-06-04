import { Router, type IRouter } from "express";
import { eq, and, inArray } from "drizzle-orm";
import { db, communicationsTable, contactsTable, referralsTable } from "@workspace/db";
import { requireAdmin } from "../middleware/auth";
import {
  CreateCommunicationBody,
  UpdateCommunicationBody,
  GetCommunicationParams,
  UpdateCommunicationParams,
  DeleteCommunicationParams,
  ListCommunicationsQueryParams,
  ListCommunicationsResponse,
  GetCommunicationResponse,
  UpdateCommunicationResponse,
} from "@workspace/api-zod";

const router: IRouter = Router();

router.get("/communications", requireAdmin, async (req, res): Promise<void> => {
  const query = ListCommunicationsQueryParams.safeParse(req.query);
  if (!query.success) {
    res.status(400).json({ error: query.error.message });
    return;
  }

  const whereConditions = [];
  if (query.data.contactId) whereConditions.push(eq(communicationsTable.contactId, query.data.contactId));
  if (query.data.referralId) whereConditions.push(eq(communicationsTable.referralId, query.data.referralId));
  if (query.data.type) whereConditions.push(eq(communicationsTable.type, query.data.type));

  const rawComms = await db
    .select()
    .from(communicationsTable)
    .where(whereConditions.length > 0 ? and(...whereConditions) : undefined)
    .orderBy(communicationsTable.createdAt);

  const commsWithNames = await Promise.all(
    rawComms.map(async (c) => {
      const [contact] = await db.select().from(contactsTable).where(eq(contactsTable.id, c.contactId));
      return {
        ...c,
        contactName: contact ? `${contact.firstName} ${contact.lastName}` : null,
      };
    }),
  );

  res.json(ListCommunicationsResponse.parse(commsWithNames));
});

router.post("/communications", requireAdmin, async (req, res): Promise<void> => {
  const parsed = CreateCommunicationBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const [comm] = await db.insert(communicationsTable).values(parsed.data).returning();
  const [contact] = await db.select().from(contactsTable).where(eq(contactsTable.id, comm.contactId));

  res.status(201).json(GetCommunicationResponse.parse({
    ...comm,
    contactName: contact ? `${contact.firstName} ${contact.lastName}` : null,
  }));
});

router.get("/communications/:id", requireAdmin, async (req, res): Promise<void> => {
  const params = GetCommunicationParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [comm] = await db.select().from(communicationsTable).where(eq(communicationsTable.id, params.data.id));

  if (!comm) {
    res.status(404).json({ error: "Communication not found" });
    return;
  }

  const [contact] = await db.select().from(contactsTable).where(eq(contactsTable.id, comm.contactId));

  res.json(GetCommunicationResponse.parse({
    ...comm,
    contactName: contact ? `${contact.firstName} ${contact.lastName}` : null,
  }));
});

router.patch("/communications/:id", requireAdmin, async (req, res): Promise<void> => {
  const params = UpdateCommunicationParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const parsed = UpdateCommunicationBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const { outcome, duration, ...rest } = parsed.data;
  const setData: Record<string, unknown> = { ...rest };
  if (duration !== undefined) setData.duration = duration;
  if (outcome !== null && outcome !== undefined) setData.outcome = outcome;

  const [comm] = await db
    .update(communicationsTable)
    .set(setData as Parameters<ReturnType<typeof db.update>["set"]>[0])
    .where(eq(communicationsTable.id, params.data.id))
    .returning();

  if (!comm) {
    res.status(404).json({ error: "Communication not found" });
    return;
  }

  const [contact] = await db.select().from(contactsTable).where(eq(contactsTable.id, comm.contactId));

  res.json(UpdateCommunicationResponse.parse({
    ...comm,
    contactName: contact ? `${contact.firstName} ${contact.lastName}` : null,
  }));
});

router.delete("/communications/:id", requireAdmin, async (req, res): Promise<void> => {
  const params = DeleteCommunicationParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [comm] = await db.delete(communicationsTable).where(eq(communicationsTable.id, params.data.id)).returning();

  if (!comm) {
    res.status(404).json({ error: "Communication not found" });
    return;
  }

  res.sendStatus(204);
});

export default router;
