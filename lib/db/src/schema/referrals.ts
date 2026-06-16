import { pgTable, serial, text, timestamp, integer, numeric, boolean } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const referralStatusEnum = ["pending", "active", "closed", "lost"] as const;
export const leadSourceEnum = [
  "brand website",
  "corporate relocation/RMC",
  "affinity partner",
  "broker-to-broker referral",
  "internet/e-commerce",
] as const;
export const leadTypeEnum = ["buyer", "seller", "renter", "relocation"] as const;
export const referralStageEnum = [
  "initial contact",
  "needs assessment",
  "showing/meeting scheduled",
  "under contract",
  "closed won",
  "closed dead",
] as const;

export const referralsTable = pgTable("referrals", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  description: text("description"),
  status: text("status").notNull().default("pending"),
  // New structured fields
  leadSource: text("lead_source"),
  leadType: text("lead_type"),
  stage: text("stage").notNull().default("initial contact"),
  feePercent: numeric("fee_percent", { precision: 5, scale: 2 }),
  originMarket: text("origin_market"),
  destinationMarket: text("destination_market"),
  timeline: text("timeline"),
  // Key dates
  receivedAt: timestamp("received_at"),
  assignedAt: timestamp("assigned_at"),
  firstContactAt: timestamp("first_contact_at"),
  acceptedAt: timestamp("accepted_at"),
  projectedCloseDate: timestamp("projected_close_date"),
  deadDate: timestamp("dead_date"),
  deadReason: text("dead_reason"),
  // Existing relationships
  referralSourceId: integer("referrer_id").notNull(),
  prospectId: integer("prospect_id"),
  agentId: integer("agent_id"),
  dealValue: numeric("deal_value", { precision: 12, scale: 2 }),
  closedAt: timestamp("closed_at"),
  notes: text("notes"),
  // Client info
  clientType: text("client_type"),
  clientFirstName: text("client_first_name"),
  clientLastName: text("client_last_name"),
  partnerName: text("partner_name"),
  clientPhone: text("client_phone"),
  clientEmail: text("client_email"),
  propertyAddress: text("property_address"),
  priceRangeMin: numeric("price_range_min", { precision: 12, scale: 2 }),
  priceRangeMax: numeric("price_range_max", { precision: 12, scale: 2 }),
  desiredArea: text("desired_area"),
  // Transaction info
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
  tenureMonths: integer("tenure_months").default(24),
  liveUpdateToken: text("live_update_token").unique(),
  stageChangedAt: timestamp("stage_changed_at"),
  deadReasonNote: text("dead_reason_note"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertReferralSchema = createInsertSchema(referralsTable).omit({ id: true, createdAt: true, updatedAt: true });
export type InsertReferral = z.infer<typeof insertReferralSchema>;
export type Referral = typeof referralsTable.$inferSelect;
