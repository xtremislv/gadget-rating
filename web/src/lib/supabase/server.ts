import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";

const URL = () => process.env.NEXT_PUBLIC_SUPABASE_URL!;
const KEY = () => process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

/** Supabase client bound to the browser session cookies (web app). */
export async function serverClient() {
  const store = await cookies();
  return createServerClient(URL(), KEY(), {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          list.forEach(({ name, value, options }) => store.set(name, value, options));
        } catch {
          /* called from a context where cookies are read-only */
        }
      },
    },
  });
}

/**
 * Returns the signed-in user for an API request.
 * Accepts either the web session cookie or an `Authorization: Bearer <token>`
 * header (used by the Android app).
 */
export async function requestUser(req: Request) {
  const auth = req.headers.get("authorization");
  if (auth?.toLowerCase().startsWith("bearer ")) {
    const token = auth.slice(7);
    const sb = createClient(URL(), KEY(), {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false },
    });
    const { data } = await sb.auth.getUser(token);
    return data.user ? { user: data.user, sb } : null;
  }
  const sb = await serverClient();
  const { data } = await sb.auth.getUser();
  return data.user ? { user: data.user, sb } : null;
}

/** Anonymous client, for the keep-alive ping. */
export function anonClient() {
  return createClient(URL(), KEY(), { auth: { persistSession: false } });
}
