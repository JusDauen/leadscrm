import { pgTable, serial, text, timestamp, integer } from "drizzle-orm/pg-core";

export const unmatchedInboundMessagesTable = pgTable("unmatched_inbound_messages", {
  id: serial("id").primaryKey(),
  channel: text("channel").notNull(),
  sender: text("sender").notNull(),
  subject: text("subject"),
  body: text("body").notNull(),
  matchType: text("match_type").notNull().default("none"),
  suggestedLeadId: integer("suggested_lead_id"),
  suggestedReferralId: integer("suggested_referral_id"),
  suggestedContactId: integer("suggested_contact_id"),
  status: text("status").notNull().default("pending"),
  receivedAt: timestamp("received_at").defaultNow().notNull(),
});

export type UnmatchedInboundMessage = typeof unmatchedInboundMessagesTable.$inferSelect;
