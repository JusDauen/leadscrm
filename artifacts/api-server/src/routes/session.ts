import { Router, type IRouter } from "express";
import { db, contactsTable } from "@workspace/db";
import { eq, asc, and, sql } from "drizzle-orm";
import { getSession, setSession, clearSession } from "../lib/session";

const router: IRouter = Router();

// Public — used by the login page before any session exists (active agents only)
router.get("/session/agents", async (_req, res): Promise<void> => {
  const agents = await db
    .select({ id: contactsTable.id, firstName: contactsTable.firstName, lastName: contactsTable.lastName })
    .from(contactsTable)
    .where(and(eq(contactsTable.type, "agent"), eq(contactsTable.isActive, true)))
    .orderBy(asc(contactsTable.lastName), asc(contactsTable.firstName));
  res.json(agents);
});

// Public — used by the login page to populate the admin identity picker
router.get("/session/admins", async (_req, res): Promise<void> => {
  const admins = await db
    .select({ id: contactsTable.id, firstName: contactsTable.firstName, lastName: contactsTable.lastName })
    .from(contactsTable)
    .where(and(eq(contactsTable.role, "admin"), eq(contactsTable.isActive, true)))
    .orderBy(asc(contactsTable.lastName), asc(contactsTable.firstName));
  res.json(admins);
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
    setSession(res, { role, contactId });
    res.json({ role, contactId });
    return;
  }

  // Admin login — once ANY admin contact exists (active or not), identity is required.
  // Bootstrap mode (anonymous) is only allowed on a fresh install with no admin contacts at all.
  const [{ count: adminCount }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(contactsTable)
    .where(eq(contactsTable.role, "admin"));

  if (adminCount > 0) {
    // Admin contacts are configured — identity is required
    if (!contactId || typeof contactId !== "number") {
      res.status(400).json({ error: "contactId required for admin login" });
      return;
    }
    const [contact] = await db.select().from(contactsTable).where(eq(contactsTable.id, contactId));
    if (!contact || contact.role !== "admin") {
      res.status(400).json({ error: "Contact not found or not an admin" });
      return;
    }
    if (!contact.isActive) {
      res.status(403).json({ error: "This account has been deactivated" });
      return;
    }
    setSession(res, { role, contactId });
    res.json({ role, contactId });
    return;
  }

  // Bootstrap mode — no admin contacts configured yet; allow anonymous admin login
  setSession(res, { role, contactId: null });
  res.json({ role, contactId: null });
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
