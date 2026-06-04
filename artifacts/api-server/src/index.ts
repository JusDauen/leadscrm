import app from "./app";
import { logger } from "./lib/logger";
import { startSmsScheduler } from "./smsScheduler";
import { migrateReferralSources } from "./migrations/migrateReferralSources";
import { migrateContactsIsActive } from "./migrations/migrateContactsIsActive";
import { migrateOfficesContactFields } from "./migrations/migrateOfficesContactFields";

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

Promise.all([
  migrateReferralSources(),
  migrateContactsIsActive(),
  migrateOfficesContactFields(),
])
  .then(() => {
    app.listen(port, (err) => {
      if (err) {
        logger.error({ err }, "Error listening on port");
        process.exit(1);
      }
      logger.info({ port }, "Server listening");
      startSmsScheduler();
    });
  })
  .catch(migErr => {
    logger.error({ err: migErr }, "Startup migration failed; halting server");
    process.exit(1);
  });
