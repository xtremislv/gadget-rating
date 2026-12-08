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
  source_url: string | null;
  added_by: string | null;
  created_at: string;
  updated_at: string;
};

export type Rating = {
  gadget_id: string;
  user_id: string;
  aesthetics: number;
  visuals: number;
  pricing: number;
  relatability: number;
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
  overall: number | null;
};

export type Profile = { id: string; name: string; avatar_url: string | null; is_admin: boolean };

export type CriterionKey = "aesthetics" | "visuals" | "pricing" | "relatability";

export const CRITERIA: { key: CriterionKey; label: string; hint: string; color: string }[] = [
  { key: "aesthetics", label: "Aesthetics", hint: "Design, build, how it looks in hand", color: "#e8501a" },
  { key: "visuals", label: "Visuals", hint: "Display, camera output, on-screen quality", color: "#16917f" },
  { key: "pricing", label: "Price", hint: "Value for money", color: "#2f8a4f" },
  { key: "relatability", label: "Relatability", hint: "Would our audience want it?", color: "#d68a12" },
];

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
