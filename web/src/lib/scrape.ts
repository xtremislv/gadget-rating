import * as cheerio from "cheerio";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import type { ImportResult } from "./types";

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

/* ---------- safety: never fetch private / internal addresses ---------- */
function privateIp(ip: string) {
  if (isIP(ip) === 6) {
    const v = ip.toLowerCase();
    if (v.startsWith("::ffff:")) return privateIp(v.slice(7));
    return v === "::1" || v === "::" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe80");
  }
  const [a, b] = ip.split(".").map(Number);
  return (
    a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127) || a >= 224
  );
}
async function assertPublic(u: URL) {
  if (!/^https?:$/.test(u.protocol)) throw new Error("Only http(s) links are supported");
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) throw new Error("Blocked host");
  const addrs = isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
  if (!addrs.length || addrs.some((a) => privateIp(a.address))) throw new Error("Blocked host");
}

async function fetchPage(raw: string): Promise<{ html: string; finalUrl: string }> {
  let url = new URL(raw);
  for (let hop = 0; hop < 5; hop++) {
    await assertPublic(url);
    const res = await fetch(url, {
      redirect: "manual",
      signal: AbortSignal.timeout(12000),
      headers: {
        "user-agent": UA,
        accept: "text/html,application/xhtml+xml",
        "accept-language": "en-IN,en;q=0.9",
      },
    });
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      url = new URL(res.headers.get("location")!, url);
      continue;
    }
    if (!res.ok) throw new Error(`The site answered ${res.status}`);
    const reader = res.body?.getReader();
    if (!reader) throw new Error("Empty page");
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 4_000_000) { await reader.cancel(); break; }
      chunks.push(value);
    }
    return { html: Buffer.concat(chunks).toString("utf8"), finalUrl: url.toString() };
  }
  throw new Error("Too many redirects");
}

/* ---------- extraction ---------- */
const clean = (s: unknown, max = 300) =>
  typeof s === "string" ? s.replace(/\s+/g, " ").trim().slice(0, max) : "";

function abs(u: string, base: string) {
  if (!u || !u.trim()) return "";
  try {
    const x = new URL(u, base);
    return x.protocol === "https:" || x.protocol === "http:" ? x.toString().replace(/^http:/, "https:") : "";
  } catch {
    return "";
  }
}

const CURRENCY: Record<string, string> = { INR: "₹", USD: "$", EUR: "€", GBP: "£", JPY: "¥" };
function money(amount: unknown, cur: unknown) {
  const a = clean(String(amount ?? ""));
  if (!a) return "";
  const n = Number(a.replace(/,/g, ""));
  const sym = CURRENCY[String(cur || "").toUpperCase()] ?? (cur ? `${cur} ` : "");
  return isFinite(n) ? `${sym}${n.toLocaleString(cur === "INR" ? "en-IN" : "en-US")}` : `${sym}${a}`;
}

type Json = Record<string, unknown>;
function findProduct(node: unknown): Json | null {
  if (!node || typeof node !== "object") return null;
  if (Array.isArray(node)) {
    for (const n of node) { const p = findProduct(n); if (p) return p; }
    return null;
  }
  const o = node as Json;
  const t = o["@type"];
  if (t === "Product" || (Array.isArray(t) && t.includes("Product"))) return o;
  if (o["@graph"]) return findProduct(o["@graph"]);
  return null;
}

export async function extractProduct(link: string): Promise<ImportResult> {
  const { html, finalUrl } = await fetchPage(link);
  return parseProduct(html, finalUrl);
}

