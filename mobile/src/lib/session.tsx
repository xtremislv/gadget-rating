import { createContext, useContext, useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import * as WebBrowser from "expo-web-browser";
import { makeRedirectUri } from "expo-auth-session";
import { supabase } from "./supabase";
import type { Profile } from "./types";

WebBrowser.maybeCompleteAuthSession();

type Ctx = {
  session: Session | null;
  profile: Profile | null;
  ready: boolean;
  signIn: () => Promise<string | null>;
  signOut: () => Promise<void>;
};
const SessionCtx = createContext<Ctx>(null as unknown as Ctx);
export const useSession = () => useContext(SessionCtx);

/** Where Google → Supabase sends the user back to: gadgetrating://auth-callback */
export const redirectTo = makeRedirectUri({ scheme: "gadgetrating", path: "auth-callback" });

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setReady(true);
    });
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session) { setProfile(null); return; }
    supabase.from("profiles").select("id,name,avatar_url,is_admin").eq("id", session.user.id).maybeSingle()
      .then(({ data }) => setProfile(data as Profile | null));
  }, [session]);

  async function signIn(): Promise<string | null> {
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo, skipBrowserRedirect: true },
    });
    if (error || !data.url) return error?.message ?? "Couldn't start Google sign-in.";
    const res = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
    if (res.type !== "success") return res.type === "cancel" || res.type === "dismiss" ? null : "Sign-in didn't complete.";
    const url = new URL(res.url);
    const code = url.searchParams.get("code");
    const errDesc = url.searchParams.get("error_description");
    if (errDesc) return errDesc;
    if (!code) return "Sign-in didn't return a code.";
    const { error: exErr } = await supabase.auth.exchangeCodeForSession(code);
    return exErr ? exErr.message : null;
  }

  async function signOut() {
    await supabase.auth.signOut();
  }

  return <SessionCtx.Provider value={{ session, profile, ready, signIn, signOut }}>{children}</SessionCtx.Provider>;
}
