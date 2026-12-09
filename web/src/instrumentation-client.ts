// Browser-side crash & error reporting (Sentry). Does nothing until NEXT_PUBLIC_SENTRY_DSN is set.
import * as Sentry from "@sentry/nextjs";

const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;

Sentry.init({
  dsn,
  enabled: !!dsn,
  environment: process.env.NODE_ENV,
  tracesSampleRate: 0,          // errors only: keeps you well inside Sentry's free quota
});

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
