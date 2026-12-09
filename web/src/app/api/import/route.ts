import { requestUser } from "@/lib/supabase/server";
import * as Sentry from "@sentry/nextjs";
import { extractProduct } from "@/lib/scrape";

export const maxDuration = 20;

const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, content-type",
  "access-control-allow-methods": "POST, OPTIONS",
};

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: cors });
}

export async function POST(req: Request) {
  const who = await requestUser(req);
  if (!who) return Response.json({ error: "Sign in first." }, { status: 401, headers: cors });

  // Only members (allowlist) may use the importer.
  const { data: member } = await who.sb.rpc("is_member");
  if (member === false) return Response.json({ error: "Your account isn't on this catalogue's member list." }, { status: 403, headers: cors });

  let url = "";
  try {
    ({ url } = await req.json());
    new URL(url);
  } catch {
    return Response.json({ error: "Send a valid link." }, { status: 400, headers: cors });
  }

  try {
    const result = await extractProduct(url);
    // Track which shops only give partial details: useful for deciding how to improve importing.
    if (result.partial) Sentry.captureMessage("Import: partial details", { level: "info", tags: { site: new URL(result.source_url).hostname } });
    return Response.json(result, { headers: cors });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Couldn't read that page.";
    Sentry.captureMessage("Import: page could not be read", { level: "warning", tags: { site: safeHost(url) }, extra: { reason: msg } });
    return Response.json({ error: `Couldn't read that page (${msg}). You can still add it by hand.` }, { status: 422, headers: cors });
  }
}

function safeHost(u: string) {
  try { return new URL(u).hostname; } catch { return "invalid"; }
}
