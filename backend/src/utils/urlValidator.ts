import dns from "dns";
import net from "net";
import axios from "axios";
import { AppError } from "./errors";

export const FLOWPILOT_USER_AGENT =
  "FlowPilotBot/1.0 (+https://flowpilot.app/bot; website-audit)";

/**
 * Checks whether an IPv4 or IPv6 address belongs to a private, loopback,
 * link-local, carrier-grade NAT, or metadata range (SSRF protection).
 */
export function isPrivateOrReservedIp(ip: string): boolean {
  const ipVersion = net.isIP(ip);
  if (ipVersion === 4) {
    const parts = ip.split(".").map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true; // link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true; // multicast / reserved
    return false;
  }

  if (ipVersion === 6) {
    const normalized = ip.toLowerCase();
    if (normalized === "::1" || normalized === "::") return true;
    if (normalized.startsWith("fc") || normalized.startsWith("fd")) return true; // ULA
    if (
      normalized.startsWith("fe8") ||
      normalized.startsWith("fe9") ||
      normalized.startsWith("fea") ||
      normalized.startsWith("feb")
    ) {
      return true; // link-local
    }
    if (normalized.startsWith("::ffff:")) {
      const v4 = normalized.slice(7);
      return isPrivateOrReservedIp(v4);
    }
    return false;
  }

  return true;
}

export function normalizeAndValidateUrlSyntax(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new AppError(
      "Invalid URL format. Include https:// or http:// (e.g. https://example.com).",
      400,
      "INVALID_URL"
    );
  }

  if (!["http:", "https:"].includes(parsed.protocol)) {
    throw new AppError(
      "Only http:// and https:// public websites are supported.",
      400,
      "INVALID_PROTOCOL"
    );
  }

  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    !host.includes(".")
  ) {
    throw new AppError(
      "Please enter a real, public domain name. Local or internal hosts are not allowed.",
      400,
      "PRIVATE_HOST_BLOCKED"
    );
  }

  if (net.isIP(host) && isPrivateOrReservedIp(host)) {
    throw new AppError(
      "Private or reserved IP addresses cannot be audited.",
      400,
      "PRIVATE_IP_BLOCKED"
    );
  }

  // Strip hash fragment for canonical storage
  parsed.hash = "";
  return parsed;
}

/**
 * Full live URL verification before saving a website:
 * 1) Syntax + public hostname validation
 * 2) DNS resolution + SSRF private IP rejection
 * 3) Live test HTTP request to confirm reachability
 */
export async function validateLivePublicWebsiteUrl(
  rawUrl: string
): Promise<{ normalizedUrl: string; statusCode: number }> {
  const parsed = normalizeAndValidateUrlSyntax(rawUrl);

  // 2) Resolve domain via DNS
  let addresses: Array<{ address: string; family: number }>;
  try {
    addresses = await dns.promises.lookup(parsed.hostname, { all: true });
  } catch {
    throw new AppError(
      `Domain "${parsed.hostname}" could not be resolved. Please enter a real, live website.`,
      400,
      "DNS_LOOKUP_FAILED"
    );
  }

  if (!addresses.length) {
    throw new AppError(
      `Domain "${parsed.hostname}" did not resolve to any IP address.`,
      400,
      "DNS_EMPTY"
    );
  }

  for (const entry of addresses) {
    if (isPrivateOrReservedIp(entry.address)) {
      throw new AppError(
        "This domain resolves to a private or reserved IP address and cannot be audited.",
        400,
        "SSRF_BLOCKED"
      );
    }
  }

  // 3) Live HTTP reachability test request
  try {
    const response = await axios.get(parsed.toString(), {
      timeout: 8000,
      maxRedirects: 5,
      maxContentLength: 3 * 1024 * 1024,
      validateStatus: () => true,
      headers: {
        "User-Agent": FLOWPILOT_USER_AGENT,
        Accept: "text/html,application/xhtml+xml,*/*;q=0.8",
      },
    });

    if (response.status >= 500) {
      throw new AppError(
        `Website responded with HTTP ${response.status}. Verify the site is live and try again.`,
        400,
        "SITE_UNHEALTHY"
      );
    }

    return {
      normalizedUrl: parsed.toString().replace(/\/$/, ""),
      statusCode: response.status,
    };
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError(
      `Could not reach "${parsed.hostname}". Ensure the website is live and publicly accessible.`,
      400,
      "SITE_UNREACHABLE"
    );
  }
}
