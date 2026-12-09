"use client";
import { useCallback, useEffect, useState } from "react";
import { supabase } from "./supabase/client";
import { ratingAvg, type Gadget, type Profile, type Rating, type Scores } from "./types";

type RaterRow = Pick<Rating, "gadget_id" | "user_id" | "aesthetics" | "visuals" | "pricing" | "relatability" | "talking_points">;

/** The whole shared catalogue + averages + who rated what, kept live via Realtime. */
export function useCatalogue(userId: string | undefined) {
  const [gadgets, setGadgets] = useState<Gadget[]>([]);
  const [scores, setScores] = useState<Record<string, Scores>>({});
  const [raters, setRaters] = useState<Record<string, string[]>>({});
  const [mine, setMine] = useState<Record<string, number>>({});
  const [needsTp, setNeedsTp] = useState<Record<string, boolean>>({});
  const [people, setPeople] = useState<Record<string, Profile>>({});
  const [ratingCount, setRatingCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const sb = supabase();
    const [g, s, r] = await Promise.all([
      sb.from("gadgets").select("*").order("created_at", { ascending: false }),
      sb.from("gadget_scores").select("*"),
      sb.from("ratings").select("gadget_id,user_id,aesthetics,visuals,pricing,relatability,talking_points").order("updated_at", { ascending: false }),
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
        if (x.talking_points == null) tp[x.gadget_id] = true;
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
    setNeedsTp(tp);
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

  return { gadgets, scores, raters, mine, needsTp, people, ratingCount, loading, error, reload: load };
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
