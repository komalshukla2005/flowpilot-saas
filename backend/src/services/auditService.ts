import axios from "axios";
import * as cheerio from "cheerio";
import { env } from "../config/env";
import type {
  AuditIssue,
  AuditReport,
  CoreWebVitals,
  CrawledPageSummary,
} from "../data/models/AuditRun";
import { FLOWPILOT_USER_AGENT } from "../utils/urlValidator";

const MAX_INTERNAL_PAGES = 5;
const REQUEST_TIMEOUT_MS = 10000;
const MAX_HTML_BYTES = 2 * 1024 * 1024;

export interface RobotsRules {
  exists: boolean;
  disallowPaths: string[];
}

export function parseRobotsTxt(content: string): string[] {
  const lines = content.split(/\r?\n/);
  const disallowed: string[] = [];
  let appliesToUs = false;

  for (const rawLine of lines) {
    const line = rawLine.split("#")[0].trim();
    if (!line) continue;
    const colonIdx = line.indexOf(":");
    if (colonIdx === -1) continue;

    const field = line.slice(0, colonIdx).trim().toLowerCase();
    const value = line.slice(colonIdx + 1).trim();

    if (field === "user-agent") {
      const ua = value.toLowerCase();
      appliesToUs = ua === "*" || ua.includes("flowpilot");
    } else if (field === "disallow" && appliesToUs && value) {
      disallowed.push(value);
    }
  }
  return disallowed;
}

export function isPathAllowedByRobots(
  pathname: string,
  disallowPaths: string[]
): boolean {
  for (const rule of disallowPaths) {
    if (rule === "/") return false;
    if (pathname.startsWith(rule)) return false;
  }
  return true;
}

async function fetchRobotsTxt(origin: string): Promise<RobotsRules> {
  try {
    const res = await axios.get<string>(`${origin}/robots.txt`, {
      timeout: 5000,
      responseType: "text",
      validateStatus: () => true,
      headers: { "User-Agent": FLOWPILOT_USER_AGENT },
    });
    if (res.status >= 200 && res.status < 300 && typeof res.data === "string") {
      return { exists: true, disallowPaths: parseRobotsTxt(res.data) };
    }
  } catch {
    // Non-fatal: site simply lacks accessible robots.txt
  }
  return { exists: false, disallowPaths: [] };
}

async function checkSitemapXml(origin: string): Promise<boolean> {
  try {
    const res = await axios.get(`${origin}/sitemap.xml`, {
      timeout: 5000,
      maxContentLength: 512 * 1024,
      validateStatus: () => true,
      headers: { "User-Agent": FLOWPILOT_USER_AGENT },
    });
    return res.status >= 200 && res.status < 300;
  } catch {
    return false;
  }
}

async function fetchCoreWebVitals(
  url: string,
  avgResponseTimeMs: number,
  avgPageSizeBytes: number
): Promise<CoreWebVitals> {
  if (env.pagespeedApiKey) {
    try {
      const apiUrl = `https://www.googleapis.com/pagespeedonline/v5/runPagespeed?url=${encodeURIComponent(
        url
      )}&strategy=mobile&key=${encodeURIComponent(env.pagespeedApiKey)}`;
      const res = await axios.get(apiUrl, { timeout: 20000 });
      const audits = res.data?.lighthouseResult?.audits;
      const perf = res.data?.lighthouseResult?.categories?.performance?.score;
      if (audits) {
        return {
          source: "pagespeed",
          lcpMs: Math.round(audits["largest-contentful-paint"]?.numericValue ?? 2200),
          cls: Number((audits["cumulative-layout-shift"]?.numericValue ?? 0.05).toFixed(3)),
          inpMs: Math.round(audits["interaction-to-next-paint"]?.numericValue ?? 150),
          performanceScore: Math.round((perf ?? 0.75) * 100),
        };
      }
    } catch {
      // Fall back cleanly to heuristic mock if PageSpeed quota fails
    }
  }

  // Clearly tagged heuristic mock when PAGESPEED_API_KEY is omitted
  const lcpMs = Math.min(
    6500,
    Math.round(900 + avgResponseTimeMs * 1.6 + avgPageSizeBytes / 2500)
  );
  const inpMs = Math.min(450, Math.round(70 + avgResponseTimeMs * 0.12));
  const cls = Number((avgPageSizeBytes > 500_000 ? 0.14 : 0.04).toFixed(2));
  const performanceScore = Math.max(
    25,
    Math.min(99, Math.round(100 - lcpMs / 90 - cls * 40))
  );

  return {
    source: "mock",
    lcpMs,
    cls,
    inpMs,
    performanceScore,
  };
}

interface SinglePageResult {
  summary: CrawledPageSummary;
  discoveredLinks: string[];
  hasStructuredData: boolean;
  hasLangAttr: boolean;
  hasViewportMeta: boolean;
}

