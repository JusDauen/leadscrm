import express, { type Express } from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import pinoHttp from "pino-http";
import router from "./routes";
import { logger } from "./lib/logger";

const app: Express = express();

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
const allowedOrigins = new Set<string>(
  (process.env.REPLIT_DOMAINS ?? "")
    .split(",")
    .map(d => d.trim())
    .filter(Boolean)
    .flatMap(d => [`https://${d}`, `http://${d}`])
);
app.use(cors({
  origin: (origin, callback) => {
    // Allow same-origin (no Origin header) and known Replit domains
    if (!origin || allowedOrigins.has(origin)) callback(null, true);
    else callback(null, false);
  },
  credentials: true,
}));
app.use(cookieParser(process.env.SESSION_SECRET ?? "dev-secret"));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use("/api", router);

export default app;
