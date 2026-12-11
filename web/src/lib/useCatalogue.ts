"use client";
import { useCallback, useEffect, useState } from "react";
import { supabase } from "./supabase/client";
import { missingCriteria, ratingAvg, type Gadget, type Profile, type Rating, type Scores } from "./types";
import type { HistoryEntry } from "./history";

type RaterRow = Pick<Rating, "gadget_id" | "user_id" | "aesthetics" | "visuals" | "pricing" | "relatability" | "talking_points" | "freshness">;

/** The whole shared catalogue + averages + who rated what, kept live via Realtime. */
export function useCatalogue(userId: string | undefined) {
  const [gadgets, setGadgets] = useState<Gadget[]>([]);
  const [scores, setScores] = useState<Record<string, Scores>>({});
  const [raters, setRaters] = useState<Record<string, string[]>>({});
  const [mine, setMine] = useState<Record<string, number>>({});
  // gadgets I rated before Talking Points / Freshness existed
  const [needsMore, setNeedsMore] = useState<Record<string, boolean>>({});
  const [people, setPeople] = useState<Record<string, Profile>>({});
  const [ratingCount, setRatingCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const sb = supabase();
    const [g, s, r] = await Promise.all([
      sb.from("gadgets").select("*").order("created_at", { ascending: false }),
      sb.from("gadget_scores").select("*"),
      sb.from("ratings").select("gadget_id,user_id,aesthetics,visuals,pricing,relatability,talking_points,freshness").order("updated_at", { ascending: false }),
    ]);
    const err = g.error || s.error || r.error;
    setError(err ? err.message : "");
    const rows = (r.data as RaterRow[]) || [];
    const by: Record<string, string[]> = {};
    const my: Record<string, number> = {};
    const tp: Record<string, boolean> = {};
    for (const x of rows) {
      (by[x.gadget_id] ||= []).push(x.user_id);
      if (x.user_id === userId) {
        my[x.gadget_id] = ratingAvg(x) ?? 0;
        if (missingCriteria(x).length) tp[x.gadget_id] = true;
      }
    }
    const ids = [...new Set(rows.map((x) => x.user_id))];
    if (ids.length) {
      const p = await sb.from("profiles").select("id,name,avatar_url,is_admin").in("id", ids);
      setPeople(Object.fromEntries(((p.data as Profile[]) || []).map((x) => [x.id, x])));
    }
    setGadgets((g.data as Gadget[]) || []);
    setScores(Object.fromEntries(((s.data as Scores[]) || []).map((x) => [x.gadget_id, x])));
    setRaters(by);
    setMine(my);
    setNeedsMore(tp);
    setRatingCount(rows.length);
    setLoading(false);
  }, [userId]);

  useEffect(() => {
    load();
    const ch = supabase()
      .channel("catalogue")
      .on("postgres_changes", { event: "*", schema: "public", table: "gadgets" }, () => load())
      .on("postgres_changes", { event: "*", schema: "public", table: "ratings" }, () => load())
      .subscribe();
    return () => { supabase().removeChannel(ch); };
  }, [load]);

  return { gadgets, scores, raters, mine, needsMore, people, ratingCount, loading, error, reload: load };
}

/** One gadget with everyone's ratings and the raters' profiles. */
export function useGadget(id: string) {
  const [gadget, setGadget] = useState<Gadget | null>(null);
  const [ratings, setRatings] = useState<Rating[]>([]);
  const [people, setPeople] = useState<Record<string, Profile>>({});
  const [state, setState] = useState<"loading" | "ok" | "missing">("loading");

  const load = useCallback(async () => {
    const sb = supabase();
    const [g, r] = await Promise.all([
      sb.from("gadgets").select("*").eq("id", id).maybeSingle(),
      sb.from("ratings").select("*").eq("gadget_id", id).order("updated_at", { ascending: false }),
    ]);
    if (!g.data) { setState("missing"); return; }
    const rs = (r.data as Rating[]) || [];
    const ids = [...new Set([...rs.map((x) => x.user_id), g.data.added_by].filter(Boolean))] as string[];
    const p = ids.length ? await sb.from("profiles").select("id,name,avatar_url,is_admin").in("id", ids) : { data: [] };
    setGadget(g.data as Gadget);
    setRatings(rs);
    setPeople(Object.fromEntries(((p.data as Profile[]) || []).map((x) => [x.id, x])));
    setState("ok");
  }, [id]);

  useEffect(() => {
    load();
    const ch = supabase()
      .channel("gadget-" + id)
      .on("postgres_changes", { event: "*", schema: "public", table: "ratings", filter: `gadget_id=eq.${id}` }, () => load())
      .on("postgres_changes", { event: "*", schema: "public", table: "gadgets", filter: `id=eq.${id}` }, () => load())
      .subscribe();
    return () => { supabase().removeChannel(ch); };
  }, [id, load]);

  return { gadget, ratings, people, state, reload: load };
}

/** Edit history for one gadget (newest first), with the editors' profiles. */
export function useHistory(gadgetId: string, refreshKey?: string) {
  const [entries, setEntries] = useState<HistoryEntry[]>([]);
  const [people, setPeople] = useState<Record<string, Profile>>({});
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const sb = supabase();
    const { data } = await sb.from("gadget_history").select("*").eq("gadget_id", gadgetId).order("id", { ascending: false }).limit(50);
    const rows = (data as HistoryEntry[]) || [];
    const ids = [...new Set(rows.map((r) => r.changed_by).filter(Boolean))] as string[];
    if (ids.length) {
      const p = await sb.from("profiles").select("id,name,avatar_url,is_admin").in("id", ids);
      setPeople(Object.fromEntries(((p.data as Profile[]) || []).map((x) => [x.id, x])));
    }
    setEntries(rows);
    setLoading(false);
  }, [gadgetId]);

  useEffect(() => { load(); }, [load, refreshKey]);
  return { entries, people, loading, reload: load };
}

/** Recently deleted gadgets that are not back on the board. */
export function useDeleted(enabled: boolean, liveIds: string[]) {
  const [rows, setRows] = useState<HistoryEntry[]>([]);
  const key = liveIds.join(",");
  const load = useCallback(async () => {
    if (!enabled) return;
    const { data } = await supabase().from("gadget_history").select("*").eq("action", "delete").order("id", { ascending: false }).limit(30);
    const live = new Set(key.split(","));
    const seen = new Set<string>();
    setRows(((data as HistoryEntry[]) || []).filter((r) => !live.has(r.gadget_id) && !seen.has(r.gadget_id) && seen.add(r.gadget_id)));
  }, [enabled, key]);
  useEffect(() => { load(); }, [load]);
  return { deleted: rows, reload: load };
}

/** Puts a gadget back to the version saved in a history entry (see restore_gadget in the database). */
export async function restoreFromHistory(historyId: number): Promise<string | null> {
  const { error } = await supabase().rpc("restore_gadget", { p_history_id: historyId });
  return error ? error.message : null;
}
