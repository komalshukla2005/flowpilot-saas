import { describe, expect, it } from "vitest";
import {
  isPrivateOrReservedIp,
  normalizeAndValidateUrlSyntax,
} from "../utils/urlValidator";

describe("URL Validation & SSRF Protection", () => {
  it("blocks private, loopback, and cloud metadata IPs", () => {
    expect(isPrivateOrReservedIp("127.0.0.1")).toBe(true);
    expect(isPrivateOrReservedIp("10.0.0.5")).toBe(true);
    expect(isPrivateOrReservedIp("172.16.10.1")).toBe(true);
    expect(isPrivateOrReservedIp("192.168.1.10")).toBe(true);
    expect(isPrivateOrReservedIp("169.254.169.254")).toBe(true);
    expect(isPrivateOrReservedIp("::1")).toBe(true);
    expect(isPrivateOrReservedIp("fe80::1")).toBe(true);
  });

  it("allows valid public IP addresses", () => {
    expect(isPrivateOrReservedIp("1.1.1.1")).toBe(false);
    expect(isPrivateOrReservedIp("93.184.216.34")).toBe(false);
  });

  it("rejects non-HTTP protocols and internal hostnames", () => {
    expect(() => normalizeAndValidateUrlSyntax("ftp://example.com")).toThrow();
    expect(() =>
      normalizeAndValidateUrlSyntax("http://localhost:3000")
    ).toThrow();
    expect(() =>
      normalizeAndValidateUrlSyntax("http://127.0.0.1:8080")
    ).toThrow();
    expect(() =>
      normalizeAndValidateUrlSyntax("http://service.internal")
    ).toThrow();
  });

  it("accepts and normalizes valid public HTTPS URLs", () => {
    const parsed = normalizeAndValidateUrlSyntax("https://example.com/about#top");
    expect(parsed.origin).toBe("https://example.com");
    expect(parsed.hash).toBe("");
  });
});
