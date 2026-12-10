"use client";
import { useState } from "react";
import type { VideoRef } from "@/lib/types";
import { domainOf, isVideoFile, safeHttps, youtubeEmbed } from "./ui";

const ytId = (u: string) => youtubeEmbed(u)?.split("/embed/")[1] ?? null;

function Thumb({ v }: { v: VideoRef }) {
  const [bad, setBad] = useState(false);
  const id = ytId(v.url);
  if (id && !bad)
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={`https://i.ytimg.com/vi/${id}/mqdefault.jpg`} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBad(true)} />;
  return <span className="vthumb-ph mono">{id ? "▶ YOUTUBE" : isVideoFile(v.url) ? "▶ CLIP" : domainOf(v.url) || "LINK"}</span>;
}

/** One big player for the selected video, with the others as a clickable strip below. */
export function VideoGallery({ videos }: { videos: VideoRef[] }) {
  const [i, setI] = useState(0);
  const sel = videos[Math.min(i, videos.length - 1)];
  if (!sel) return null;
  const yt = youtubeEmbed(sel.url);
  const url = safeHttps(sel.url);

  return (
    <div className="vgal">
      {yt ? <iframe key={yt} className="video" src={yt} title={sel.caption || `Reference video ${i + 1}`} allow="encrypted-media; picture-in-picture; fullscreen" allowFullScreen loading="lazy" />
        : url && isVideoFile(url) ? <video key={url} className="video" src={url} controls preload="metadata" />
        : url ? (
          <a className="video vlink" href={url} target="_blank" rel="noopener noreferrer">
            <span className="btn pri">Watch on {domainOf(url) || "site"} ↗</span>
          </a>
        ) : null}
      {sel.caption && <p className="vcap">{sel.caption}</p>}

      {videos.length > 1 && (
        <div className="vstrip" role="list" aria-label="Reference videos">
          {videos.map((v, j) => (
            <button key={v.url + j} role="listitem" className={`vitem ${j === i ? "on" : ""}`} onClick={() => setI(j)} aria-current={j === i}>
              <span className="vthumb"><Thumb v={v} /><span className="vnum mono">{j + 1}</span></span>
              <span className="vtitle">{v.caption || domainOf(v.url) || `Video ${j + 1}`}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
