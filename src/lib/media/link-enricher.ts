import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

export type SocialPlatform =
  | "instagram"
  | "youtube"
  | "tiktok"
  | "x"
  | "github"
  | "devpost"
  | "dorahacks"
  | "ethglobal"
  | "web";

export interface DownloadedPosterImage {
  buffer: Buffer;
  mimeType: string;
  fileName: string;
  sourceUrl: string;
}

export interface EnrichedLinkItem {
  originalUrl: string;
  canonicalUrl: string;
  platform: SocialPlatform;
  title?: string;
  author?: string;
  description?: string;
  imageUrl?: string;
  image?: DownloadedPosterImage;
  isPrivateBlocked?: boolean;
  error?: string;
}

export interface EnrichedLinkResult {
  links: EnrichedLinkItem[];
  contextText: string;
  images: DownloadedPosterImage[];
}

const MAX_URLS = 2;
const MAX_HTML_BYTES = 256 * 1024; // 256 KB
const MAX_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB
const MAX_REDIRECTS = 3;

const BROWSER_UA =
  "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36";

// Instagram serves full SSR embed/OpenGraph HTML (caption + poster image) to crawler UAs
// instead of the empty client-side JS shell returned to standard browser UAs.
const SOCIAL_CRAWLER_UA =
  "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)";

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "ip6-localhost",
  "ip6-loopback",
  "metadata.google.internal",
  "metadata",
]);

/**
 * Extracts up to 2 distinct http(s) URLs from raw text.
 */
export function extractUrlsFromText(rawText: string, maxUrls = MAX_URLS): string[] {
  if (!rawText) return [];
  const matches = rawText.match(/https?:\/\/[^\s<>"'`\])]+/gi) || [];
  const seen = new Set<string>();
  const out: string[] = [];

  for (const raw of matches) {
    // Strip common trailing punctuation from sentences
    const cleaned = raw.replace(/[.,;!?)\]}'"]+$/, "").trim();
    if (!cleaned) continue;
    try {
      const parsed = new URL(cleaned);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") continue;
      const key = parsed.toString();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(key);
      if (out.length >= maxUrls) break;
    } catch {
      // Ignore malformed URLs
    }
  }

  return out;
}

/**
 * Checks whether an IPv4 or IPv6 address is private, loopback, link-local, metadata, or reserved.
 */
function isPrivateOrReservedIP(rawIp: string): boolean {
  const ip = rawIp.trim().toLowerCase().replace(/^\[|\]$/g, "");
  const version = isIP(ip);
  if (version === 4) {
    const parts = ip.split(".").map((n) => Number(n));
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
      return true;
    }
    const [a, b] = parts;
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
    if (a === 127) return true; // Loopback 127.0.0.0/8
    if (a === 169 && b === 254) return true; // Link-local / Cloud metadata 169.254.0.0/16
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a === 192 && b === 0) return true; // 192.0.0.0/16 reserved/doc
    if (a === 198 && (b === 18 || b === 19)) return true; // Benchmark
    if (a >= 224) return true; // Multicast & reserved 224.0.0.0+
    return false;
  }

  if (version === 6) {
    // Strip zone index if present
    const clean = ip.split("%")[0];
    if (clean === "::" || clean === "::1") return true;

    // IPv4-mapped IPv6 (e.g. ::ffff:127.0.0.1 or ::ffff:7f00:1)
    if (clean.startsWith("::ffff:")) {
      const tail = clean.slice(7);
      if (isIP(tail) === 4) return isPrivateOrReservedIP(tail);
      const hexParts = tail.split(":");
      if (hexParts.length === 2) {
        const hi = parseInt(hexParts[0], 16);
        const lo = parseInt(hexParts[1], 16);
        if (!Number.isNaN(hi) && !Number.isNaN(lo)) {
          const v4 = `${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`;
          return isPrivateOrReservedIP(v4);
        }
      }
      return true;
    }

    // Unique local fc00::/7 (fc.. / fd..)
    if (clean.startsWith("fc") || clean.startsWith("fd")) return true;
    // Link-local fe80::/10 (fe8., fe9., fea., feb.)
    if (/^fe[89ab]/i.test(clean)) return true;
    // Multicast ff00::/8
    if (clean.startsWith("ff")) return true;
    // Unspecified / loopback long form 0:0:0:0:0:0:0:0 or :1
    if (/^(0+:){7}0*[01]$/.test(clean)) return true;
    return false;
  }

  return true;
}