async function crawlSinglePage(
  pageUrl: string,
  origin: string
): Promise<SinglePageResult> {
  const start = Date.now();
  const res = await axios.get<string>(pageUrl, {
    timeout: REQUEST_TIMEOUT_MS,
    maxRedirects: 4,
    maxContentLength: MAX_HTML_BYTES,
    responseType: "text",
    validateStatus: () => true,
    headers: {
      "User-Agent": FLOWPILOT_USER_AGENT,
      Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5",
    },
  });
  const responseTimeMs = Date.now() - start;
  const html = typeof res.data === "string" ? res.data : "";
  const pageSizeBytes = Buffer.byteLength(html, "utf8");

  const $ = cheerio.load(html);

  const title = $("title").first().text().trim() || undefined;
  const metaDesc = $('meta[name="description"]').attr("content")?.trim() || "";
  const h1Count = $("h1").length;
  const hasLangAttr = Boolean($("html").attr("lang")?.trim());
  const hasViewportMeta = Boolean($('meta[name="viewport"]').attr("content"));

  let imagesTotal = 0;
  let imagesMissingAlt = 0;
  $("img").each((_idx, el) => {
    imagesTotal += 1;
    const alt = $(el).attr("alt");
    if (alt === undefined || alt.trim() === "") {
      imagesMissingAlt += 1;
    }
  });

  const hasStructuredData =
    $('script[type="application/ld+json"]').length > 0 ||
    $("[itemscope][itemtype*='schema.org']").length > 0;

  const internalLinksSet = new Set<string>();
  $("a[href]").each((_idx, el) => {
    const href = $(el).attr("href")?.trim();
    if (!href || href.startsWith("#") || href.startsWith("mailto:") || href.startsWith("tel:") || href.startsWith("javascript:")) {
      return;
    }
    try {
      const resolved = new URL(href, pageUrl);
      if (resolved.origin !== origin) return;
      if (/\.(pdf|jpg|jpeg|png|gif|svg|webp|zip|mp4|css|js|ico|xml)$/i.test(resolved.pathname)) {
        return;
      }
      resolved.hash = "";
      internalLinksSet.add(resolved.toString().replace(/\/$/, ""));
    } catch {
      // Ignore malformed hrefs
    }
  });

  const discoveredLinks = Array.from(internalLinksSet);

  return {
    summary: {
      url: pageUrl,
      statusCode: res.status,
      responseTimeMs,
      pageSizeBytes,
      title,
      hasMetaDescription: metaDesc.length >= 20,
      h1Count,
      imagesTotal,
      imagesMissingAlt,
      internalLinksCount: discoveredLinks.length,
    },
    discoveredLinks,
    hasStructuredData,
    hasLangAttr,
    hasViewportMeta,
  };
}

