import { pgTable, serial, text, timestamp, integer } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const acceptanceRequestStatusEnum = ["pending", "accepted"] as const;

export const referralAcceptanceRequestsTable = pgTable("referral_acceptance_requests", {
  id: serial("id").primaryKey(),
  referralId: integer("referral_id").notNull(),
  agentId: integer("agent_id").notNull(),
  token: text("token").notNull().unique(),
  status: text("status").notNull().default("pending"),
  agentSignature: text("agent_signature"),
  acceptedAt: timestamp("accepted_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertAcceptanceRequestSchema = createInsertSchema(referralAcceptanceRequestsTable).omit({
  id: true,
  createdAt: true,
});

export type AcceptanceRequest = typeof referralAcceptanceRequestsTable.$inferSelect;
export type InsertAcceptanceRequest = z.infer<typeof insertAcceptanceRequestSchema>;
