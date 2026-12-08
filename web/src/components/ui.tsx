"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase/client";
import { Avatar, useSession } from "./session";
import { CRITERIA, fmt, type Scores } from "@/lib/types";

export const PhoneIcon = ({ className = "ph" }: { className?: string }) => (
  <svg className={className} viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
    <rect x="16" y="5" width="32" height="54" rx="7" />
    <path d="M27 10h10" strokeLinecap="round" />
    <circle cx="32" cy="51" r="2.2" />
  </svg>
);

/** Product image that falls back to an icon if the shop blocks hot-linking. */
export function Shot({ src, alt = "" }: { src?: string; alt?: string }) {
  const [bad, setBad] = useState(false);
  if (!src || bad) return <PhoneIcon />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={alt} loading="lazy" referrerPolicy="no-referrer" onError={() => setBad(true)} />;
}

export function Meters({ s }: { s?: Partial<Scores> | Record<string, number> | null }) {
  return (
    <div className="meters">
      {CRITERIA.map(({ key, label, color }) => {
        const v = (s as Record<string, number | null> | null | undefined)?.[key];
        return (
          <div className="m" key={key}>
            <div><span>{label}</span><span>{fmt(v)}</span></div>
            <i className="bar"><b style={{ width: `${(Number(v) || 0) * 10}%`, background: color }} /></i>
          </div>
        );
      })}
    </div>
  );
}

export function Legend() {
  return (
    <div className="legend mono">
      {CRITERIA.map((c) => <span key={c.key}><i style={{ background: c.color }} />{c.label} /10</span>)}
    </div>
  );
}

export function TopBar({ stats, onAdd }: { stats?: { gadgets: number; ratings: number }; onAdd?: () => void }) {
  const { profile, session } = useSession();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const apk = process.env.NEXT_PUBLIC_APK_URL;
  const name = profile?.name || session?.user.email?.split("@")[0] || "You";

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, [open]);

  return (
    <header className="top">
      <div className="wrap">
        <Link href="/" className="brand" aria-label="Gadget Rating home">
          <span className="logo"><i /></span>
          <b>Gadget Rating</b>
          {stats && <span className="stat mono hide-md">{stats.gadgets} gadget{stats.gadgets === 1 ? "" : "s"} · {stats.ratings} rating{stats.ratings === 1 ? "" : "s"}</span>}
        </Link>
        {apk && /^https:\/\//.test(apk) && <a className="btn hide-md" href={apk} target="_blank" rel="noopener noreferrer">↓ Android app</a>}
        <div className="who" ref={ref}>
          <button onClick={() => setOpen(!open)} aria-expanded={open} aria-haspopup="menu">
            <Avatar name={name} url={profile?.avatar_url} size={34} />
            <span className="hide-sm" style={{ textAlign: "left" }}>
              <small className="mono">RATING AS</small>
              <strong>{name}</strong>
            </span>
            <span aria-hidden className="mute" style={{ fontSize: 11 }}>▾</span>
          </button>
          {open && (
            <div className="menu" role="menu">
              <div className="sm mute" style={{ padding: "8px 12px" }}>{session?.user.email}</div>
              {apk && /^https:\/\//.test(apk) && <a role="menuitem" href={apk} target="_blank" rel="noopener noreferrer">Download Android app</a>}
              <button role="menuitem" onClick={() => supabase().auth.signOut().then(() => router.replace("/login"))}>Sign out</button>
            </div>
          )}
        </div>
        {onAdd
          ? <button className="btn pri" onClick={onAdd} aria-label="Add gadget by link"><span aria-hidden>+</span><span className="hide-sm">Add gadget by link</span></button>
          : <Link className="btn pri" href="/?add=1" aria-label="Add gadget by link"><span aria-hidden>+</span><span className="hide-sm">Add gadget by link</span></Link>}
      </div>
    </header>
  );
}

/** Turns a YouTube link into an embeddable URL; null for anything else. */
export function youtubeEmbed(u: string): string | null {
  try {
    const x = new URL(u);
    let id = "";
    if (x.hostname === "youtu.be") id = x.pathname.slice(1);
    else if (x.hostname.endsWith("youtube.com")) {
      id = x.searchParams.get("v") || x.pathname.match(/\/(shorts|embed|live)\/([\w-]{6,})/)?.[2] || "";
    }
    return /^[\w-]{6,20}$/.test(id) ? `https://www.youtube-nocookie.com/embed/${id}` : null;
  } catch {
    return null;
  }
}
export const isVideoFile = (u: string) => /\.(mp4|webm|mov|m4v)(\?|$)/i.test(u);
export const safeHttps = (u?: string | null) => (u && /^https:\/\//i.test(u) ? u : "");
export const domainOf = (u?: string | null) => {
  try { return u ? new URL(u).hostname.replace(/^www\./, "") : ""; } catch { return ""; }
};
