import { Router, type IRouter } from "express";
import { eq, and } from "drizzle-orm";
import { db, officesTable } from "@workspace/db";
import {
  ListOfficesQueryParams,
  CreateOfficeBody,
  UpdateOfficeBody,
  GetOfficeParams,
  UpdateOfficeParams,
  DeleteOfficeParams,
  ListOfficesResponse,
  GetOfficeResponse,
  UpdateOfficeResponse,
} from "@workspace/api-zod";

const router: IRouter = Router();

router.get("/offices", async (req, res): Promise<void> => {
  const query = ListOfficesQueryParams.safeParse(req.query);
  if (!query.success) {
    res.status(400).json({ error: query.error.message });
    return;
  }

  const conditions = [];
  if (query.data.brand) conditions.push(eq(officesTable.brand, query.data.brand));
  if (query.data.state) conditions.push(eq(officesTable.state, query.data.state));

  const offices = await db
    .select()
    .from(officesTable)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(officesTable.state, officesTable.name);

  res.json(ListOfficesResponse.parse(offices));
});

router.post("/offices", async (req, res): Promise<void> => {
  if (req.appSession?.role === "agent") {
    res.status(403).json({ error: "Admin access required" });
    return;
  }

  const parsed = CreateOfficeBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const [office] = await db.insert(officesTable).values(parsed.data).returning();
  res.status(201).json(GetOfficeResponse.parse(office));
});

router.get("/offices/:id", async (req, res): Promise<void> => {
  const params = GetOfficeParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [office] = await db.select().from(officesTable).where(eq(officesTable.id, params.data.id));
  if (!office) {
    res.status(404).json({ error: "Office not found" });
    return;
  }

  res.json(GetOfficeResponse.parse(office));
});

router.patch("/offices/:id", async (req, res): Promise<void> => {
  if (req.appSession?.role === "agent") {
    res.status(403).json({ error: "Admin access required" });
    return;
  }

  const params = UpdateOfficeParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const parsed = UpdateOfficeBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const [office] = await db
    .update(officesTable)
    .set({ ...parsed.data, updatedAt: new Date() })
    .where(eq(officesTable.id, params.data.id))
    .returning();

  if (!office) {
    res.status(404).json({ error: "Office not found" });
    return;
  }

  res.json(UpdateOfficeResponse.parse(office));
});

router.delete("/offices/:id", async (req, res): Promise<void> => {
  if (req.appSession?.role === "agent") {
    res.status(403).json({ error: "Admin access required" });
    return;
  }

  const params = DeleteOfficeParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [office] = await db.delete(officesTable).where(eq(officesTable.id, params.data.id)).returning();
  if (!office) {
    res.status(404).json({ error: "Office not found" });
    return;
  }

  res.sendStatus(204);
});

export default router;
