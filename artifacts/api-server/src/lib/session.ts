import type { Request } from "express";

export type SessionRole = "admin" | "agent";

export interface AppSession {
  role: SessionRole;
  contactId: number | null;
}

const COOKIE_NAME = "crm_session";

export function getSession(req: Request): AppSession | null {
  const raw = req.signedCookies?.[COOKIE_NAME];
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (parsed.role !== "admin" && parsed.role !== "agent") return null;
    return {
      role: parsed.role as SessionRole,
      contactId: typeof parsed.contactId === "number" ? parsed.contactId : null,
    };
  } catch {
    return null;
  }
}

export function setSession(res: import("express").Response, session: AppSession): void {
  res.cookie(COOKIE_NAME, JSON.stringify(session), {
    httpOnly: true,
    signed: true,
    sameSite: "lax",
    maxAge: 30 * 24 * 60 * 60 * 1000,
  });
}

export function clearSession(res: import("express").Response): void {
  res.clearCookie(COOKIE_NAME);
}
