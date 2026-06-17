import { pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";

export const unmatchedInboundMessagesTable = pgTable("unmatched_inbound_messages", {
  id: serial("id").primaryKey(),
  channel: text("channel").notNull(),
  sender: text("sender").notNull(),
  subject: text("subject"),
  body: text("body").notNull(),
  receivedAt: timestamp("received_at").defaultNow().notNull(),
});

export type UnmatchedInboundMessage = typeof unmatchedInboundMessagesTable.$inferSelect;
