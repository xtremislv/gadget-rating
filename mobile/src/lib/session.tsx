import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { AuthError, Session } from "@supabase/supabase-js";
import * as WebBrowser from "expo-web-browser";
import * as SecureStore from "expo-secure-store";
import { makeRedirectUri } from "expo-auth-session";
import { supabase } from "./supabase";
import { authBreadcrumb, reportError, reportUnexpectedSignOut, setMonitoringUser } from "./monitoring";
import type { Profile } from "./types";

WebBrowser.maybeCompleteAuthSession();

/**
 * Staying signed in
 * -----------------
 * Supabase keeps the session in AsyncStorage. On top of that we keep our own copy of the
 * latest refresh token in the phone's encrypted SecureStore. On every app start:
 *   1. use the saved Supabase session if there is one (normal case);
 *   2. otherwise restore it from the SecureStore backup;
 *   3. if the phone is offline, show "Can't reach the server" with a Retry button
 *      instead of throwing the user back to the Google sign-in screen.
 * The backup is only deleted when the user taps Sign out, or the server says the
 * sign-in is genuinely no longer valid (and then the reason is shown on the login screen).
 */
type Status = "loading" | "signedIn" | "signedOut" | "offline";
type Ctx = {
  session: Session | null;
  profile: Profile | null;
  status: Status;
  ready: boolean;
  signedOutReason: string | null;
  signIn: () => Promise<string | null>;
  signOut: () => Promise<void>;
  retry: () => void;
};
const SessionCtx = createContext<Ctx>(null as unknown as Ctx);
export const useSession = () => useContext(SessionCtx);

/** Where Google → Supabase sends the user back to: gadgetrating://auth-callback */
export const redirectTo = makeRedirectUri({ scheme: "gadgetrating", path: "auth-callback" });

const BACKUP_KEY = "gadgetrating.refresh_token";
const saveBackup = async (token?: string | null) => { if (token) try { await SecureStore.setItemAsync(BACKUP_KEY, token); } catch { /* best effort */ } };
const readBackup = async () => { try { return await SecureStore.getItemAsync(BACKUP_KEY); } catch { return null; } };
const clearBackup = async () => { try { await SecureStore.deleteItemAsync(BACKUP_KEY); } catch { /* best effort */ } };

function isNetworkError(e: AuthError | Error | null | undefined) {
  if (!e) return false;
  const status = (e as AuthError).status;
  return e.name === "AuthRetryableFetchError" || status === 0 || (typeof status === "number" && status >= 500) ||
    /network|fetch|timed? ?out|offline|connection/i.test(e.message || "");
}

type Restored = { session: Session | null; status: Exclude<Status, "loading">; reason?: string };

/** Works out the session at start-up (or after Supabase drops one unexpectedly). */
export async function restoreSession(): Promise<Restored> {
  const { data, error } = await supabase.auth.getSession();
  if (data.session) return { session: data.session, status: "signedIn" };

  const backup = await readBackup();
  if (!backup) {
    return error && isNetworkError(error)
      ? { session: null, status: "offline" }
      : { session: null, status: "signedOut" };
  }
  authBreadcrumb("saved session missing, restoring from backup");
  const r = await supabase.auth.refreshSession({ refresh_token: backup });
  if (r.data.session) {
    authBreadcrumb("restored from backup");
    return { session: r.data.session, status: "signedIn" };
  }
  if (isNetworkError(r.error)) return { session: null, status: "offline" };
  await clearBackup();
  const reason = r.error?.message || error?.message || "Your sign-in expired.";
  reportUnexpectedSignOut(reason);
  return { session: null, status: "signedOut", reason };
}

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [status, setStatus] = useState<Status>("loading");
  const [signedOutReason, setReason] = useState<string | null>(null);
  const userSignedOut = useRef(false);
  const restoring = useRef(false);

  const apply = useCallback((r: Restored) => {
    setSession(r.session);
    setStatus(r.status);
    setReason(r.reason ?? null);
    if (r.session) saveBackup(r.session.refresh_token);
  }, []);

  const runRestore = useCallback(async () => {
    if (restoring.current) return;
    restoring.current = true;
    setStatus("loading");
    try { apply(await restoreSession()); }
    catch (e) { reportError(e, "restoreSession"); apply({ session: null, status: "offline", reason: (e as Error).message }); }
    finally { restoring.current = false; }
  }, [apply]);

  useEffect(() => {
    runRestore();
    const { data } = supabase.auth.onAuthStateChange((event, s) => {
      if (s) {
        // Keep the backup in step with every new refresh token.
        saveBackup(s.refresh_token);
        setSession(s);
        setStatus("signedIn");
        return;
      }
      if (event === "SIGNED_OUT") {
        if (userSignedOut.current) {
          userSignedOut.current = false;
          setSession(null);
          setStatus("signedOut");
          setReason(null);
        } else {
          authBreadcrumb("supabase signed out on its own");
          // Supabase dropped the session without the user asking: try the backup first.
          // (Deferred: Supabase must not be called from inside this callback.)
          setTimeout(runRestore, 0);
        }
      }
    });
    return () => data.subscription.unsubscribe();
  }, [runRestore]);

  useEffect(() => { setMonitoringUser(session?.user.id ?? null); }, [session?.user.id]);

  useEffect(() => {
    if (!session) { setProfile(null); return; }
    supabase.from("profiles").select("id,name,avatar_url,is_admin").eq("id", session.user.id).maybeSingle()
      .then(({ data }) => setProfile(data as Profile | null));
  }, [session?.user.id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function signIn(): Promise<string | null> {
    setReason(null);
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo, skipBrowserRedirect: true },
    });
    if (error || !data.url) return error?.message ?? "Couldn't start Google sign-in.";
    const res = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
    if (res.type !== "success") return res.type === "cancel" || res.type === "dismiss" ? null : "Sign-in didn't complete.";
    const url = new URL(res.url);
    const errDesc = url.searchParams.get("error_description");
    if (errDesc) return errDesc;
    const code = url.searchParams.get("code");
    if (!code) return "Sign-in didn't return a code.";
    const { data: ex, error: exErr } = await supabase.auth.exchangeCodeForSession(code);
    if (exErr) return exErr.message;
    if (ex.session) {
      await saveBackup(ex.session.refresh_token);
      apply({ session: ex.session, status: "signedIn" });
    }
    return null;
  }

  async function signOut() {
    userSignedOut.current = true;
    await clearBackup();
    await supabase.auth.signOut();
    setSession(null);
    setStatus("signedOut");
  }

  return (
    <SessionCtx.Provider value={{ session, profile, status, ready: status !== "loading", signedOutReason, signIn, signOut, retry: runRestore }}>
      {children}
    </SessionCtx.Provider>
  );
}
