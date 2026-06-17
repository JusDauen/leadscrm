import { pgTable, serial, text, timestamp, integer } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const updateRequestStatusEnum = ["pending", "submitted", "expired"] as const;

export const referralUpdateRequestsTable = pgTable("referral_update_requests", {
  id: serial("id").primaryKey(),
  referralId: integer("referral_id").notNull(),
  agentId: integer("agent_id").notNull(),
  token: text("token").notNull().unique(),
  status: text("status").notNull().default("pending"),
  message: text("message"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const referralUpdatesTable = pgTable("referral_updates", {
  id: serial("id").primaryKey(),
  requestId: integer("request_id"),
  referralId: integer("referral_id").notNull(),
  agentId: integer("agent_id").notNull(),
  currentStatus: text("current_status").notNull(),
  progressNotes: text("progress_notes").notNull(),
  nextSteps: text("next_steps"),
  expectedCloseDate: text("expected_close_date"),
  blockers: text("blockers"),
  newStage: text("new_stage"),
  stageAnswers: text("stage_answers"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertUpdateRequestSchema = createInsertSchema(referralUpdateRequestsTable).omit({
  id: true, createdAt: true, updatedAt: true,
});
export const insertReferralUpdateSchema = createInsertSchema(referralUpdatesTable).omit({
  id: true, createdAt: true,
});

export type UpdateRequest = typeof referralUpdateRequestsTable.$inferSelect;
export type ReferralUpdate = typeof referralUpdatesTable.$inferSelect;
export type InsertUpdateRequest = z.infer<typeof insertUpdateRequestSchema>;
export type InsertReferralUpdate = z.infer<typeof insertReferralUpdateSchema>;