/**
 * Strict SSRF validator: protocol check, hostname blocklist, IP literal check, and DNS lookup validation.
 */
export async function validateSafePublicUrl(rawUrl: string): Promise<URL | null> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return null;
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return null;
  }

  // Reject embedded credentials
  if (parsed.username || parsed.password) {
    return null;
  }

  const host = parsed.hostname.toLowerCase().replace(/\.$/, "").replace(/^\[|\]$/g, "");
  if (!host) return null;

  if (
    BLOCKED_HOSTNAMES.has(host) ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".home.arpa")
  ) {
    return null;
  }

  // Reject raw IP literals if private/reserved
  if (isIP(host) !== 0) {
    return isPrivateOrReservedIP(host) ? null : parsed;
  }

  // Require at least one dot for public hostnames
  if (!host.includes(".")) return null;

  // Verify DNS resolution does not point to private/loopback/metadata IPs
  try {
    const records = await Promise.race([
      lookup(host, { all: true, verbatim: true }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("dns-timeout")), 2500)
      ),
    ]);
    if (!records || records.length === 0) return null;
    for (const rec of records) {
      if (isPrivateOrReservedIP(rec.address)) {
        return null;
      }
    }
  } catch {
    return null;
  }

  return parsed;
}

/**
 * SSRF-safe fetch with manual redirect re-validation and strict timeout.
 */
async function safeFetch(
  initialUrl: string,
  options: {
    timeoutMs: number;
    headers?: Record<string, string>;
    maxRedirects?: number;
  }
): Promise<{ response: Response; finalUrl: string } | null> {
  let currentUrl = initialUrl;
  const maxRedirects = options.maxRedirects ?? MAX_REDIRECTS;
  const deadline = Date.now() + options.timeoutMs;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const safeUrl = await validateSafePublicUrl(currentUrl);
    if (!safeUrl) return null;

    const remaining = deadline - Date.now();
    if (remaining <= 150) return null;

    let res: Response;
    try {
      res = await fetch(safeUrl.toString(), {
        method: "GET",
        redirect: "manual",
        headers: {
          "User-Agent": BROWSER_UA,
          Accept: "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8",
          "Accept-Language": "id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7",
          ...options.headers,
        },
        signal: AbortSignal.timeout(remaining),
      });
    } catch {
      return null;
    }

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get("location");
      // Release body stream cleanly before following redirect
      res.body?.cancel().catch(() => {});
      if (!location) return { response: res, finalUrl: safeUrl.toString() };
      try {
        currentUrl = new URL(location, safeUrl).toString();
      } catch {
        return null;
      }
      continue;
    }

    return { response: res, finalUrl: safeUrl.toString() };
  }

  return null;
}

async function readTextLimited(res: Response, maxBytes: number): Promise<string> {
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (total < maxBytes) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      const remaining = maxBytes - total;
      if (value.byteLength > remaining) {
        chunks.push(value.subarray(0, remaining));
        total += remaining;
        await reader.cancel().catch(() => {});
        break;
      }
      chunks.push(value);
      total += value.byteLength;
    }
  } catch {
    // Return partial HTML collected so far
  }

  return Buffer.concat(chunks).toString("utf-8");
}

async function readBufferLimited(
  res: Response,
  maxBytes: number
): Promise<Buffer | null> {
  const contentLength = Number(res.headers.get("content-length") || "0");
  if (contentLength > maxBytes) {
    res.body?.cancel().catch(() => {});
    return null;
  }

  if (!res.body) return null;
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        return null;
      }
      chunks.push(value);
    }
  } catch {
    return null;
  }

  return total > 0 ? Buffer.concat(chunks) : null;
}

