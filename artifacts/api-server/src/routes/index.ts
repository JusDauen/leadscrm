import { Router, type IRouter } from "express";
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

const router: IRouter = Router();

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

export default router;
