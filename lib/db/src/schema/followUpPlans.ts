import { pgTable, serial, text, timestamp, integer, boolean } from "drizzle-orm/pg-core";

export const followUpPlanStatusEnum = ["active", "completed", "cancelled"] as const;
export const followUpStepStatusEnum = ["pending", "completed", "skipped"] as const;

export const followUpPlansTable = pgTable("follow_up_plans", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  description: text("description"),
  referralId: integer("referral_id"),
  contactId: integer("contact_id"),
  leadId: integer("lead_id"),
  status: text("status").notNull().default("active"),
  startDate: timestamp("start_date"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const followUpStepsTable = pgTable("follow_up_steps", {
  id: serial("id").primaryKey(),
  planId: integer("plan_id").notNull(),
  title: text("title").notNull(),
  notes: text("notes"),
  sortOrder: integer("sort_order").notNull().default(0),
  status: text("status").notNull().default("pending"),
  pipelineStage: text("pipeline_stage"),
  channel: text("channel"),
  phase: text("phase"),
  dayOffset: integer("day_offset").notNull().default(0),
  touchNumber: integer("touch_number"),
  dueDate: timestamp("due_date"),
  scheduledSendDate: timestamp("scheduled_send_date"),
  emailSentAt: timestamp("email_sent_at"),
  completedAt: timestamp("completed_at"),
  completedBy: integer("completed_by"),
  completedByName: text("completed_by_name"),
  completionNote: text("completion_note"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export type FollowUpPlan = typeof followUpPlansTable.$inferSelect;
export type FollowUpStep = typeof followUpStepsTable.$inferSelect;

export const planTemplatesTable = pgTable("plan_templates", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  description: text("description"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const planTemplateStepsTable = pgTable("plan_template_steps", {
  id: serial("id").primaryKey(),
  templateId: integer("template_id").notNull(),
  title: text("title").notNull(),
  notes: text("notes"),
  dayOffset: integer("day_offset").notNull().default(0),
  sortOrder: integer("sort_order").notNull().default(0),
  pipelineStage: text("pipeline_stage"),
  channel: text("channel"),
  phase: text("phase"),
  touchNumber: integer("touch_number"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export type PlanTemplate = typeof planTemplatesTable.$inferSelect;
export type PlanTemplateStep = typeof planTemplateStepsTable.$inferSelect;
