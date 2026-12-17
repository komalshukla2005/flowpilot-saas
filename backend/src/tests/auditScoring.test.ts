import { describe, expect, it } from "vitest";
import {
  buildScoredAuditReport,
  isPathAllowedByRobots,
  parseRobotsTxt,
} from "../services/auditService";

describe("Robots.txt Parser & Website Audit Scoring", () => {
  it("respects User-agent * and FlowPilotBot disallow rules", () => {
    const robots = [
      "User-agent: *",
      "Disallow: /admin",
      "Disallow: /private/",
      "",
      "User-agent: OtherBot",
      "Disallow: /other-only",
    ].join("\n");

    const rules = parseRobotsTxt(robots);
    expect(isPathAllowedByRobots("/", rules)).toBe(true);
    expect(isPathAllowedByRobots("/pricing", rules)).toBe(true);
    expect(isPathAllowedByRobots("/admin/settings", rules)).toBe(false);
    expect(isPathAllowedByRobots("/private/data", rules)).toBe(false);
    expect(isPathAllowedByRobots("/other-only", rules)).toBe(true);
  });

  it("scores a well-optimized website near 100 with zero high issues", () => {
    const report = buildScoredAuditReport({
      isHttps: true,
      hasRobotsTxt: true,
      hasSitemapXml: true,
      hasStructuredData: true,
      hasLangAttr: true,
      hasViewportMeta: true,
      internalLinksSample: ["https://example.com/about"],
      pages: [
        {
          url: "https://example.com",
          statusCode: 200,
          responseTimeMs: 250,
          pageSizeBytes: 42000,
          title: "Example — Fast Modern Website",
          hasMetaDescription: true,
          h1Count: 1,
          imagesTotal: 5,
          imagesMissingAlt: 0,
          internalLinksCount: 12,
        },
      ],
    });

    expect(report.overallScore).toBe(100);
    expect(report.issues).toHaveLength(0);
  });

  it("deducts category scores and emits prioritized issues for weak sites", () => {
    const report = buildScoredAuditReport({
      isHttps: false,
      hasRobotsTxt: false,
      hasSitemapXml: false,
      hasStructuredData: false,
      hasLangAttr: false,
      hasViewportMeta: false,
      internalLinksSample: [],
      pages: [
        {
          url: "http://weak-site.test",
          statusCode: 200,
          responseTimeMs: 2400,
          pageSizeBytes: 620000,
          title: "",
          hasMetaDescription: false,
          h1Count: 0,
          imagesTotal: 10,
          imagesMissingAlt: 8,
          internalLinksCount: 0,
        },
      ],
    });

    expect(report.overallScore).toBeLessThan(40);
    expect(report.issues.some((i) => i.code === "NO_HTTPS")).toBe(true);
    expect(report.issues.some((i) => i.code === "MISSING_TITLE")).toBe(true);
    expect(report.issues.some((i) => i.code === "MISSING_IMAGE_ALT")).toBe(true);
    expect(report.issues[0].severity).toBe("high");
  });
});
