import type { Request, Response, NextFunction } from "express";
import { getSession } from "../lib/session";

export function requireSession(req: Request, res: Response, next: NextFunction): void {
  const session = getSession(req);
  if (!session) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }
  req.appSession = session;
  next();
}

export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const session = getSession(req);
  if (!session) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }
  if (session.role !== "admin") {
    res.status(403).json({ error: "Admin access required" });
    return;
  }
  req.appSession = session;
  next();
}