export function detectPlatform(url: URL): SocialPlatform {
  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  if (host === "instagram.com" || host.endsWith(".instagram.com") || host === "instagr.am") {
    return "instagram";
  }
  if (host === "youtube.com" || host.endsWith(".youtube.com") || host === "youtu.be") {
    return "youtube";
  }
  if (host === "tiktok.com" || host.endsWith(".tiktok.com")) {
    return "tiktok";
  }
  if (host === "x.com" || host === "twitter.com" || host.endsWith(".twitter.com")) {
    return "x";
  }
  if (host === "github.com" || host.endsWith(".github.com")) {
    return "github";
  }
  if (host === "devpost.com" || host.endsWith(".devpost.com")) {
    return "devpost";
  }
  if (host === "dorahacks.io" || host.endsWith(".dorahacks.io")) {
    return "dorahacks";
  }
  if (host === "ethglobal.com" || host.endsWith(".ethglobal.com")) {
    return "ethglobal";
  }
  return "web";
}

export function decodeHtmlEntities(input: string): string {
  if (!input) return "";
  return input
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const cp = parseInt(hex, 16);
      try {
        return Number.isFinite(cp) ? String.fromCodePoint(cp) : "";
      } catch {
        return "";
      }
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const cp = parseInt(dec, 10);
      try {
        return Number.isFinite(cp) ? String.fromCodePoint(cp) : "";
      } catch {
        return "";
      }
    })
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#39;/g, "'")
    .replace(/&nbsp;/g, " ");
}

function stripHtmlTags(html: string): string {
  return decodeHtmlEntities(
    html
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/p>/gi, "\n")
      .replace(/<[^>]+>/g, " ")
  )
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

function extractMetaContent(html: string, key: string): string | undefined {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const patterns = [
    new RegExp(
      `<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']*)["'][^>]*>`,
      "i"
    ),
    new RegExp(
      `<meta[^>]+content=["']([^"']*)["'][^>]+(?:property|name)=["']${escaped}["'][^>]*>`,
      "i"
    ),
  ];
  for (const re of patterns) {
    const match = html.match(re);
    if (match?.[1]) {
      const val = decodeHtmlEntities(match[1]).trim();
      if (val) return val;
    }
  }
  return undefined;
}

function extractHtmlTitle(html: string): string | undefined {
  const match = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (!match?.[1]) return undefined;
  const cleaned = decodeHtmlEntities(match[1]).replace(/\s+/g, " ").trim();
  return cleaned || undefined;
}

function parseInstagramPath(url: URL): { type: "p" | "reel" | "tv"; code: string } | null {
  const m = url.pathname.match(/\/(p|reel|reels|tv)\/([A-Za-z0-9_-]+)/i);
  if (!m) return null;
  const rawType = m[1].toLowerCase();
  const type = rawType === "reels" ? "reel" : (rawType as "p" | "reel" | "tv");
  return { type, code: m[2] };
}

async function downloadPosterImage(
  imageUrl: string,
  platform: SocialPlatform
): Promise<DownloadedPosterImage | undefined> {
  const fetched = await safeFetch(imageUrl, {
    timeoutMs: 5500,
    headers: {
      Accept: "image/avif,image/webp,image/jpeg,image/png,*/*;q=0.8",
    },
  });
  if (!fetched || !fetched.response.ok) {
    fetched?.response.body?.cancel().catch(() => {});
    return undefined;
  }

  const rawContentType = (fetched.response.headers.get("content-type") || "")
    .split(";")[0]
    .trim()
    .toLowerCase();

  if (!rawContentType.startsWith("image/")) {
    fetched.response.body?.cancel().catch(() => {});
    return undefined;
  }

  const buffer = await readBufferLimited(fetched.response, MAX_IMAGE_BYTES);
  if (!buffer || buffer.byteLength < 256) return undefined;

  const ext = rawContentType.includes("png")
    ? "png"
    : rawContentType.includes("webp")
      ? "webp"
      : "jpg";

  return {
    buffer,
    mimeType: rawContentType,
    fileName: `${platform}-poster-${Date.now()}.${ext}`,
    sourceUrl: imageUrl,
  };
}

