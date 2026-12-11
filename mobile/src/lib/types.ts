export type Gadget = {
  id: string;
  name: string;
  brand: string;
  category: string;
  price: string;
  summary: string;
  features: string[];
  images: string[];
  video_url: string | null;
  video_caption: string | null;
  videos: VideoRef[];
  source_url: string | null;
  added_by: string | null;
  created_at: string;
  updated_at: string;
};

/** One reference video: a YouTube/Instagram/other link, or an uploaded clip. */
export type VideoRef = { url: string; caption?: string | null };

/** All of a gadget's reference videos (falls back to the single video of older records). */
export function gadgetVideos(g: { videos?: VideoRef[] | null; video_url?: string | null; video_caption?: string | null } | null | undefined): VideoRef[] {
  if (!g) return [];
  const list = Array.isArray(g.videos) ? g.videos.filter((v) => v && typeof v.url === "string" && v.url) : [];
  if (list.length) return list;
  return g.video_url ? [{ url: g.video_url, caption: g.video_caption }] : [];
}

export type Rating = {
  gadget_id: string;
  user_id: string;
  aesthetics: number;
  visuals: number;
  pricing: number;
  relatability: number;
  talking_points: number | null;
  freshness: number | null;
  note: string | null;
  updated_at: string;
};

export type Scores = {
  gadget_id: string;
  rating_count: number;
  aesthetics: number | null;
  visuals: number | null;
  pricing: number | null;
  relatability: number | null;
  talking_points: number | null;
  freshness: number | null;
  overall: number | null;
};

export type Profile = { id: string; name: string; avatar_url: string | null; is_admin: boolean };

export type CriterionKey = "aesthetics" | "visuals" | "pricing" | "relatability" | "talking_points" | "freshness";

export const CRITERIA: { key: CriterionKey; label: string; hint: string; color: string }[] = [
  { key: "aesthetics", label: "Aesthetics", hint: "Design, build, how it looks in hand", color: "#e8501a" },
  { key: "visuals", label: "Visuals", hint: "Display, camera output, on-screen quality", color: "#16917f" },
  { key: "pricing", label: "Value for Money", hint: "Is it worth what it costs?", color: "#2f8a4f" },
  { key: "relatability", label: "TAM", hint: "Would our audience want it?", color: "#d68a12" },
  { key: "talking_points", label: "Talking Points", hint: "Enough to talk about in a video?", color: "#6b4fa0" },
  { key: "freshness", label: "Freshness", hint: "Is it new or different from what's out there?", color: "#2563a8" },
];

/** Criteria added after launch: older ratings may not have scored them yet. */
export const OPTIONAL_CRITERIA: CriterionKey[] = ["talking_points", "freshness"];

/** Labels of the criteria this person hasn't scored yet on an existing rating. */
export function missingCriteria(r: Partial<Record<CriterionKey, number | string | null>> | null | undefined): string[] {
  if (!r) return [];
  return CRITERIA.filter((c) => OPTIONAL_CRITERIA.includes(c.key) && (r[c.key] == null || r[c.key] === "")).map((c) => c.label);
}

/** One person's average: the mean of the criteria they scored (older ratings may lack the newer criteria). */
export function ratingAvg(r: Partial<Record<CriterionKey, number | string | null>> | null | undefined): number | null {
  if (!r) return null;
  const v = CRITERIA.map((c) => r[c.key]).filter((x) => x != null && x !== "").map(Number).filter((x) => !Number.isNaN(x));
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}

export type ImportResult = {
  name: string;
  brand: string;
  category: string;
  price: string;
  summary: string;
  features: string[];
  images: string[];
  source_url: string;
  partial: boolean;
};

export const fmt = (n: number | string | null | undefined) =>
  n == null || n === "" ? "–" : Number(n).toFixed(1);
