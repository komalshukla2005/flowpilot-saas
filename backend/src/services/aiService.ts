import axios from "axios";
import { env } from "../config/env";
import type { AiSuggestions, AuditReport } from "../data/models/AuditRun";

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export const aiService = {
  /**
   * Analyzes ONLY the structured JSON AuditReport (never raw HTML)
   * using Google Gemini and returns prioritized fixes across
   * SEO, speed, accessibility, and content.
   */
  async generateSuggestions(
    websiteUrl: string,
    report: AuditReport
  ): Promise<AiSuggestions> {
    if (!env.geminiApiKey) {
      throw new Error("GEMINI_API_KEY is not configured.");
    }

    // Compact structured report payload (never raw HTML)
    const compactReport = {
      websiteUrl,
      overallScore: report.overallScore,
      categoryScores: report.categoryScores,
      summary: report.summary,
      coreWebVitals: report.coreWebVitals,
      pages: report.pages.map((p) => ({
        url: p.url,
        statusCode: p.statusCode,
        responseTimeMs: p.responseTimeMs,
        pageSizeBytes: p.pageSizeBytes,
        title: p.title,
        hasMetaDescription: p.hasMetaDescription,
        h1Count: p.h1Count,
        imagesTotal: p.imagesTotal,
        imagesMissingAlt: p.imagesMissingAlt,
      })),
      issues: report.issues,
    };

    const prompt = [
      "You are a senior web performance, SEO, accessibility, and content auditor.",
      "Analyze the structured JSON website audit report below and return concrete, specific updates the website owner should make.",
      "Cover these 4 categories where relevant: seo, speed, accessibility, content.",
      "Return ONLY valid JSON matching this exact schema:",
      "{",
      '  "executiveSummary": "2-3 sentence summary tailored to this specific site and score",',
      '  "items": [',
      "    {",
      '      "category": "seo" | "speed" | "accessibility" | "content",',
      '      "priority": "high" | "medium" | "low",',
      '      "title": "Short actionable title",',
      '      "action": "Specific concrete step to update on the website",',
      '      "expectedImpact": "Short measurable outcome"',
      "    }",
      "  ]",
      "}",
      "Provide 4 to 6 prioritized items.",
      "",
      "AUDIT REPORT JSON:",
      JSON.stringify(compactReport),
    ].join("\n");

    const model = env.geminiModel;
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(env.geminiApiKey)}`;

    let lastError: unknown;
    const maxAttempts = 3;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        const res = await axios.post(
          endpoint,
          {
            contents: [{ role: "user", parts: [{ text: prompt }] }],
            generationConfig: {
              temperature: 0.3,
              responseMimeType: "application/json",
            },
          },
          {
            timeout: 25000,
            headers: { "Content-Type": "application/json" },
          }
        );

        const rawText: string | undefined =
          res.data?.candidates?.[0]?.content?.parts?.[0]?.text;

        if (!rawText) {
          throw new Error("Empty response from Gemini model.");
        }

        const cleaned = rawText
          .replace(/^```json\s*/i, "")
          .replace(/^```\s*/i, "")
          .replace(/\s*```$/, "")
          .trim();

        const parsed = JSON.parse(cleaned) as {
          executiveSummary?: string;
          items?: Array<{
            category?: string;
            priority?: string;
            title?: string;
            action?: string;
            expectedImpact?: string;
          }>;
        };

        const allowedCategories = new Set([
          "seo",
          "speed",
          "accessibility",
          "content",
        ]);
        const allowedPriorities = new Set(["high", "medium", "low"]);

        const items = (parsed.items || [])
          .filter((i) => i.title && i.action)
          .slice(0, 8)
          .map((i) => ({
            category: (allowedCategories.has(String(i.category).toLowerCase())
              ? String(i.category).toLowerCase()
              : "seo") as "seo" | "speed" | "accessibility" | "content",
            priority: (allowedPriorities.has(String(i.priority).toLowerCase())
              ? String(i.priority).toLowerCase()
              : "medium") as "high" | "medium" | "low",
            title: String(i.title),
            action: String(i.action),
            expectedImpact: String(
              i.expectedImpact || "Improves overall website quality score."
            ),
          }));

        return {
          provider: "Google Gemini",
          model,
          generatedAt: new Date().toISOString(),
          executiveSummary:
            parsed.executiveSummary ||
            `Audit completed with an overall score of ${report.overallScore}/100. Focus on the high-priority items below first.`,
          items,
        };
      } catch (err) {
        lastError = err;
        const status = axios.isAxiosError(err) ? err.response?.status : undefined;
        const isTransient =
          status === 429 ||
          (status !== undefined && status >= 500) ||
          (axios.isAxiosError(err) && !err.response);

        if (!isTransient || attempt === maxAttempts) {
          break;
        }
        // Exponential backoff: 2s, 6s
        await sleep(attempt * 2000);
      }
    }

    throw new Error(
      lastError instanceof Error
        ? lastError.message
        : "Gemini AI suggestion generation failed."
    );
  },
};
