import { pgTable, serial, text, timestamp, numeric, boolean } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const referralSourceTypeEnum = [
  "brand/office",
  "RMC/relocation",
  "affinity partner",
  "broker-to-broker",
  "internet/e-commerce",
] as const;

export const referralSourcesTable = pgTable("referral_sources", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  type: text("type").notNull().default("brand/office"),
  defaultFeePercent: numeric("default_fee_percent", { precision: 5, scale: 2 }),
  notes: text("notes"),
  website: text("website"),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertReferralSourceSchema = createInsertSchema(referralSourcesTable).omit({ id: true, createdAt: true, updatedAt: true });
export type InsertReferralSource = z.infer<typeof insertReferralSourceSchema>;
export type ReferralSource = typeof referralSourcesTable.$inferSelect;
