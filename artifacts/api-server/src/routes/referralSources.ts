import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import { db, referralSourcesTable } from "@workspace/db";
import { requireAdmin } from "../middleware/auth";
import {
  ListReferralSourcesQueryParams,
  CreateReferralSourceBody,
  UpdateReferralSourceBody,
  GetReferralSourceParams,
  UpdateReferralSourceParams,
  DeleteReferralSourceParams,
} from "@workspace/api-zod";

const router: IRouter = Router();

function serialize(s: typeof referralSourcesTable.$inferSelect) {
  return {
    ...s,
    defaultFeePercent: s.defaultFeePercent != null ? parseFloat(s.defaultFeePercent) : null,
  };
}

router.get("/referral-sources", async (req, res): Promise<void> => {
  const query = ListReferralSourcesQueryParams.safeParse(req.query);
  if (!query.success) {
    res.status(400).json({ error: query.error.message });
    return;
  }
  const showInactive = query.data.includeInactive === true;
  const rows = await db
    .select()
    .from(referralSourcesTable)
    .where(showInactive ? undefined : eq(referralSourcesTable.isActive, true))
    .orderBy(referralSourcesTable.name);
  res.json(rows.map(serialize));
});

router.post("/referral-sources", requireAdmin, async (req, res): Promise<void> => {
  const parsed = CreateReferralSourceBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const [row] = await db
    .insert(referralSourcesTable)
    .values({
      ...parsed.data,
      defaultFeePercent: parsed.data.defaultFeePercent != null ? String(parsed.data.defaultFeePercent) : undefined,
    })
    .returning();
  res.status(201).json(serialize(row));
});

router.get("/referral-sources/:id", async (req, res): Promise<void> => {
  const params = GetReferralSourceParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }
  const [row] = await db.select().from(referralSourcesTable).where(eq(referralSourcesTable.id, params.data.id));
  if (!row) {
    res.status(404).json({ error: "Referral source not found" });
    return;
  }
  res.json(serialize(row));
});

router.patch("/referral-sources/:id", requireAdmin, async (req, res): Promise<void> => {
  const params = UpdateReferralSourceParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }
  const parsed = UpdateReferralSourceBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const updateData: Record<string, unknown> = { ...parsed.data, updatedAt: new Date() };
  if ("defaultFeePercent" in parsed.data) {
    updateData.defaultFeePercent = parsed.data.defaultFeePercent != null ? String(parsed.data.defaultFeePercent) : null;
  }
  const [row] = await db
    .update(referralSourcesTable)
    .set(updateData)
    .where(eq(referralSourcesTable.id, params.data.id))
    .returning();
  if (!row) {
    res.status(404).json({ error: "Referral source not found" });
    return;
  }
  res.json(serialize(row));
});

router.delete("/referral-sources/:id", requireAdmin, async (req, res): Promise<void> => {
  const params = DeleteReferralSourceParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }
  const [row] = await db
    .update(referralSourcesTable)
    .set({ isActive: false, updatedAt: new Date() })
    .where(eq(referralSourcesTable.id, params.data.id))
    .returning();
  if (!row) {
    res.status(404).json({ error: "Referral source not found" });
    return;
  }
  res.sendStatus(204);
});

export default router;
