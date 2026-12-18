import * as cheerio from "cheerio";
import TurndownService from "turndown";
export interface CrawlResult {
  url: string;
  domain: string;
  title: string;
  description: string;
  markdown: string;
  wordCount: number;
  readingTimeMinutes: number;
  linksCount: number;
  links: Array<{ text: string; href: string }>;
}

const MAX_HTML_BYTES = 2 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 12_000;

const BLOCKED_HOSTS = new Set([
  "localhost",
  "127.0.0.1",
  "0.0.0.0",
  "::1",
  "169.254.169.254",
  "metadata.google.internal",
]);

function isPrivateIpv4(hostname: string): boolean {
  const parts = hostname.split(".").map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return false;
  }
  const [a, b] = parts;
  return (
    a === 10 ||
    a === 127 ||
    a === 0 ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 169 && b === 254)
  );
}

export function validatePublicUrl(rawUrl: string): URL {
  const trimmed = rawUrl.trim();
  const normalized = trimmed.includes("://")
    ? trimmed
    : `https://${trimmed}`;

  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    throw new Error("Invalid URL format. Please enter a valid http or https URL.");
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Only http:// and https:// URLs are supported.");
  }

  const host = parsed.hostname.toLowerCase();
  if (
    BLOCKED_HOSTS.has(host) ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    isPrivateIpv4(host)
  ) {
    throw new Error("Private or local network URLs are not allowed.");
  }

  return parsed;
}

export function htmlToCleanMarkdown(
  html: string,
  sourceUrl: string
): Omit<CrawlResult, "url" | "domain"> {
  const $ = cheerio.load(html);

  const title =
    $("meta[property='og:title']").attr("content")?.trim() ||
    $("title").first().text().trim() ||
    new URL(sourceUrl).hostname;

  const description =
    $("meta[name='description']").attr("content")?.trim() ||
    $("meta[property='og:description']").attr("content")?.trim() ||
    "";

  const uniqueLinks = new Set<string>();
  const links: Array<{ text: string; href: string }> = [];
  $("a[href]").each((_, el) => {
    const href = $(el).attr("href")?.trim();
    if (href && !href.startsWith("#") && !href.startsWith("javascript:")) {
      if (!uniqueLinks.has(href)) {
        uniqueLinks.add(href);
        if (links.length < 25) {
          links.push({
            text: $(el).text().trim() || href,
            href,
          });
        }
      }
    }
  });

  $(
    "script, style, noscript, iframe, svg, canvas, template, nav, footer, aside, [role='banner'], [role='navigation'], [aria-hidden='true']"
  ).remove();

  const mainEl = $("main").first();
  const articleEl = $("article").first();
  let contentHtml = "";

  if (mainEl.length && mainEl.text().trim().length > 200) {
    contentHtml = mainEl.html() ?? "";
  } else if (articleEl.length && articleEl.text().trim().length > 200) {
    contentHtml = articleEl.html() ?? "";
  } else {
    contentHtml = $("body").html() ?? $.html();
  }

  const turndown = new TurndownService({
    headingStyle: "atx",
    codeBlockStyle: "fenced",
    bulletListMarker: "-",
  });

  turndown.remove(["script", "style", "noscript"]);

  const rawMarkdown = turndown.turndown(contentHtml);
  const markdown = rawMarkdown.replace(/\n{3,}/g, "\n\n").trim();

  const words = markdown ? markdown.split(/\s+/).filter(Boolean).length : 0;
  const readingTimeMinutes = Math.max(1, Math.ceil(words / 200));

  return {
    title,
    description,
    markdown,
    wordCount: words,
    readingTimeMinutes,
    linksCount: uniqueLinks.size,
    links,
  };
}

export async function crawlUrl(rawUrl: string): Promise<CrawlResult> {
  const parsed = validatePublicUrl(rawUrl);

  const response = await fetch(parsed.toString(), {
    method: "GET",
    headers: {
      "User-Agent":
        "CrawlIQBot/1.0 (+https://github.com/crawliq; research-crawler)",
      Accept: "text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8",
    },
    redirect: "follow",
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(
      `Failed to fetch URL (HTTP ${response.status} ${response.statusText}).`
    );
  }

  const contentType = response.headers.get("content-type") ?? "";
  if (
    !contentType.includes("text/html") &&
    !contentType.includes("application/xhtml+xml") &&
    !contentType.includes("text/plain")
  ) {
    throw new Error(
      `Unsupported content type "${contentType || "unknown"}". CrawlIQ supports HTML and plain text pages.`
    );
  }

  const buffer = await response.arrayBuffer();
  if (buffer.byteLength > MAX_HTML_BYTES) {
    throw new Error("Page exceeds the 2 MB size limit.");
  }

  const text = new TextDecoder("utf-8").decode(buffer);
  const finalUrl = response.url || parsed.toString();
  const domain = new URL(finalUrl).hostname.replace(/^www\./, "");

  if (contentType.includes("text/plain")) {
    const clean = text.trim();
    const words = clean ? clean.split(/\s+/).filter(Boolean).length : 0;
    return {
      url: finalUrl,
      domain,
      title: domain,
      description: "",
      markdown: clean,
      wordCount: words,
      readingTimeMinutes: Math.max(1, Math.ceil(words / 200)),
      linksCount: 0,
      links: [],
    };
  }

  const extracted = htmlToCleanMarkdown(text, finalUrl);
  if (!extracted.markdown) {
    throw new Error(
      "Could not extract readable text from this page (it may require client-side JavaScript rendering)."
    );
  }

  return {
    url: finalUrl,
    domain,
    ...extracted,
  };
}

export const crawlWebpage = crawlUrl;

export function parseHtmlToMarkdown(
  html: string,
  baseUrl: URL | string
) {
  const urlStr = typeof baseUrl === "string" ? baseUrl : baseUrl.toString();
  const parsed = new URL(urlStr);
  return {
    url: urlStr,
    domain: parsed.hostname.replace(/^www\./, ""),
    ...htmlToCleanMarkdown(html, urlStr),
  };
}
