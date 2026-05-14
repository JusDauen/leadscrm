import { Router, type IRouter } from "express";
import healthRouter from "./health";
import contactsRouter from "./contacts";
import referralsRouter from "./referrals";
import communicationsRouter from "./communications";
import feesRouter from "./fees";
import dashboardRouter from "./dashboard";
import updateRequestsRouter from "./updateRequests";
import remindersRouter from "./reminders";
import followUpPlansRouter from "./followUpPlans";

const router: IRouter = Router();

router.use(healthRouter);
router.use(contactsRouter);
router.use(referralsRouter);
router.use(communicationsRouter);
router.use(feesRouter);
router.use(dashboardRouter);
router.use(updateRequestsRouter);
router.use(remindersRouter);
router.use(followUpPlansRouter);

export default router;
