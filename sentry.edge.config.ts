import * as Sentry from "@sentry/nextjs";
import { redactEvent } from "./src/lib/monitoring/redact-event";

Sentry.init({
  dsn: process.env.SENTRY_DSN,
  enabled: Boolean(process.env.SENTRY_DSN),
  sendDefaultPii: false,
  tracesSampleRate: Number(process.env.SENTRY_TRACES_SAMPLE_RATE ?? 0),
  beforeSend: redactEvent,
  beforeSendTransaction: redactEvent,
});