async function enrichInstagramUrl(
  originalUrl: string,
  parsedUrl: URL
): Promise<EnrichedLinkItem> {
  let igTarget = parseInstagramPath(parsedUrl);

  // Resolve Instagram Android/iOS /share/... short links to canonical /p/ or /reel/
  if (!igTarget && parsedUrl.pathname.startsWith("/share/")) {
    const resolved = await safeFetch(originalUrl, { timeoutMs: 4000 });
    if (resolved) {
      resolved.response.body?.cancel().catch(() => {});
      try {
        igTarget = parseInstagramPath(new URL(resolved.finalUrl));
      } catch {
        // ignore
      }
    }
  }

  if (!igTarget) {
    return {
      originalUrl,
      canonicalUrl: originalUrl,
      platform: "instagram",
      isPrivateBlocked: true,
    };
  }

  const canonicalUrl = `https://www.instagram.com/${igTarget.type}/${igTarget.code}/`;
  const embedUrl = `https://www.instagram.com/${igTarget.type}/${igTarget.code}/embed/captioned/`;

  const igHeaders = {
    "User-Agent": SOCIAL_CRAWLER_UA,
    Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9,id;q=0.8",
  };

  let html = "";
  const fetched = await safeFetch(embedUrl, {
    timeoutMs: 5500,
    headers: igHeaders,
  });

  if (fetched?.response.ok) {
    html = await readTextLimited(fetched.response, MAX_HTML_BYTES);
  } else {
    fetched?.response.body?.cancel().catch(() => {});
  }

  // Extract author handle
  const usernameMatch =
    html.match(/class="[^"]*UsernameText[^"]*"[^>]*>([^<]+)</i) ||
    html.match(/class="[^"]*CaptionUsername[^"]*"[^>]*>([^<]+)</i);
  let author = usernameMatch?.[1]
    ? decodeHtmlEntities(usernameMatch[1]).trim()
    : undefined;
  if (author && !author.startsWith("@")) {
    author = `@${author}`;
  }

  // Extract full caption from Caption div, excluding comments and username anchor
  let description: string | undefined;
  const captionStartIdx = html.search(/<div[^>]+class="[^"]*\bCaption\b[^"]*"[^>]*>/i);
  if (captionStartIdx >= 0) {
    const slice = html.slice(captionStartIdx, captionStartIdx + 12000);
    const openEnd = slice.indexOf(">");
    if (openEnd >= 0) {
      let inner = slice.slice(openEnd + 1);
      // Cut cleanly before comments / social proof / closing caption container
      const cutMarkers = [
        /<div[^>]+class="[^"]*CaptionComments/i,
        /<div[^>]+class="[^"]*SocialProof/i,
        /<div[^>]+class="[^"]*HoverCard/i,
        /<\/div>/i,
      ];
      let earliest = inner.length;
      for (const marker of cutMarkers) {
        const idx = inner.search(marker);
        if (idx >= 0 && idx < earliest) earliest = idx;
      }
      inner = inner.slice(0, earliest);
      inner = inner.replace(
        /<a[^>]+class="[^"]*CaptionUsername[^"]*"[^>]*>[\s\S]*?<\/a>/gi,
        ""
      );
      const cleaned = stripHtmlTags(inner);
      if (cleaned) {
        description = cleaned.slice(0, 3000);
      }
    }
  }

  if (!description) {
    description =
      extractMetaContent(html, "og:description") ||
      extractMetaContent(html, "description");
  }

  // Extract poster/media image URL
  const mediaImgMatch =
    html.match(
      /<img[^>]+class="[^"]*EmbeddedMediaImage[^"]*"[^>]+src="([^"]+)"/i
    ) ||
    html.match(
      /<img[^>]+src="([^"]+)"[^>]+class="[^"]*EmbeddedMediaImage[^"]*"/i
    ) ||
    html.match(
      /class="[^"]*Content[^"]*"[\s\S]{0,1800}?<img[^>]+src="([^"]+)"/i
    );

  let imageUrl = mediaImgMatch?.[1]
    ? decodeHtmlEntities(mediaImgMatch[1]).trim()
    : extractMetaContent(html, "og:image");

  let ogTitle = extractMetaContent(html, "og:title");

  // Fallback to canonical Instagram page OpenGraph metadata if embed missed caption or image
  if (!description || !imageUrl) {
    const pageFetched = await safeFetch(canonicalUrl, {
      timeoutMs: 5000,
      headers: igHeaders,
    });
    if (pageFetched?.response.ok) {
      const pageHtml = await readTextLimited(pageFetched.response, MAX_HTML_BYTES);
      if (!ogTitle) ogTitle = extractMetaContent(pageHtml, "og:title");
      if (!description) {
        description =
          extractMetaContent(pageHtml, "og:description") ||
          extractMetaContent(pageHtml, "description");
      }
      if (!imageUrl) {
        imageUrl = extractMetaContent(pageHtml, "og:image");
      }
      if (!author && description) {
        const descHandle = description.match(/\s-\s([A-Za-z0-9._]+)\s+on\s+/i);
        if (descHandle?.[1]) author = `@${descHandle[1]}`;
      }
    } else {
      pageFetched?.response.body?.cancel().catch(() => {});
    }
  }

  if (imageUrl && imageUrl.startsWith("/")) {
    imageUrl = `https://www.instagram.com${imageUrl}`;
  }

  if (!author && ogTitle) {
    const handleFromTitle = ogTitle.match(/@([A-Za-z0-9._]+)/);
    if (handleFromTitle?.[1]) author = `@${handleFromTitle[1]}`;
  }

  const looksBlocked =
    !description &&
    !imageUrl &&
    (!author ||
      /page not found|post is unavailable|watch on instagram|log in/i.test(html));

  if (looksBlocked) {
    return {
      originalUrl,
      canonicalUrl,
      platform: "instagram",
      author,
      isPrivateBlocked: true,
    };
  }

  const image = imageUrl
    ? await downloadPosterImage(imageUrl, "instagram")
    : undefined;

  return {
    originalUrl,
    canonicalUrl,
    platform: "instagram",
    title: ogTitle || (author ? `Post Instagram ${author}` : undefined),
    author,
    description,
    imageUrl,
    image,
    isPrivateBlocked: false,
  };
}

