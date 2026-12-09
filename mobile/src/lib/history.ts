// Shared by the website and the Android app (keep both copies identical).
import type { Gadget } from "./types";

export type HistoryEntry = {
  id: number;
  gadget_id: string;
  action: "insert" | "update" | "delete" | "restore";
  changed_by: string | null;
  changed_at: string;
  old_data: (Partial<Gadget> & { ratings?: unknown[] }) | null;
  new_data: Partial<Gadget> | null;
};

const FIELDS: { key: keyof Gadget; label: string; kind: "text" | "list" | "count" | "link" }[] = [
  { key: "name", label: "Name", kind: "text" },
  { key: "brand", label: "Brand", kind: "text" },
  { key: "category", label: "Category", kind: "text" },
  { key: "price", label: "Price", kind: "text" },
  { key: "summary", label: "Summary", kind: "text" },
  { key: "features", label: "Features", kind: "list" },
  { key: "images", label: "Photos", kind: "count" },
  { key: "video_url", label: "Reference video", kind: "link" },
  { key: "video_caption", label: "Video caption", kind: "text" },
  { key: "source_url", label: "Product link", kind: "link" },
];

const short = (v: unknown, n = 60) => {
  const s = v == null || v === "" ? "empty" : String(v);
  return s.length > n ? s.slice(0, n - 1) + "…" : s;
};

/** Human-readable list of what changed between two versions of a gadget. */
export function describeChanges(e: HistoryEntry): string[] {
  if (e.action === "insert") return ["Added the gadget"];
  if (e.action === "delete") {
    const n = Array.isArray(e.old_data?.ratings) ? e.old_data!.ratings!.length : 0;
    return [`Deleted the gadget${n ? ` (and its ${n} rating${n === 1 ? "" : "s"})` : ""}`];
  }
  const a = e.old_data ?? {}, b = e.new_data ?? {};
  const out: string[] = [];
  for (const f of FIELDS) {
    const x = a[f.key], y = b[f.key];
    if (JSON.stringify(x ?? null) === JSON.stringify(y ?? null)) continue;
    if (f.kind === "list") {
      const xs = (x as string[] | undefined) ?? [], ys = (y as string[] | undefined) ?? [];
      const added = ys.filter((s) => !xs.includes(s)).length, removed = xs.filter((s) => !ys.includes(s)).length;
      out.push(`${f.label}: ${[added && `+${added} added`, removed && `−${removed} removed`].filter(Boolean).join(", ") || "reordered"}`);
    } else if (f.kind === "count") {
      const xs = (x as string[] | undefined) ?? [], ys = (y as string[] | undefined) ?? [];
      out.push(xs.length === ys.length ? `${f.label}: changed` : `${f.label}: ${xs.length} → ${ys.length}`);
    } else if (f.kind === "link") {
      out.push(!x ? `${f.label}: added` : !y ? `${f.label}: removed` : `${f.label}: changed`);
    } else {
      out.push(`${f.label}: ${short(x)} → ${short(y)}`);
    }
  }
  if (e.action === "restore") return out.length ? ["Restored an earlier version", ...out] : ["Restored the gadget"];
  return out.length ? out : ["Saved (no visible changes)"];
}

export const actionVerb: Record<HistoryEntry["action"], string> = {
  insert: "added it", update: "edited", delete: "deleted it", restore: "restored",
};

export function timeAgo(iso: string, now = Date.now()) {
  const s = Math.max(0, (now - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  const m = s / 60; if (m < 60) return `${Math.floor(m)} min ago`;
  const h = m / 60; if (h < 24) return `${Math.floor(h)} h ago`;
  const d = h / 24; if (d < 7) return `${Math.floor(d)} day${Math.floor(d) === 1 ? "" : "s"} ago`;
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}