export function buildScoredAuditReport(input: {
  isHttps: boolean;
  hasRobotsTxt: boolean;
  hasSitemapXml: boolean;
  hasStructuredData: boolean;
  hasLangAttr: boolean;
  hasViewportMeta: boolean;
  pages: CrawledPageSummary[];
  internalLinksSample: string[];
  coreWebVitals?: CoreWebVitals;
}): AuditReport {
  const issues: AuditIssue[] = [];
  const pages = input.pages;
  const homepage = pages[0];

  const avgResponseTimeMs = Math.round(
    pages.reduce((s, p) => s + p.responseTimeMs, 0) / Math.max(1, pages.length)
  );
  const avgPageSizeBytes = Math.round(
    pages.reduce((s, p) => s + p.pageSizeBytes, 0) / Math.max(1, pages.length)
  );

  let seo = 100;
  const missingTitlePages = pages.filter((p) => !p.title || p.title.length < 5);
  if (missingTitlePages.length > 0) {
    seo -= Math.min(30, missingTitlePages.length * 15);
    issues.push({
      category: "seo",
      severity: "high",
      code: "MISSING_TITLE",
      title: `Missing or very short <title> on ${missingTitlePages.length} page(s)`,
      description:
        "Add a descriptive, unique 45–60 character title tag to improve search snippets and click-through rate.",
      affectedUrl: missingTitlePages[0].url,
    });
  }

  const missingMetaPages = pages.filter((p) => !p.hasMetaDescription);
  if (missingMetaPages.length > 0) {
    seo -= Math.min(25, missingMetaPages.length * 10);
    issues.push({
      category: "seo",
      severity: "medium",
      code: "MISSING_META_DESCRIPTION",
      title: `Missing meta description on ${missingMetaPages.length} page(s)`,
      description:
        "Include a concise 120–160 character <meta name=\"description\"> tag summarizing each page.",
      affectedUrl: missingMetaPages[0].url,
    });
  }

  const badH1Pages = pages.filter((p) => p.h1Count !== 1);
  if (badH1Pages.length > 0) {
    seo -= Math.min(20, badH1Pages.length * 8);
    issues.push({
      category: "seo",
      severity: "medium",
      code: "H1_STRUCTURE",
      title: `Improper H1 heading count on ${badH1Pages.length} page(s)`,
      description:
        "Each page should have exactly one primary <h1> heading reflecting the main page topic.",
      affectedUrl: badH1Pages[0].url,
    });
  }

  if (!input.hasSitemapXml) {
    seo -= 10;
    issues.push({
      category: "seo",
      severity: "low",
      code: "MISSING_SITEMAP",
      title: "sitemap.xml not found",
      description:
        "Publish an XML sitemap at /sitemap.xml to help search engines discover internal URLs faster.",
    });
  }

  if (!input.hasStructuredData) {
    seo -= 15;
    issues.push({
      category: "seo",
      severity: "low",
      code: "MISSING_STRUCTURED_DATA",
      title: "No schema.org structured data detected",
      description:
        "Add JSON-LD structured data (Organization, WebSite, or Product schema) for richer search results.",
    });
  }

  let performance = 100;
  if (avgResponseTimeMs > 1800) {
    performance -= 40;
    issues.push({
      category: "performance",
      severity: "high",
      code: "SLOW_RESPONSE_TIME",
      title: `Slow average response time (${avgResponseTimeMs} ms)`,
      description:
        "Server response exceeds 1.8s. Enable CDN edge caching, gzip/brotli compression, and optimize TTFB.",
      affectedUrl: homepage?.url,
    });
  } else if (avgResponseTimeMs > 800) {
    performance -= 20;
    issues.push({
      category: "performance",
      severity: "medium",
      code: "MODERATE_RESPONSE_TIME",
      title: `Average response time is ${avgResponseTimeMs} ms`,
      description:
        "Aim for sub-600ms HTML TTFB using full-page caching or edge rendering.",
      affectedUrl: homepage?.url,
    });
  }

  if (avgPageSizeBytes > 500_000) {
    performance -= 30;
    issues.push({
      category: "performance",
      severity: "high",
      code: "LARGE_HTML_PAYLOAD",
      title: `Heavy HTML payload (${Math.round(avgPageSizeBytes / 1024)} KB avg)`,
      description:
        "Trim inline scripts/styles, remove bloated DOM hydration payloads, and enable Brotli compression.",
    });
  } else if (avgPageSizeBytes > 200_000) {
    performance -= 12;
    issues.push({
      category: "performance",
      severity: "low",
      code: "MODERATE_HTML_PAYLOAD",
      title: `HTML document size is ${Math.round(avgPageSizeBytes / 1024)} KB`,
      description: "Keep HTML documents lean (< 150 KB) for faster mobile parsing.",
    });
  }

  let accessibility = 100;
  const totalImages = pages.reduce((s, p) => s + p.imagesTotal, 0);
  const missingAlt = pages.reduce((s, p) => s + p.imagesMissingAlt, 0);

  if (totalImages > 0 && missingAlt > 0) {
    const ratio = missingAlt / totalImages;
    accessibility -= Math.min(45, Math.round(ratio * 50) + 10);
    issues.push({
      category: "accessibility",
      severity: ratio > 0.3 ? "high" : "medium",
      code: "MISSING_IMAGE_ALT",
      title: `${missingAlt} of ${totalImages} images missing alt text`,
      description:
        "Provide meaningful alt descriptions for informative images (or alt=\"\" only for purely decorative icons).",
    });
  }

  if (!input.hasLangAttr) {
    accessibility -= 20;
    issues.push({
      category: "accessibility",
      severity: "medium",
      code: "MISSING_HTML_LANG",
      title: "Missing lang attribute on <html> element",
      description:
        "Add lang=\"en\" (or appropriate locale) so screen readers pronounce content accurately.",
    });
  }

  if (!input.hasViewportMeta) {
    accessibility -= 15;
    issues.push({
      category: "accessibility",
      severity: "medium",
      code: "MISSING_VIEWPORT",
      title: "Missing responsive viewport meta tag",
      description:
        "Add <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\"> for mobile usability.",
    });
  }

  let technical = 100;
  if (!input.isHttps) {
    technical -= 40;
    issues.push({
      category: "technical",
      severity: "high",
      code: "NO_HTTPS",
      title: "Website is not served over HTTPS",
      description:
        "Enable TLS/HTTPS with automatic HTTP-to-HTTPS redirects to protect visitors and search rankings.",
    });
  }

  const errorPages = pages.filter((p) => p.statusCode >= 400);
  if (errorPages.length > 0) {
    technical -= Math.min(40, errorPages.length * 20);
    issues.push({
      category: "technical",
      severity: "high",
      code: "HTTP_ERROR_PAGES",
      title: `${errorPages.length} crawled page(s) returned HTTP 4xx/5xx`,
      description:
        "Fix broken internal links or server errors so crawlers and users receive HTTP 200 responses.",
      affectedUrl: errorPages[0].url,
    });
  }

  if (!input.hasRobotsTxt) {
    technical -= 15;
    issues.push({
      category: "technical",
      severity: "low",
      code: "MISSING_ROBOTS_TXT",
      title: "robots.txt not found",
      description:
        "Serve a valid /robots.txt file to explicitly guide search crawlers and point to your sitemap.",
    });
  }

  const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));
  const categoryScores = {
    seo: clamp(seo),
    performance: clamp(performance),
    accessibility: clamp(accessibility),
    technical: clamp(technical),
  };

  const overallScore = clamp(
    categoryScores.seo * 0.3 +
      categoryScores.performance * 0.25 +
      categoryScores.accessibility * 0.2 +
      categoryScores.technical * 0.25
  );

  // Sort issues high -> medium -> low
  const order = { high: 0, medium: 1, low: 2 };
  issues.sort((a, b) => order[a.severity] - order[b.severity]);

  return {
    overallScore,
    categoryScores,
    summary: {
      isHttps: input.isHttps,
      homepageStatusCode: homepage?.statusCode ?? 0,
      avgResponseTimeMs,
      avgPageSizeBytes,
      pagesCrawled: pages.length,
      hasRobotsTxt: input.hasRobotsTxt,
      hasSitemapXml: input.hasSitemapXml,
      hasStructuredData: input.hasStructuredData,
      internalLinksSample: input.internalLinksSample.slice(0, 15),
    },
    coreWebVitals: input.coreWebVitals,
    pages,
    issues,
  };
}

