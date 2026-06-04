import { Router, type IRouter } from "express";
import { db, contactsTable } from "@workspace/db";
import { eq, asc, and } from "drizzle-orm";
import { getSession, setSession, clearSession } from "../lib/session";

const router: IRouter = Router();

// Public — used by the login page before any session exists
router.get("/session/agents", async (_req, res): Promise<void> => {
  const agents = await db
    .select({ id: contactsTable.id, firstName: contactsTable.firstName, lastName: contactsTable.lastName })
    .from(contactsTable)
    .where(and(eq(contactsTable.type, "agent"), eq(contactsTable.isActive, true)))
    .orderBy(asc(contactsTable.lastName), asc(contactsTable.firstName));
  res.json(agents);
});

router.post("/session", async (req, res): Promise<void> => {
  const { role, contactId } = req.body ?? {};
  if (role !== "admin" && role !== "agent") {
    res.status(400).json({ error: "role must be 'admin' or 'agent'" });
    return;
  }
  if (role === "agent") {
    if (!contactId || typeof contactId !== "number") {
      res.status(400).json({ error: "contactId required for agent role" });
      return;
    }
    const [contact] = await db.select().from(contactsTable).where(eq(contactsTable.id, contactId));
    if (!contact || contact.type !== "agent") {
      res.status(400).json({ error: "Contact not found or not an agent" });
      return;
    }
    if (!contact.isActive) {
      res.status(403).json({ error: "This account has been deactivated" });
      return;
    }
  }
  const session = { role, contactId: role === "agent" ? (contactId as number) : null };
  setSession(res, session);
  res.json(session);
});

router.get("/session", (req, res): void => {
  const session = getSession(req);
  if (!session) {
    res.status(401).json({ error: "No session" });
    return;
  }
  res.json(session);
});

router.delete("/session", (_req, res): void => {
  clearSession(res);
  res.sendStatus(204);
});

export default router;
