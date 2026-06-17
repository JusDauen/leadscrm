import { pgTable, serial, integer, text, timestamp } from "drizzle-orm/pg-core";

export const agentUpdateQueueTable = pgTable("agent_update_queue", {
  id: serial("id").primaryKey(),
  referralId: integer("referral_id").notNull(),
  agentId: integer("agent_id").notNull(),
  source: text("source").notNull(),
  requestId: integer("request_id"),
  referralTitle: text("referral_title"),
  agentName: text("agent_name"),
  currentStatus: text("current_status").notNull(),
  progressNotes: text("progress_notes").notNull(),
  nextSteps: text("next_steps"),
  expectedCloseDate: text("expected_close_date"),
  blockers: text("blockers"),
  newStage: text("new_stage"),
  stageAnswers: text("stage_answers"),
  stepCompletions: text("step_completions"),
  status: text("status").notNull().default("pending"),
  submittedAt: timestamp("submitted_at").defaultNow().notNull(),
});

export type AgentUpdateQueueItem = typeof agentUpdateQueueTable.$inferSelect;
