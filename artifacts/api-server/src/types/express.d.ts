import type { AppSession } from "../lib/session";

declare global {
  namespace Express {
    interface Request {
      appSession?: AppSession;
    }
  }
}