async function enrichYouTubeUrl(
  originalUrl: string,
  parsedUrl: URL
): Promise<EnrichedLinkItem> {
  const canonicalUrl = parsedUrl.toString();
  const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(
    canonicalUrl
  )}&format=json`;

  const fetched = await safeFetch(oembedUrl, {
    timeoutMs: 4500,
    headers: { Accept: "application/json" },
  });

  if (!fetched || !fetched.response.ok) {
    fetched?.response.body?.cancel().catch(() => {});
    return {
      originalUrl,
      canonicalUrl,
      platform: "youtube",
    };
  }

  try {
    const raw = await readTextLimited(fetched.response, 32 * 1024);
    const data = JSON.parse(raw) as {
      title?: string;
      author_name?: string;
      thumbnail_url?: string;
    };
    const imageUrl = data.thumbnail_url?.trim();
    const image = imageUrl
      ? await downloadPosterImage(imageUrl, "youtube")
      : undefined;

    return {
      originalUrl,
      canonicalUrl,
      platform: "youtube",
      title: data.title?.trim(),
      author: data.author_name?.trim(),
      imageUrl,
      image,
    };
  } catch {
    return {
      originalUrl,
      canonicalUrl,
      platform: "youtube",
    };
  }
}

async function enrichGenericWebUrl(
  originalUrl: string,
  platform: SocialPlatform
): Promise<EnrichedLinkItem> {
  const fetched = await safeFetch(originalUrl, { timeoutMs: 5000 });
  if (!fetched || !fetched.response.ok) {
    fetched?.response.body?.cancel().catch(() => {});
    return {
      originalUrl,
      canonicalUrl: originalUrl,
      platform,
    };
  }

  const contentType = (fetched.response.headers.get("content-type") || "").toLowerCase();
  // If user pasted a direct image URL, download it directly for OCR!
  if (contentType.startsWith("image/")) {
    const buffer = await readBufferLimited(fetched.response, MAX_IMAGE_BYTES);
    if (buffer && buffer.byteLength >= 256) {
      const mime = contentType.split(";")[0].trim();
      const ext = mime.includes("png") ? "png" : mime.includes("webp") ? "webp" : "jpg";
      const image: DownloadedPosterImage = {
        buffer,
        mimeType: mime,
        fileName: `${platform}-image-${Date.now()}.${ext}`,
        sourceUrl: fetched.finalUrl,
      };
      return {
        originalUrl,
        canonicalUrl: fetched.finalUrl,
        platform,
        imageUrl: fetched.finalUrl,
        image,
      };
    }
    return { originalUrl, canonicalUrl: fetched.finalUrl, platform };
  }

  if (!contentType.includes("text/html") && !contentType.includes("application/xhtml")) {
    fetched.response.body?.cancel().catch(() => {});
    return {
      originalUrl,
      canonicalUrl: fetched.finalUrl,
      platform,
    };
  }

  const html = await readTextLimited(fetched.response, MAX_HTML_BYTES);
  const title =
    extractMetaContent(html, "og:title") ||
    extractMetaContent(html, "twitter:title") ||
    extractHtmlTitle(html);
  const description =
    extractMetaContent(html, "og:description") ||
    extractMetaContent(html, "description") ||
    extractMetaContent(html, "twitter:description");
  const author =
    extractMetaContent(html, "author") ||
    extractMetaContent(html, "twitter:creator") ||
    extractMetaContent(html, "og:site_name");

  let imageUrl =
    extractMetaContent(html, "og:image") ||
    extractMetaContent(html, "twitter:image");

  if (imageUrl) {
    try {
      imageUrl = new URL(imageUrl, fetched.finalUrl).toString();
    } catch {
      imageUrl = undefined;
    }
  }

  const image = imageUrl
    ? await downloadPosterImage(imageUrl, platform)
    : undefined;

  return {
    originalUrl,
    canonicalUrl: fetched.finalUrl,
    platform,
    title: title?.slice(0, 300),
    author: author?.slice(0, 120),
    description: description?.slice(0, 1800),
    imageUrl,
    image,
  };
}

async function enrichSingleUrl(urlStr: string): Promise<EnrichedLinkItem> {
  const safeUrl = await validateSafePublicUrl(urlStr);
  if (!safeUrl) {
    return {
      originalUrl: urlStr,
      canonicalUrl: urlStr,
      platform: "web",
      error: "URL diblokir oleh filter keamanan SSRF",
    };
  }

  const platform = detectPlatform(safeUrl);
  try {
    if (platform === "instagram") {
      return await enrichInstagramUrl(urlStr, safeUrl);
    }
    if (platform === "youtube") {
      return await enrichYouTubeUrl(urlStr, safeUrl);
    }
    return await enrichGenericWebUrl(urlStr, platform);
  } catch (err) {
    return {
      originalUrl: urlStr,
      canonicalUrl: safeUrl.toString(),
      platform,
      error: err instanceof Error ? err.message : "Gagal membaca link",
    };
  }
}

/**
 * Formats enriched link metadata into a crisp structured context block for Gemini triage.
 */
export function formatEnrichedContext(links: EnrichedLinkItem[]): string {
  if (!links || links.length === 0) return "";

  const blocks = links.map((link, idx) => {
    const lines: string[] = [
      `[Link #${idx + 1}]`,
      `URL: ${link.canonicalUrl}`,
      `Platform: ${link.platform}`,
    ];
    if (link.author) lines.push(`Author/Akun: ${link.author}`);
    if (link.title) lines.push(`Judul Halaman: ${link.title}`);
    if (link.description) lines.push(`Caption/Deskripsi:\n${link.description}`);
    if (link.image) {
      lines.push(
        `Poster/Thumbnail: Terlampir sebagai lampiran gambar untuk OCR (baca semua teks, tanggal, deadline, hadiah, link daftar pada poster!).`
      );
    }
    if (link.isPrivateBlocked) {
      lines.push(
        `Catatan: Post akun privat atau diblokir platform — caption tidak tersedia otomatis, tetap simpan canonical URL dan konteks teks pengguna.`
      );
    }
    return lines.join("\n");
  });

  return `[KONTEKS LINK OTOMATIS]\n${blocks.join("\n\n")}`;
}

/**
 * Extracts up to 2 public URLs from rawText, enriches metadata & downloads poster images safely.
 * Never throws so capture & webhook pipelines remain resilient.
 */
export async function enrichLinksFromText(rawText: string): Promise<EnrichedLinkResult> {
  const urls = extractUrlsFromText(rawText, MAX_URLS);
  if (urls.length === 0) {
    return { links: [], contextText: "", images: [] };
  }

  const links = await Promise.all(urls.map((u) => enrichSingleUrl(u)));
  const images = links
    .map((l) => l.image)
    .filter((img): img is DownloadedPosterImage => Boolean(img));
  const contextText = formatEnrichedContext(links);

  return { links, contextText, images };
}
