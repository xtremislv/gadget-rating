"use client";
import { createContext, useContext, useEffect, useState } from "react";
import * as Sentry from "@sentry/nextjs";
import { usePathname, useRouter } from "next/navigation";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase/client";
import type { Profile } from "@/lib/types";

type Ctx = { session: Session | null; profile: Profile | null; ready: boolean };
const SessionCtx = createContext<Ctx>({ session: null, profile: null, ready: false });
export const useSession = () => useContext(SessionCtx);

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [ready, setReady] = useState(false);
  const path = usePathname();
  const router = useRouter();

  useEffect(() => {
    const sb = supabase();
    sb.auth.getSession().then(({ data }) => { setSession(data.session); setReady(true); });
    const { data: sub } = sb.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  // Tag crash reports with the user's id (no email) so problems can be traced to a person if needed.
  useEffect(() => { Sentry.setUser(session ? { id: session.user.id } : null); }, [session?.user.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!session) { setProfile(null); return; }
    supabase().from("profiles").select("id,name,avatar_url,is_admin").eq("id", session.user.id).maybeSingle()
      .then(({ data }) => setProfile(data as Profile | null));
  }, [session]);

  const open = path === "/login" || path.startsWith("/auth");
  useEffect(() => {
    if (ready && !session && !open) router.replace("/login");
  }, [ready, session, open, router]);

  if (!open && (!ready || !session)) return <div className="loading">Loading…</div>;
  return <SessionCtx.Provider value={{ session, profile, ready }}>{children}</SessionCtx.Provider>;
}

const TINTS = ["#16917f", "#e8501a", "#2f6f8a", "#8a5a2f", "#6b4fa0", "#2f8a4f", "#b0436a", "#d68a12"];
const tint = (s: string) => TINTS[[...s].reduce((a, c) => a + c.charCodeAt(0), 0) % TINTS.length];
const initials = (n?: string | null) =>
  (n || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "?";

export function Avatar({ name, url, size = 32 }: { name?: string | null; url?: string | null; size?: number }) {
  const style = { width: size, height: size, fontSize: Math.round(size * 0.36) };
  if (url && url.startsWith("https://"))
    // eslint-disable-next-line @next/next/no-img-element
    return <img className="av" src={url} alt="" referrerPolicy="no-referrer" style={style} />;
  return <span className="av" style={{ ...style, background: tint(name || "?") }}>{initials(name)}</span>;
}
