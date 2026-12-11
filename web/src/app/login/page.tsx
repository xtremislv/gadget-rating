"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase/client";
import { useSession } from "@/components/session";
import { Meters } from "@/components/ui";

export default function Login() {
  const { session, ready } = useSession();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    if (ready && session) router.replace("/");
    if (new URLSearchParams(location.search).get("error")) setErr("Sign-in didn't complete. Please try again.");
  }, [ready, session, router]);

  async function google() {
    setBusy(true); setErr("");
    const { error } = await supabase().auth.signInWithOAuth({ provider: "google", options: { redirectTo: `${location.origin}/auth/callback` } });
    if (error) { setErr(error.message); setBusy(false); }
  }

  return (
    <main className="login">
      <div className="box">
        <div className="brand" style={{ margin: 0 }}><span className="logo"><i /></span><b>Gadget Rating</b></div>
        <h1>Rate gadgets together, on six axes.</h1>
        <p className="mute" style={{ margin: 0 }}>Add gadgets from any product link, score them out of 10, and see how everyone else rated them.</p>
        <Meters s={{ aesthetics: 8.9, visuals: 8.5, pricing: 7.2, relatability: 9.4, talking_points: 8.1, freshness: 7.6 }} />
        <button className="gbtn" onClick={google} disabled={busy}>
          <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>
          {busy ? "Opening Google…" : "Continue with Google"}
        </button>
        {err && <p className="msg" role="alert" style={{ margin: 0 }}>{err}</p>}
      </div>
    </main>
  );
}