export function parseProduct(html: string, finalUrl: string): ImportResult {
  const $ = cheerio.load(html);
  const meta = (k: string) =>
    clean($(`meta[property="${k}"]`).attr("content") || $(`meta[name="${k}"]`).attr("content") || "", 1000);

  // JSON-LD Product (most shops: Flipkart, Croma, brand stores, Shopify…)
  let product: Json | null = null;
  $('script[type="application/ld+json"]').each((_, el) => {
    if (product) return;
    try { product = findProduct(JSON.parse($(el).contents().text())); } catch { /* skip */ }
  });
  const p = (product ?? {}) as Json;
  const offers = (Array.isArray(p.offers) ? p.offers[0] : p.offers) as Json | undefined;
  const brandRaw = p.brand as Json | string | undefined;

  let name = clean(p.name) || clean($("#productTitle").text()) || meta("og:title") || clean($("title").text());
  name = name.replace(/\s*[:|–-]\s*(Amazon\.in|Amazon\.com|Flipkart\.com|Buy.*)$/i, "").slice(0, 200);
  const brand =
    clean(typeof brandRaw === "string" ? brandRaw : brandRaw?.name) ||
    meta("product:brand") ||
    clean($("#bylineInfo").text()).replace(/^(Visit the|Brand:)\s*/i, "").replace(/\s*Store$/i, "");
  const price =
    money(offers?.price ?? (offers as Json | undefined)?.lowPrice, offers?.priceCurrency) ||
    money(meta("product:price:amount") || meta("og:price:amount"), meta("product:price:currency") || meta("og:price:currency")) ||
    clean($(".a-price .a-offscreen").first().text() || $("#corePrice_feature_div .a-offscreen").first().text(), 40);
  const summary = clean(p.description, 400) || meta("og:description") || meta("description");
  const category = clean(p.category, 80) ||
    clean($("#wayfinding-breadcrumbs_feature_div li").last().text(), 80);

  // Features: Amazon bullets → spec tables → description sentences
  let features: string[] = [];
  $("#feature-bullets li, #feature-bullets-btf li").each((_, li) => {
    const t = clean($(li).text(), 220);
    if (t && !/^make sure this fits/i.test(t)) features.push(t);
  });
  if (!features.length && Array.isArray(p.additionalProperty)) {
    features = (p.additionalProperty as Json[])
      .map((x) => [clean(x.name, 60), clean(String(x.value ?? ""), 120)].filter(Boolean).join(": "))
      .filter(Boolean);
  }
  if (!features.length) {
    $("table tr").slice(0, 60).each((_, tr) => {
      const c = $(tr).find("th,td");
      if (c.length === 2) {
        const k = clean($(c[0]).text(), 50), v = clean($(c[1]).text(), 120);
        if (k && v && k.length < 40) features.push(`${k}: ${v}`);
      }
    });
  }
  if (!features.length && summary) {
    features = summary.split(/(?<=[.!?])\s+|\s*[|•]\s*/).map((s) => clean(s, 200)).filter((s) => s.length > 3);
  }
  features = [...new Set(features)].slice(0, 12);

  // Images: JSON-LD → Amazon dynamic image → og:image
  const imgs: string[] = [];
  const add = (u: unknown) => {
    const a = typeof u === "string" ? abs(u, finalUrl) : u && typeof u === "object" ? abs(String((u as Json).url ?? ""), finalUrl) : "";
    if (a && !imgs.includes(a)) imgs.push(a);
  };
  (Array.isArray(p.image) ? p.image : [p.image]).forEach(add);
  const dyn = $("#landingImage").attr("data-a-dynamic-image") || $("#imgBlkFront").attr("data-a-dynamic-image");
  if (dyn) {
    try {
      const entries = Object.entries(JSON.parse(dyn) as Record<string, number[]>).sort((a, b) => b[1][0] - a[1][0]);
      if (entries[0]) add(entries[0][0]);
    } catch { /* skip */ }
  }
  $("#altImages img").each((_, im) => {
    const s = $(im).attr("src") || "";
    if (/media-amazon|images-amazon/.test(s) && !/play-button|sprite/.test(s)) add(s.replace(/\._[^.]+_\./, "."));
  });
  add(meta("og:image"));
  add(meta("twitter:image"));

  return {
    name,
    brand,
    category,
    price,
    summary,
    features,
    images: imgs.slice(0, 8),
    source_url: finalUrl,
    partial: !name || (!price && !features.length),
  };
}
