import { pgTable, serial, text, integer, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const assignmentActionEnum = ["assigned", "accepted", "declined", "reassigned"] as const;

export const referralAssignmentHistoryTable = pgTable("referral_assignment_history", {
  id: serial("id").primaryKey(),
  referralId: integer("referral_id").notNull(),
  agentId: integer("agent_id").notNull(),
  assignedByContactId: integer("assigned_by_contact_id"),
  action: text("action").notNull(),
  reason: text("reason"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertAssignmentHistorySchema = createInsertSchema(referralAssignmentHistoryTable).omit({ id: true, createdAt: true });
export type InsertAssignmentHistory = z.infer<typeof insertAssignmentHistorySchema>;
export type AssignmentHistoryRow = typeof referralAssignmentHistoryTable.$inferSelect;
