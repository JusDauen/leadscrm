import { pgTable, serial, text, timestamp, integer } from "drizzle-orm/pg-core";

export const leadStageEnum = [
  "new",
  "contacted",
  "qualifying",
  "appointment_set",
  "ready",
  "converted",
  "lost",
] as const;

export const leadActivityTypeEnum = [
  "note",
  "call",
  "email",
  "appointment",
  "stage_change",
] as const;

export const leadsTable = pgTable("leads", {
  id: serial("id").primaryKey(),
  stage: text("stage").notNull().default("new"),
  firstName: text("first_name"),
  lastName: text("last_name"),
  email: text("email"),
  phone: text("phone"),
  fileType: text("file_type").default("unknown"),
  sourceType: text("source_type").default("manual"),
  sourceId: integer("source_id"),
  assignedStaff: text("assigned_staff"),
  nextFollowUpAt: timestamp("next_follow_up_at"),
  notes: text("notes"),
  convertedReferralId: integer("converted_referral_id"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const leadActivitiesTable = pgTable("lead_activities", {
  id: serial("id").primaryKey(),
  leadId: integer("lead_id").notNull(),
  type: text("type").notNull().default("note"),
  content: text("content").notNull(),
  createdBy: text("created_by"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export type Lead = typeof leadsTable.$inferSelect;
export type LeadActivity = typeof leadActivitiesTable.$inferSelect;
