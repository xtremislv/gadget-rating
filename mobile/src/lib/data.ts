import { useCallback, useEffect, useState } from "react";
import { supabase, API_URL } from "./supabase";
import type { Gadget, ImportResult, Profile, Rating, Scores } from "./types";
import type { HistoryEntry } from "./history";

export function useCatalogue(userId?: string) {
  const [gadgets, setGadgets] = useState<Gadget[]>([]);
  const [scores, setScores] = useState<Record<string, Scores>>({});
  const [mine, setMine] = useState<Record<string, Rating>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const [g, s, r] = await Promise.all([
      supabase.from("gadgets").select("*").order("created_at", { ascending: false }),
      supabase.from("gadget_scores").select("*"),
      userId ? supabase.from("ratings").select("*").eq("user_id", userId) : Promise.resolve({ data: [], error: null }),
    ]);
    const err = g.error || s.error || r.error;
    setError(err ? err.message : "");
    setGadgets((g.data as Gadget[]) || []);
    setScores(Object.fromEntries(((s.data as Scores[]) || []).map((x) => [x.gadget_id, x])));
    setMine(Object.fromEntries(((r.data as Rating[]) || []).map((x) => [x.gadget_id, x])));
    setLoading(false);
  }, [userId]);

  useEffect(() => {
    load();
    const ch = supabase
      .channel("m-catalogue")
      .on("postgres_changes", { event: "*", schema: "public", table: "gadgets" }, () => load())
      .on("postgres_changes", { event: "*", schema: "public", table: "ratings" }, () => load())
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [load]);

  return { gadgets, scores, mine, loading, error, reload: load };
}

export function useGadget(id: string) {
  const [gadget, setGadget] = useState<Gadget | null>(null);
  const [ratings, setRatings] = useState<Rating[]>([]);
  const [people, setPeople] = useState<Record<string, Profile>>({});
  const [state, setState] = useState<"loading" | "ok" | "missing">("loading");

  const load = useCallback(async () => {
    const [g, r] = await Promise.all([
      supabase.from("gadgets").select("*").eq("id", id).maybeSingle(),
      supabase.from("ratings").select("*").eq("gadget_id", id).order("updated_at", { ascending: false }),
    ]);
    if (!g.data) { setState("missing"); return; }
    const rs = (r.data as Rating[]) || [];
    const ids = [...new Set([...rs.map((x) => x.user_id), g.data.added_by].filter(Boolean))] as string[];
    const p = ids.length ? await supabase.from("profiles").select("id,name,avatar_url,is_admin").in("id", ids) : { data: [] };
    setGadget(g.data as Gadget);
    setRatings(rs);
    setPeople(Object.fromEntries(((p.data as Profile[]) || []).map((x) => [x.id, x])));
    setState("ok");
  }, [id]);

  useEffect(() => {
    load();
    const ch = supabase
      .channel("m-gadget-" + id)
      .on("postgres_changes", { event: "*", schema: "public", table: "ratings", filter: `gadget_id=eq.${id}` }, () => load())
      .on("postgres_changes", { event: "*", schema: "public", table: "gadgets", filter: `id=eq.${id}` }, () => load())
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [id, load]);

  return { gadget, ratings, people, state, reload: load };
}

/** Asks the website's /api/import to read a product page. */
export async function importFromLink(url: string): Promise<{ data?: ImportResult; error?: string }> {
  if (!API_URL) return { error: "EXPO_PUBLIC_API_URL isn't set, so link import is off. Add the gadget by hand." };
  const { data: s } = await supabase.auth.getSession();
  try {
    const res = await fetch(`${API_URL}/api/import`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${s.session?.access_token ?? ""}` },
      body: JSON.stringify({ url }),
    });
    const body = await res.json();
    return res.ok ? { data: body as ImportResult } : { error: body.error || "Import failed." };
  } catch {
    return { error: "Couldn't reach the importer. Check your connection." };
  }
}

/** Uploads a local file (photo or clip) to Supabase Storage and returns its public URL. */
export async function uploadMedia(userId: string, uri: string, mime: string | undefined): Promise<string> {
  const ext = (uri.split(".").pop() || "bin").split("?")[0].toLowerCase().replace(/[^a-z0-9]/g, "") || "bin";
  const path = `${userId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const body = await (await fetch(uri)).arrayBuffer();
  const { error } = await supabase.storage.from("media").upload(path, body, { contentType: mime || "application/octet-stream" });
  if (error) throw new Error(error.message);
  return supabase.storage.from("media").getPublicUrl(path).data.publicUrl;
}

/** Hand-off between the catalogue's "Import" and the form screen. */
export const draftStore: { value: (Partial<Gadget> & { _note?: string; partial?: boolean }) | null } = { value: null };

export function youtubeId(u: string): string | null {
  try {
    const x = new URL(u);
    let id = "";
    if (x.hostname === "youtu.be") id = x.pathname.slice(1);
    else if (x.hostname.endsWith("youtube.com")) id = x.searchParams.get("v") || x.pathname.match(/\/(shorts|embed|live)\/([\w-]{6,})/)?.[2] || "";
    return /^[\w-]{6,20}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}
export const isVideoFile = (u: string) => /\.(mp4|webm|mov|m4v)(\?|$)/i.test(u);

/** Edit history for one gadget (newest first), with the editors' profiles. */
export function useHistory(gadgetId: string, refreshKey?: string) {
  const [entries, setEntries] = useState<HistoryEntry[]>([]);
  const [people, setPeople] = useState<Record<string, Profile>>({});
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    const { data } = await supabase.from("gadget_history").select("*").eq("gadget_id", gadgetId).order("id", { ascending: false }).limit(50);
    const rows = (data as HistoryEntry[]) || [];
    const ids = [...new Set(rows.map((r) => r.changed_by).filter(Boolean))] as string[];
    if (ids.length) {
      const p = await supabase.from("profiles").select("id,name,avatar_url,is_admin").in("id", ids);
      setPeople(Object.fromEntries(((p.data as Profile[]) || []).map((x) => [x.id, x])));
    }
    setEntries(rows);
    setLoading(false);
  }, [gadgetId]);
  useEffect(() => { load(); }, [load, refreshKey]);
  return { entries, people, loading, reload: load };
}

/** Puts a gadget back to the version saved in a history entry (restore_gadget in the database). */
export async function restoreFromHistory(historyId: number): Promise<string | null> {
  const { error } = await supabase.rpc("restore_gadget", { p_history_id: historyId });
  return error ? error.message : null;
}
