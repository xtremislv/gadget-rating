import { connection } from "next/server";
import { anonClient } from "@/lib/supabase/server";


/** Touches the database so the free Supabase project doesn't pause. Pinged by GitHub Actions. */
export async function GET() {
  await connection(); // always run at request time, never cached
  const { error } = await anonClient().rpc("ping");
  return Response.json({ ok: !error, at: new Date().toISOString() }, { status: error ? 500 : 200 });
}