export class TransientAuditError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TransientAuditError";
  }
}

export const auditService = {
  async runLiveSiteAudit(rawUrl: string): Promise<AuditReport> {
    const parsed = new URL(rawUrl);
    const origin = parsed.origin;
    const isHttps = parsed.protocol === "https:";

    const [robots, hasSitemapXml] = await Promise.all([
      fetchRobotsTxt(origin),
      checkSitemapXml(origin),
    ]);

    if (!isPathAllowedByRobots(parsed.pathname || "/", robots.disallowPaths)) {
      throw new Error(
        `Crawling disallowed by ${origin}/robots.txt for path "${parsed.pathname || "/"}".`
      );
    }

    let homepageResult: SinglePageResult;
    try {
      homepageResult = await crawlSinglePage(rawUrl, origin);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Network error while crawling homepage";
      throw new TransientAuditError(`Homepage unreachable: ${msg}`);
    }

    if (
      homepageResult.summary.statusCode === 403 ||
      homepageResult.summary.statusCode === 429
    ) {
      throw new Error(
        `Crawler blocked by target site (HTTP ${homepageResult.summary.statusCode}).`
      );
    }

    if (homepageResult.summary.statusCode >= 500) {
      throw new TransientAuditError(
        `Target site returned server error HTTP ${homepageResult.summary.statusCode}.`
      );
    }

    const pages: CrawledPageSummary[] = [homepageResult.summary];
    let hasStructuredData = homepageResult.hasStructuredData;
    const visited = new Set<string>([rawUrl.replace(/\/$/, "")]);

    const candidateInternalUrls = homepageResult.discoveredLinks
      .filter((link) => {
        if (visited.has(link)) return false;
        try {
          const u = new URL(link);
          return isPathAllowedByRobots(u.pathname, robots.disallowPaths);
        } catch {
          return false;
        }
      })
      .slice(0, MAX_INTERNAL_PAGES);

    for (const internalUrl of candidateInternalUrls) {
      visited.add(internalUrl);
      try {
        const res = await crawlSinglePage(internalUrl, origin);
        pages.push(res.summary);
        if (res.hasStructuredData) hasStructuredData = true;
      } catch {
        // Non-fatal on individual internal page; homepage already succeeded
      }
    }

    const avgResponseTimeMs = Math.round(
      pages.reduce((s, p) => s + p.responseTimeMs, 0) / Math.max(1, pages.length)
    );
    const avgPageSizeBytes = Math.round(
      pages.reduce((s, p) => s + p.pageSizeBytes, 0) / Math.max(1, pages.length)
    );

    const coreWebVitals = await fetchCoreWebVitals(
      rawUrl,
      avgResponseTimeMs,
      avgPageSizeBytes
    );

    return buildScoredAuditReport({
      isHttps,
      hasRobotsTxt: robots.exists,
      hasSitemapXml,
      hasStructuredData,
      hasLangAttr: homepageResult.hasLangAttr,
      hasViewportMeta: homepageResult.hasViewportMeta,
      pages,
      internalLinksSample: homepageResult.discoveredLinks,
      coreWebVitals,
    });
  },
};
