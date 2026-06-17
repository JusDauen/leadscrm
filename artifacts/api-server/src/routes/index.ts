import { Router, type IRouter, type Request, type Response, type NextFunction } from "express";
import { requireSession } from "../middleware/auth";
import healthRouter from "./health";
import officesRouter from "./offices";
import contactsRouter from "./contacts";
import referralsRouter from "./referrals";
import communicationsRouter from "./communications";
import feesRouter from "./fees";
import dashboardRouter from "./dashboard";
import updateRequestsRouter from "./updateRequests";
import acceptanceRequestsRouter from "./acceptanceRequests";
import remindersRouter from "./reminders";
import followUpPlansRouter from "./followUpPlans";
import emailsRouter from "./emails";
import smsRouter from "./sms";
import planTemplatesRouter from "./planTemplates";
import assignmentsRouter from "./assignments";
import notificationsRouter from "./notifications";
import activityLogsRouter from "./activityLogs";
import reportsRouter from "./reports";
import sessionRouter from "./session";
import alertsRouter from "./alerts";
import referralSourcesRouter from "./referralSources";
import formsRouter from "./forms";
import intakeRouter from "./intake";
import leadsRouter from "./leads";
import liveUpdatesRouter from "./liveUpdates";
import webhooksRouter from "./webhooks";
import updateProcessingRouter from "./updateProcessing";
import emailParsersRouter from "./emailParsers";

const router: IRouter = Router();

// Public paths — no session required
const PUBLIC_PATH_PREFIXES = [
  "/healthz",
  "/session",
  "/update-requests/",
  "/acceptance-requests/",
  "/form-submissions/",
  "/intake/webhook",
  "/sms",
  "/emails",
  "/live/",
  "/webhooks/twilio-inbound",
  "/webhooks/email-inbound",
];

router.use((req: Request, res: Response, next: NextFunction) => {
  if (PUBLIC_PATH_PREFIXES.some(p => req.path.startsWith(p))) {
    return next();
  }
  return requireSession(req, res, next);
});

router.use(healthRouter);
router.use(officesRouter);
router.use(contactsRouter);
router.use(referralsRouter);
router.use(communicationsRouter);
router.use(feesRouter);
router.use(dashboardRouter);
router.use(updateRequestsRouter);
router.use(acceptanceRequestsRouter);
router.use(remindersRouter);
router.use(followUpPlansRouter);
router.use(emailsRouter);
router.use(smsRouter);
router.use(planTemplatesRouter);
router.use(assignmentsRouter);
router.use(notificationsRouter);
router.use(activityLogsRouter);
router.use(reportsRouter);
router.use(sessionRouter);
router.use(alertsRouter);
router.use(referralSourcesRouter);
router.use(formsRouter);
router.use(intakeRouter);
router.use(leadsRouter);
router.use(liveUpdatesRouter);
router.use(webhooksRouter);
router.use(updateProcessingRouter);
router.use(emailParsersRouter);

export default router;
