"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Avatar, useSession } from "@/components/session";
import { Legend, Meters, Shot, TopBar, domainOf } from "@/components/ui";
import { GadgetModal } from "@/components/GadgetForm";
import { RecentlyDeleted } from "@/components/History";
import { useCatalogue } from "@/lib/useCatalogue";
import { CRITERIA, fmt, gadgetVideos, type CriterionKey } from "@/lib/types";

type Sort = "new" | "overall" | "most" | CriterionKey | "unrated";

export default function Home() {
  const { session } = useSession();
  const me = session?.user.id;
  const { gadgets, scores, raters, mine, needsMore, people, ratingCount, loading, error } = useCatalogue(me);
  const [modal, setModal] = useState<null | { fetch?: string }>(null);
  const [quick, setQuick] = useState("");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<Sort>("new");

  // "/?add=1" (from other pages' Add button) opens the popup.
  useEffect(() => {
    if (new URLSearchParams(location.search).get("add")) {
      setModal({});
      history.replaceState(null, "", "/");
    }
  }, []);

  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    let l = gadgets.filter((g) => !t || [g.name, g.brand, g.category, ...g.features].join(" ").toLowerCase().includes(t));
    if (sort === "unrated") l = l.filter((g) => mine[g.id] == null);
    else if (sort === "most") l = [...l].sort((a, b) => (scores[b.id]?.rating_count ?? 0) - (scores[a.id]?.rating_count ?? 0));
    else if (sort !== "new") l = [...l].sort((a, b) => Number(scores[b.id]?.[sort] ?? -1) - Number(scores[a.id]?.[sort] ?? -1));
    return l;
  }, [gadgets, scores, mine, q, sort]);

  function quickExtract(e: React.FormEvent) {
    e.preventDefault();
    setModal({ fetch: quick.trim() || undefined });
    setQuick("");
  }

  return (
    <>
      <TopBar stats={{ gadgets: gadgets.length, ratings: ratingCount }} onAdd={() => setModal({})} />
      <main className="wrap">
        <section className="hero">
          <div>
            <h1>A shared bench for <em>six-axis</em> gadget ratings.</h1>
            <p>Paste any product link to pull in its images, specs and price. Score every gadget out of 10 on <b>Aesthetics</b>, <b>Visuals</b>, <b>Value for Money</b>, <b>TAM</b>, <b>Talking Points</b> and <b>Freshness</b>, attach reference videos, and see how everyone rated it.</p>
          </div>
          <form className="extractor" onSubmit={quickExtract}>
            <div className="sources mono"><b>Quick link extractor</b><span>Amazon · Flipkart · Croma · brand sites</span></div>
            <div className="row">
              <input type="url" value={quick} onChange={(e) => setQuick(e.target.value)} placeholder="https://store.example.com/product/…" aria-label="Product link" />
              <button className="btn dark">Extract details →</button>
            </div>
          </form>
        </section>

        <div className="tools">
          <Legend />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search gadgets, brands or features…" aria-label="Search" />
          <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort">
            <option value="new">Sort: Recently added</option>
            <option value="overall">Sort: Overall score</option>
            {CRITERIA.map((c) => <option key={c.key} value={c.key}>Sort: {c.label}</option>)}
            <option value="most">Sort: Most rated</option>
            <option value="unrated">Show: Not rated by me</option>
          </select>
        </div>

        {error && <p className="msg" role="alert" style={{ marginBottom: 18 }}>{error}</p>}

        <div className="grid">
          {loading && [0, 1, 2].map((i) => <div key={i} className="skel" />)}
          {!loading && !list.length && (
            <div className="empty">
              <h3>{gadgets.length ? (sort === "unrated" ? "You've rated everything 🎉" : "Nothing matches that search") : "The bench is empty"}</h3>
              <p className="mute" style={{ margin: "0 0 16px" }}>{gadgets.length ? "Try another search or sort." : "Add the first gadget from a product link."}</p>
              {!gadgets.length && <button className="btn pri" onClick={() => setModal({})}>+ Add gadget by link</button>}
            </div>
          )}
          {list.map((g) => {
            const s = scores[g.id];
            const who = raters[g.id] || [];
            const my = mine[g.id];
            const dom = domainOf(g.source_url);
            return (
              <Link key={g.id} href={`/g/${g.id}`} className="card">
                <div className="shot">
                  <Shot src={g.images[0]} alt={g.name} />
                  {dom && <span className="tag src mono">{dom}</span>}
                  {g.price && <span className="tag price">{g.price}</span>}
                  {gadgetVideos(g).length > 0 && <span className="tag vid mono"><i />{gadgetVideos(g).length} ref video{gadgetVideos(g).length === 1 ? "" : "s"}</span>}
                </div>
                <div className="cbody">
                  <div className="chead">
                    <div>
                      {g.brand && <div className="kicker mono">{g.brand}</div>}
                      <h3>{g.name}</h3>
                    </div>
                    <div className="avg"><b className="mono">{fmt(s?.overall)}</b><small className="mono">/ 10 AVG</small></div>
                  </div>
                  {g.features.length > 0 && (
                    <div className="feats">{g.features.slice(0, 2).map((x, i) => <span className="chip" key={i} title={x}>{x}</span>)}</div>
                  )}
                  <Meters s={s} />
                  <div className="cfoot">
                    <div className="people">
                      {who.length > 0 && (
                        <span className="stack">{who.slice(0, 4).map((u) => <Avatar key={u} name={people[u]?.name} url={people[u]?.avatar_url} size={28} />)}</span>
                      )}
                      {who.length ? `${who.length} ${who.length === 1 ? "person" : "people"}` : "No ratings yet"}
                    </div>
                    {my == null ? <span className="pill rate">Rate it →</span>
                      : needsMore[g.id] ? <span className="pill rate">+ Finish rating</span>
                      : <span className="pill you mono">You: {fmt(my)}/10</span>}
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
        {!loading && <RecentlyDeleted liveIds={gadgets.map((g) => g.id)} />}
      </main>
      {modal && <GadgetModal autoFetch={modal.fetch} onClose={() => setModal(null)} />}
    </>
  );
}
