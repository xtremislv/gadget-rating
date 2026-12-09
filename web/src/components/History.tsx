"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Avatar, useSession } from "./session";
import { actionVerb, describeChanges, timeAgo, type HistoryEntry } from "@/lib/history";
import { restoreFromHistory, useDeleted, useHistory } from "@/lib/useCatalogue";

/** "Edit history" on a gadget page: who changed what, with one-click undo. */
export function HistoryPanel({ gadgetId, refreshKey, onRestored }: { gadgetId: string; refreshKey?: string; onRestored: () => void }) {
  const { session } = useSession();
  const { entries, people, loading, reload } = useHistory(gadgetId, refreshKey);
  const [confirm, setConfirm] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const me = session?.user.id;
  const who = (id: string | null) => (!id ? "Someone" : id === me ? "You" : people[id]?.name || "Someone");

  async function undo(e: HistoryEntry) {
    setBusy(true); setMsg("");
    const err = await restoreFromHistory(e.id);
    setBusy(false); setConfirm(null);
    if (err) setMsg(err);
    else { setMsg("Done. The details are back to how they were before that edit."); reload(); onRestored(); }
  }

  return (
    <details className="panel history">
      <summary>
        <h2>Edit history</h2>
        <span className="sm mute mono">{loading ? "…" : `${entries.length} ${entries.length === 1 ? "CHANGE" : "CHANGES"}`}</span>
      </summary>
      {msg && <p className="msg" style={{ margin: "12px 0 0" }} role="status">{msg}</p>}
      {!loading && !entries.length && <p className="mute" style={{ margin: "12px 0 0" }}>No changes recorded yet. Edits made from now on will show up here.</p>}
      <ol className="hist">
        {entries.map((e) => (
          <li key={e.id}>
            <Avatar name={people[e.changed_by ?? ""]?.name} url={people[e.changed_by ?? ""]?.avatar_url} size={30} />
            <div className="hbody">
              <div><b>{who(e.changed_by)}</b> {actionVerb[e.action]} <span className="mute sm" title={new Date(e.changed_at).toLocaleString("en-IN")}>· {timeAgo(e.changed_at)}</span></div>
              <ul>{describeChanges(e).map((line, i) => <li key={i}>{line}</li>)}</ul>
            </div>
            {e.action === "update" && (confirm === e.id
              ? <span className="acts"><button className="btn sm pri" disabled={busy} onClick={() => undo(e)}>{busy ? "Undoing…" : "Confirm undo"}</button><button className="btn sm ghost" onClick={() => setConfirm(null)}>Cancel</button></span>
              : <button className="btn sm" onClick={() => setConfirm(e.id)}>Undo this edit</button>)}
          </li>
        ))}
      </ol>
    </details>
  );
}

/** Home page: gadgets deleted recently that you're allowed to bring back. */
export function RecentlyDeleted({ liveIds }: { liveIds: string[] }) {
  const { session, profile } = useSession();
  const router = useRouter();
  const { deleted, reload } = useDeleted(!!session, liveIds);
  const [msg, setMsg] = useState("");
  const mine = deleted.filter((d) => profile?.is_admin || d.old_data?.added_by === session?.user.id);
  if (!mine.length) return null;

  async function restore(e: HistoryEntry) {
    setMsg("");
    const err = await restoreFromHistory(e.id);
    if (err) { setMsg(err); return; }
    reload();
    router.push(`/g/${e.gadget_id}`);
  }

  return (
    <details className="panel history" style={{ marginBottom: 48 }}>
      <summary><h2>Recently deleted</h2><span className="sm mute mono">{mine.length} GADGET{mine.length === 1 ? "" : "S"}</span></summary>
      {msg && <p className="msg" role="alert" style={{ margin: "12px 0 0" }}>{msg}</p>}
      <ol className="hist">
        {mine.map((e) => {
          const n = Array.isArray(e.old_data?.ratings) ? e.old_data!.ratings!.length : 0;
          return (
            <li key={e.id}>
              <div className="hbody">
                <div><b>{e.old_data?.name || "Untitled gadget"}</b> <span className="mute sm">· deleted {timeAgo(e.changed_at)}{n ? ` · ${n} rating${n === 1 ? "" : "s"}` : ""}</span></div>
              </div>
              <button className="btn sm" onClick={() => restore(e)}>Restore</button>
            </li>
          );
        })}
      </ol>
    </details>
  );
}
