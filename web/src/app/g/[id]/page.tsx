"use client";
import { use, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase/client";
import { useGadget } from "@/lib/useCatalogue";
import { Avatar, useSession } from "@/components/session";
import { Meters, Shot, TopBar, domainOf, isVideoFile, safeHttps, youtubeEmbed } from "@/components/ui";
import { GadgetModal } from "@/components/GadgetForm";
import { HistoryPanel } from "@/components/History";
import { CRITERIA, fmt, ratingAvg, type CriterionKey } from "@/lib/types";

type Vals = Record<CriterionKey, number>;

export default function GadgetPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { session, profile } = useSession();
  const me = session!.user.id;
  const router = useRouter();
  const { gadget: g, ratings, people, state, reload } = useGadget(id);
  const gal = useRef<HTMLDivElement>(null);
  const [slide, setSlide] = useState(0);
  const [editing, setEditing] = useState(false);

  const mineRow = ratings.find((r) => r.user_id === me);
  const [vals, setVals] = useState<Vals>({ aesthetics: 5, visuals: 5, pricing: 5, relatability: 5, talking_points: 5 });
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);

  useEffect(() => {
    if (mineRow) {
      setVals({ aesthetics: +mineRow.aesthetics, visuals: +mineRow.visuals, pricing: +mineRow.pricing, relatability: +mineRow.relatability, talking_points: mineRow.talking_points == null ? 5 : +mineRow.talking_points });
      setNote(mineRow.note ?? "");
    }
  }, [mineRow?.updated_at]); // eslint-disable-line react-hooks/exhaustive-deps

  const avg = useMemo(() => {
    if (!ratings.length) return null;
    // Per-criterion averages skip people who haven't scored that criterion (older ratings may lack Talking Points).
    const a = Object.fromEntries(CRITERIA.map(({ key }) => {
      const v = ratings.map((r) => r[key]).filter((x) => x != null).map(Number);
      return [key, v.length ? v.reduce((s, x) => s + x, 0) / v.length : null];
    })) as Record<CriterionKey, number | null>;
    const per = ratings.map((r) => ratingAvg(r)).filter((x): x is number => x != null);
    return { ...a, overall: per.length ? per.reduce((s, x) => s + x, 0) / per.length : null };
  }, [ratings]);
  const myAvg = ratingAvg(vals);
  const tpMissing = !!mineRow && mineRow.talking_points == null;

  async function saveRating() {
    setSaving(true); setMsg("");
    const { error } = await supabase().from("ratings").upsert({ gadget_id: id, user_id: me, ...vals, note: note.trim() || null });
    setSaving(false);
    setMsg(error ? "Couldn't save: " + error.message : "Saved. Everyone can see it now.");
    if (!error) reload();
  }
  async function clearRating() {
    await supabase().from("ratings").delete().eq("gadget_id", id).eq("user_id", me);
    setMsg("Your rating was removed.");
    reload();
  }
  async function del() {
    const { error } = await supabase().from("gadgets").delete().eq("id", id);
    if (error) setMsg("Couldn't delete: " + error.message);
    else router.replace("/");
  }
  const go = (i: number) => {
    const el = gal.current;
    if (!el) return;
    el.scrollTo({ left: i * el.clientWidth, behavior: "smooth" });
  };

  if (state === "loading") return <><TopBar /><div className="loading">Loading…</div></>;
  if (state === "missing" || !g)
    return <><TopBar /><main className="wrap page"><p className="msg">This gadget isn&apos;t on the bench any more.</p><div><Link href="/" className="btn">Back to all gadgets</Link></div></main></>;

  const yt = g.video_url ? youtubeEmbed(g.video_url) : null;
  const vid = safeHttps(g.video_url);
  const canDelete = g.added_by === me || profile?.is_admin;
  const name = (uid: string) => (uid === me ? "You" : people[uid]?.name || "Someone");
  const dom = domainOf(g.source_url);
  const hasVideo = Boolean(yt || vid);
  // With a video, it sits above "Rate this gadget" so people watch before scoring; without one, the "add a video" prompt stays at the bottom.
  const videoSection = (
    <section>
      <div className="sec-h"><h2>Reference video</h2>{g.video_caption && <span className="sm mute">{g.video_caption}</span>}</div>
      {yt ? <iframe className="video" src={yt} title={g.video_caption || "Reference video"} allow="encrypted-media; picture-in-picture; fullscreen" allowFullScreen loading="lazy" />
        : vid && isVideoFile(vid) ? <video className="video" src={vid} controls preload="metadata" />
        : vid ? <a className="btn pri" href={vid} target="_blank" rel="noopener noreferrer">Watch reference video ↗</a>
        : <div className="empty" style={{ padding: 36 }}><p className="mute" style={{ margin: "0 0 12px" }}>No reference video yet.</p><button className="btn" onClick={() => setEditing(true)}>Add a video</button></div>}
    </section>
  );

  return (
    <>
      <TopBar />
      <main className="wrap page">
        <Link href="/" className="back">← All gadgets</Link>

        <div className="det">
          <div>
            <div className="gal" ref={gal} tabIndex={0} aria-label="Product photos"
              onScroll={(e) => setSlide(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}
              onKeyDown={(e) => { if (e.key === "ArrowLeft") go(Math.max(0, slide - 1)); if (e.key === "ArrowRight") go(Math.min(g.images.length - 1, slide + 1)); }}>
              {g.images.length ? g.images.map((u, i) => <div key={i}><Shot src={u} alt={`${g.name}, photo ${i + 1}`} /></div>) : <div><Shot /></div>}
            </div>
            {g.images.length > 1 && (
              <div className="dots">
                <button className="btn sm" onClick={() => go(Math.max(0, slide - 1))} aria-label="Previous photo">←</button>
                {g.images.map((_, i) => <button key={i} className={`d ${i === slide ? "on" : ""}`} onClick={() => go(i)} aria-label={`Photo ${i + 1}`} />)}
                <button className="btn sm" onClick={() => go(Math.min(g.images.length - 1, slide + 1))} aria-label="Next photo">→</button>
              </div>
            )}
          </div>

          <div className="side">
            <div>
              <div className="kicker mono">{[g.brand, g.category].filter(Boolean).join(" · ") || "Gadget"}</div>
              <h1>{g.name}</h1>
            </div>
            <div className="acts">
              {g.price && <span className="chip" style={{ background: "var(--dark)", color: "#fff", fontWeight: 700 }}>{g.price}</span>}
              {dom && <span className="chip mono">{dom}</span>}
              {g.added_by && <span className="sm mute">Added by {name(g.added_by)}</span>}
            </div>
            <div className="bigscore">
              <b className="mono">{fmt(avg?.overall)}</b>
              <small className="mono">/ 10 AVG · {ratings.length} RATING{ratings.length === 1 ? "" : "S"}</small>
            </div>
            <Meters s={avg} />
            {g.summary && <p style={{ margin: 0, color: "var(--ink2)" }}>{g.summary}</p>}
            <div className="acts">
              {safeHttps(g.source_url) && <a className="btn dark" href={g.source_url!} target="_blank" rel="noopener noreferrer">Product page ↗</a>}
              <button className="btn" onClick={() => setEditing(true)}>Edit details</button>
              {canDelete && (confirmDel
                ? <button className="btn danger" onClick={del}>Confirm delete</button>
                : <button className="btn danger" onClick={() => setConfirmDel(true)}>Delete</button>)}
            </div>
          </div>
        </div>

        {hasVideo && videoSection}

        <section className="panel" aria-labelledby="rate-h">
          <div className="sec-h">
            <h2 id="rate-h">{mineRow ? "Your rating" : "Rate this gadget"}</h2>
            <span className="pill you mono">You: {fmt(myAvg)}/10</span>
          </div>
          {tpMissing && <p className="msg" style={{ margin: "12px 0 0" }}>New criterion: <b>Talking Points</b>. You rated this before it existed. Set it below and press <b>Update my rating</b>.</p>}
          <div className="sliders">
            {CRITERIA.map(({ key, label, hint, color }) => (
              <div className="sl" key={key}>
                <div className="top-row">
                  <label htmlFor={`r-${key}`}><b>{label}</b>{key === "talking_points" && tpMissing && <span className="pill rate" style={{ marginLeft: 8 }}>New</span>}<div className="sm mute">{hint}</div></label>
                  <output htmlFor={`r-${key}`} style={{ color }}>{fmt(vals[key])}</output>
                </div>
                <input id={`r-${key}`} type="range" min={0} max={10} step={0.5} value={vals[key]}
                  style={{ "--c": color, "--p": `${vals[key] * 10}%` } as React.CSSProperties}
                  onChange={(e) => setVals({ ...vals, [key]: Number(e.target.value) })} />
                <div className="ticks mono"><span>0</span><span>5</span><span>10</span></div>
              </div>
            ))}
          </div>
          <div className="field">
            <label className="label" htmlFor="r-note">Note (optional)</label>
            <input id="r-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="One line on why you scored it this way" />
          </div>
          <div className="acts" style={{ marginTop: 16 }}>
            <button className="btn pri" onClick={saveRating} disabled={saving}>{saving ? "Saving…" : mineRow ? "Update my rating" : "Save my rating"}</button>
            {mineRow && <button className="btn ghost" onClick={clearRating}>Remove my rating</button>}
            <span className="sm mute" aria-live="polite">{msg}</span>
          </div>
        </section>

        <section>
          <div className="sec-h"><h2>Everyone&apos;s ratings</h2><span className="sm mute mono">{ratings.length} {ratings.length === 1 ? "PERSON" : "PEOPLE"}</span></div>
          {ratings.length ? (
            <div className="panel scroll" style={{ padding: "8px 16px" }}>
              <table>
                <thead><tr><th>Person</th>{CRITERIA.map((c) => <th key={c.key} style={{ color: c.color }}>{c.label}</th>)}<th>Avg</th></tr></thead>
                <tbody>
                  {ratings.map((r) => (
                    <tr key={r.user_id}>
                      <td>
                        <div className="person"><Avatar name={people[r.user_id]?.name} url={people[r.user_id]?.avatar_url} size={30} /><b>{name(r.user_id)}</b></div>
                        {r.note && <div className="sm mute" style={{ marginTop: 4, paddingLeft: 40 }}>“{r.note}”</div>}
                      </td>
                      {CRITERIA.map((c) => <td className="num" key={c.key}>{fmt(r[c.key])}</td>)}
                      <td className="num"><b>{fmt(ratingAvg(r))}</b></td>
                    </tr>
                  ))}
                </tbody>
                {avg && <tfoot><tr><td>Group average</td>{CRITERIA.map((c) => <td className="num" key={c.key}>{fmt(avg[c.key])}</td>)}<td className="num">{fmt(avg.overall)}</td></tr></tfoot>}
              </table>
            </div>
          ) : <div className="empty" style={{ padding: 36 }}><p className="mute" style={{ margin: 0 }}>Nobody has rated this yet. Be the first.</p></div>}
        </section>

        {g.features.length > 0 && (
          <section>
            <div className="sec-h"><h2>Key features & specs</h2></div>
            <ul className="featgrid">{g.features.map((f, i) => <li key={i}>{f}</li>)}</ul>
          </section>
        )}

        {!hasVideo && videoSection}

        <HistoryPanel gadgetId={g.id} refreshKey={g.updated_at} onRestored={reload} />
      </main>
      {editing && <GadgetModal key={g.updated_at} initial={g} editingId={g.id} onClose={() => { setEditing(false); reload(); }} />}
    </>
  );
}
