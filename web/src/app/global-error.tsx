"use client";
import * as Sentry from "@sentry/nextjs";
import { useEffect } from "react";

/** Last-resort screen if the whole app crashes; the crash is sent to Sentry. */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { Sentry.captureException(error); }, [error]);
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", background: "#f6f3ee", color: "#1d1b18", display: "grid", placeItems: "center", minHeight: "100dvh", margin: 0, padding: 24 }}>
        <div style={{ maxWidth: 420, textAlign: "center" }}>
          <h1 style={{ fontSize: 26, margin: "0 0 8px" }}>Something went wrong</h1>
          <p style={{ color: "#78726a", margin: "0 0 18px" }}>The error has been reported. Try again, and if it keeps happening let the team know.</p>
          <button onClick={reset} style={{ minHeight: 44, padding: "0 18px", borderRadius: 12, border: 0, background: "#e8501a", color: "#fff", fontWeight: 600, cursor: "pointer" }}>Try again</button>
        </div>
      </body>
    </html>
  );
}
