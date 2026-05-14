import { pgTable, serial, text, timestamp, integer, numeric, boolean } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const referralStatusEnum = ["pending", "active", "closed", "lost"] as const;

export const referralsTable = pgTable("referrals", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  description: text("description"),
  status: text("status").notNull().default("pending"),
  referralSourceId: integer("referrer_id").notNull(),
  prospectId: integer("prospect_id"),
  agentId: integer("agent_id"),
  dealValue: numeric("deal_value", { precision: 12, scale: 2 }),
  closedAt: timestamp("closed_at"),
  notes: text("notes"),
  transactionAddress: text("transaction_address"),
  fileNumber: text("file_number"),
  referralType: text("referral_type"),
  w9OnFile: boolean("w9_on_file").default(false),
  contractDate: timestamp("contract_date"),
  estClosingDate: timestamp("est_closing_date"),
  listPrice: numeric("list_price", { precision: 12, scale: 2 }),
  preferredMortgageCo: text("preferred_mortgage_co"),
  actualMortgageCo: text("actual_mortgage_co"),
  preferredTitleCo: text("preferred_title_co"),
  actualTitleCo: text("actual_title_co"),
  preferredEscrowCo: text("preferred_escrow_co"),
  actualEscrowCo: text("actual_escrow_co"),
  specialInstructions: text("special_instructions"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertReferralSchema = createInsertSchema(referralsTable).omit({ id: true, createdAt: true, updatedAt: true });
export type InsertReferral = z.infer<typeof insertReferralSchema>;
export type Referral = typeof referralsTable.$inferSelect;
