"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase/client";
import { useSession } from "./session";
import { gadgetVideos, type Gadget, type ImportResult, type VideoRef } from "@/lib/types";

export type Draft = Partial<Gadget>;
const MAX_VIDEO = 50 * 1024 * 1024;
const MAX_VIDEOS = 12;

/**
 * Add / edit gadget popup. Paste a product link → Fetch & extract fills everything in;
 * every field stays editable before saving.
 */
export function GadgetModal({ initial = {}, editingId, autoFetch, onClose }: {
  initial?: Draft; editingId?: string; autoFetch?: string; onClose: () => void;
}) {
  const { session } = useSession();
  const router = useRouter();
  const [url, setUrl] = useState(autoFetch ?? initial.source_url ?? "");
  const [f, setF] = useState({
    name: initial.name ?? "", brand: initial.brand ?? "", category: initial.category ?? "", price: initial.price ?? "",
    summary: initial.summary ?? "",
  });
  const [videos, setVideos] = useState<VideoRef[]>(() => gadgetVideos(initial));
  const [newVid, setNewVid] = useState({ url: "", caption: "" });
  const [features, setFeatures] = useState<string[]>(initial.features ?? []);
  const [images, setImages] = useState<string[]>(initial.images ?? []);
  const [newFeat, setNewFeat] = useState("");
  const [newImg, setNewImg] = useState("");
  const [fetching, setFetching] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const dialog = useRef<HTMLDivElement>(null);
  const started = useRef(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });

  useEffect(() => {
    document.body.style.overflow = "hidden";
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape" && !busy) onClose(); };
    document.addEventListener("keydown", esc);
    dialog.current?.querySelector<HTMLInputElement>("input")?.focus();
    return () => { document.body.style.overflow = ""; document.removeEventListener("keydown", esc); };
  }, [onClose, busy]);

  async function extract(link = url) {
    const u = link.trim();
    if (!/^https?:\/\//i.test(u)) { setNote("Paste a full link starting with https://"); return; }
    setFetching(true); setNote("");
    try {
      const res = await fetch("/api/import", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ url: u }) });
      const d = await res.json();
      if (!res.ok) { setNote(d.error || "Couldn't read that page. Fill the details in by hand."); return; }
      const r = d as ImportResult;
      setF((cur) => ({ ...cur, name: r.name || cur.name, brand: r.brand || cur.brand, category: r.category || cur.category, price: r.price || cur.price, summary: r.summary || cur.summary }));
      setFeatures((cur) => [...new Set([...cur, ...r.features])]);
      setImages((cur) => [...new Set([...r.images, ...cur])]);
      setUrl(r.source_url || u);
      setNote(r.partial ? "Got part of it. Fill in anything that's missing." : "Extracted. Check the details, then save.");
    } catch {
      setNote("Couldn't reach the importer. Try again, or fill it in by hand.");
    } finally { setFetching(false); }
  }

  useEffect(() => {
    if (autoFetch && !started.current) { started.current = true; extract(autoFetch); }
  }, [autoFetch]); // eslint-disable-line react-hooks/exhaustive-deps

  async function upload(file: File) {
    const ext = (file.name.split(".").pop() || "bin").toLowerCase().replace(/[^a-z0-9]/g, "");
    const path = `${session!.user.id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const { error } = await supabase().storage.from("media").upload(path, file, { contentType: file.type });
    if (error) { setNote("Upload failed: " + error.message); return null; }
    return supabase().storage.from("media").getPublicUrl(path).data.publicUrl;
  }
  async function addPhotos(files: File[]) {
    const imgs = files.filter((x) => x.type.startsWith("image/"));
    for (const [i, file] of imgs.entries()) {
      setNote(`Uploading photo ${i + 1} of ${imgs.length}…`);
      const u = await upload(file);
      if (u) setImages((cur) => [...cur, u]);
    }
    setNote("");
  }
  async function addVideo(file?: File) {
    if (!file) return;
    if (file.size > MAX_VIDEO) { setNote("That clip is over 50 MB. Put it on YouTube (unlisted is fine) and paste the link."); return; }
    setNote(`Uploading clip (${(file.size / 1048576).toFixed(1)} MB)…`);
    const u = await upload(file);
    if (u) { addVideoRef({ url: u, caption: newVid.caption.trim() || file.name.replace(/\.[^.]+$/, "") }); setNote("Clip uploaded and added."); }
  }
  function addVideoRef(v: VideoRef) {
    if (videos.length >= MAX_VIDEOS) { setNote(`Up to ${MAX_VIDEOS} videos per gadget.`); return false; }
    if (videos.some((x) => x.url === v.url)) { setNote("That video is already in the list."); return false; }
    setVideos((cur) => [...cur, v]);
    setNewVid({ url: "", caption: "" });
    return true;
  }
  function addVideoLink() {
    const u = newVid.url.trim();
    if (!/^https:\/\//i.test(u)) { setNote("Paste a full video link starting with https://"); return; }
    addVideoRef({ url: u, caption: newVid.caption.trim() || null });
  }
  const moveVideo = (j: number, d: number) => setVideos((cur) => {
    const n = [...cur]; const k = j + d;
    if (k < 0 || k >= n.length) return cur;
    [n[j], n[k]] = [n[k], n[j]]; return n;
  });
  function addFeature() {
    const lines = newFeat.split("\n").map((s) => s.trim()).filter(Boolean);
    if (lines.length) setFeatures((cur) => [...new Set([...cur, ...lines])].slice(0, 30));
    setNewFeat("");
  }

  async function save() {
    if (!f.name.trim()) { setNote("Give the gadget a name first."); return; }
    // a link typed in but not yet added with "+ Add video" still counts
    const pending = newVid.url.trim();
    const finalVideos = [...videos, ...(/^https:\/\//i.test(pending) && !videos.some((v) => v.url === pending) ? [{ url: pending, caption: newVid.caption.trim() || null }] : [])]
      .slice(0, MAX_VIDEOS).map((v) => ({ url: v.url.trim(), ...(v.caption?.trim() ? { caption: v.caption.trim() } : {}) }));
    setBusy(true); setNote("Saving…");
    const row = {
      name: f.name.trim(), brand: f.brand.trim(), category: f.category.trim(), price: f.price.trim(), summary: f.summary.trim(),
      features, images, source_url: url.trim() || null,
      videos: finalVideos,
      // older app versions read only these two: keep them = the first video
      video_url: finalVideos[0]?.url ?? null, video_caption: finalVideos[0]?.caption ?? null,
    };
    const sb = supabase();
    const res = editingId
      ? await sb.from("gadgets").update(row).eq("id", editingId).select("id").single()
      : await sb.from("gadgets").insert({ ...row, added_by: session!.user.id }).select("id").single();
    setBusy(false);
    if (res.error) { setNote("Couldn't save: " + res.error.message); return; }
    onClose();
    if (!editingId) router.push(`/g/${res.data.id}`);
  }

  return (
    <div className="overlay" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="gm-title" ref={dialog}
        onPaste={(e) => {
          const files = [...e.clipboardData.files];
          if (files.some((x) => x.type.startsWith("image/"))) { e.preventDefault(); addPhotos(files); }
        }}>
        <div className="mhead">
          <h2 id="gm-title">{editingId ? "Edit gadget" : "Add gadget from product link"}</h2>
          <button className="x" onClick={onClose} aria-label="Close">×</button>
        </div>

        <div className="mbody">
          <div className="field">
            <label className="label" htmlFor="gm-url">Product link (URL)</label>
            <div className="inline">
              <input id="gm-url" type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…"
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); extract(); } }} />
              <button className="btn dark" onClick={() => extract()} disabled={fetching}>{fetching ? "Extracting…" : "Fetch & extract"}</button>
            </div>
            {fetching && <div className="fetching"><span className="spin" />Reading the product page…</div>}
          </div>

          <div className="field">
            <label className="label" htmlFor="gm-name">Product title</label>
            <input id="gm-name" value={f.name} onChange={set("name")} placeholder="Extracted product name" maxLength={200} />
          </div>
          <div className="two-col">
            <div className="field"><label className="label" htmlFor="gm-brand">Brand / store</label>
              <input id="gm-brand" value={f.brand} onChange={set("brand")} placeholder="e.g. Sony, Apple, Keychron" /></div>
            <div className="field"><label className="label" htmlFor="gm-price">Price</label>
              <input id="gm-price" value={f.price} onChange={set("price")} placeholder="e.g. ₹24,999" /></div>
          </div>
          <div className="field"><label className="label" htmlFor="gm-cat">Category</label>
            <input id="gm-cat" value={f.category} onChange={set("category")} placeholder="Phone, earbuds, keyboard…" /></div>
          <div className="field"><label className="label" htmlFor="gm-sum">Overview / summary</label>
            <textarea id="gm-sum" rows={3} value={f.summary} onChange={set("summary")} placeholder="Extracted product description…" maxLength={600} /></div>

          <div className="field">
            <span className="label">Product images (extracted + your own)</span>
            {images.length ? (
              <div className="thumbs">
                {images.map((u, i) => (
                  <div className="thumb" key={u + i}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={u} alt="" referrerPolicy="no-referrer" />
                    {i === 0 && <span className="first mono">COVER</span>}
                    <button onClick={() => setImages(images.filter((_, j) => j !== i))} aria-label="Remove image">×</button>
                  </div>
                ))}
              </div>
            ) : <p className="hint">No images yet. Extract from the link, paste an image URL, upload a photo, or paste a screenshot.</p>}
            <div className="inline">
              <input type="url" value={newImg} onChange={(e) => setNewImg(e.target.value)} placeholder="Paste an image URL (optional)"
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (/^https:\/\//.test(newImg)) { setImages([...images, newImg]); setNewImg(""); } } }} />
              <button className="btn" onClick={() => { if (/^https:\/\//.test(newImg)) { setImages([...images, newImg]); setNewImg(""); } }}>+ Add URL</button>
              <label className="btn">Upload photo<input type="file" accept="image/*" multiple hidden onChange={(e) => addPhotos([...(e.target.files || [])])} /></label>
            </div>
          </div>

          <div className="field">
            <span className="label">Key features & specs</span>
            {features.length ? (
              <div className="featlist">
                {features.map((x, i) => (
                  <span className="chip" key={x + i}>{x}<button onClick={() => setFeatures(features.filter((_, j) => j !== i))} aria-label={`Remove ${x}`}>×</button></span>
                ))}
              </div>
            ) : <p className="hint">No features yet. Extract from the link or add highlights below.</p>}
            <div className="inline">
              <input value={newFeat} onChange={(e) => setNewFeat(e.target.value)} placeholder="Add a key feature or spec (e.g. 45 dB ANC, CNC aluminium)"
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addFeature(); } }} />
              <button className="btn" onClick={addFeature}>+ Add feature</button>
            </div>
          </div>

          <hr className="div" />

          <div className="field">
            <span className="label">Reference videos for others (optional · up to {MAX_VIDEOS})</span>
            {videos.length > 0 && (
              <ol className="vlist">
                {videos.map((v, j) => (
                  <li key={v.url + j}>
                    <span className="vn mono">{j + 1}</span>
                    <div className="vbody">
                      <a href={v.url} target="_blank" rel="noopener noreferrer" className="sm vurl">{v.url}</a>
                      <input value={v.caption ?? ""} maxLength={200} placeholder="Caption (optional)" aria-label={`Caption for video ${j + 1}`}
                        onChange={(e) => setVideos(videos.map((x, k) => (k === j ? { ...x, caption: e.target.value } : x)))} />
                    </div>
                    <div className="vacts">
                      <button className="btn sm ghost" onClick={() => moveVideo(j, -1)} disabled={j === 0} aria-label={`Move video ${j + 1} up`}>↑</button>
                      <button className="btn sm ghost" onClick={() => moveVideo(j, 1)} disabled={j === videos.length - 1} aria-label={`Move video ${j + 1} down`}>↓</button>
                      <button className="btn sm ghost danger" onClick={() => setVideos(videos.filter((_, k) => k !== j))} aria-label={`Remove video ${j + 1}`}>×</button>
                    </div>
                  </li>
                ))}
              </ol>
            )}
            {videos.length < MAX_VIDEOS && (
              <>
                <div className="inline">
                  <input type="url" value={newVid.url} onChange={(e) => setNewVid({ ...newVid, url: e.target.value })}
                    placeholder="Paste a YouTube / Shorts / Instagram link…"
                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addVideoLink(); } }} />
                  <button className="btn" onClick={addVideoLink}>+ Add video</button>
                  <label className="btn">Upload clip<input type="file" accept="video/*" hidden onChange={(e) => { addVideo(e.target.files?.[0]); e.target.value = ""; }} /></label>
                </div>
                <input value={newVid.caption} onChange={(e) => setNewVid({ ...newVid, caption: e.target.value })} maxLength={200} placeholder="Caption for this video (e.g. Hands-on lighting & build review)" />
              </>
            )}
            <p className="hint">The first video is the one shown first on the gadget page. Use ↑ ↓ to reorder.</p>
          </div>
        </div>

        <div className="mfoot">
          <button className="btn pri" onClick={save} disabled={busy}>{busy ? "Saving…" : editingId ? "Save changes" : "Save gadget to bench"}</button>
          <button className="btn ghost" onClick={onClose} disabled={busy}>Cancel</button>
          <span className="note" aria-live="polite">{note}</span>
        </div>
      </div>
    </div>
  );
}
