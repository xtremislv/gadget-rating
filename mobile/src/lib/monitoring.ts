import * as Sentry from "@sentry/react-native";
import * as Updates from "expo-updates";

/**
 * Crash & error reporting. Does nothing until EXPO_PUBLIC_SENTRY_DSN is set in mobile/.env.
 * Reports are tagged with the over-the-air update the phone is running, so you can tell
 * whether a crash happens before or after a fix was pushed.
 */
const dsn = process.env.EXPO_PUBLIC_SENTRY_DSN;

Sentry.init({
  dsn,
  enabled: !!dsn && !__DEV__,
  tracesSampleRate: 0, // errors only: stays well inside Sentry's free quota
  environment: Updates.channel || (__DEV__ ? "development" : "preview"),
});
Sentry.setTag("update_id", Updates.updateId ?? "embedded");
Sentry.setTag("runtime_version", Updates.runtimeVersion ?? "unknown");

export { Sentry };

export function setMonitoringUser(id: string | null) {
  Sentry.setUser(id ? { id } : null);
}

/** Leaves a trail of sign-in steps so a later problem report shows what led up to it. */
export function authBreadcrumb(message: string, data?: Record<string, unknown>) {
  Sentry.addBreadcrumb({ category: "auth", message, data, level: "info" });
}

/** The app had to sign someone out without them asking: report it with the reason. */
export function reportUnexpectedSignOut(reason: string) {
  Sentry.captureMessage("Unexpected sign-out", { level: "warning", extra: { reason } });
}

export function reportError(e: unknown, context?: string) {
  Sentry.captureException(e, context ? { tags: { context } } : undefined);
}
