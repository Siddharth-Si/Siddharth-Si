/**
 * Failure classification.
 *
 * These matter more than they look. The user hears these messages spoken aloud, and a
 * wrong one sends them off fixing the wrong thing — "I can't reach the network" while
 * their wifi is fine means they go and restart the router instead of waiting ten seconds.
 */

import { describe, expect, it } from "vitest";

import { ProviderError, kindFromStatus } from "./errors.js";

describe("HTTP status classification", () => {
  it("separates a busy model from a broken connection", () => {
    // Observed for real: gemini-flash-latest returned 503 "experiencing high demand"
    // while flash-lite answered normally on the same key, same second. The connection
    // was never the problem.
    expect(kindFromStatus(503)).toBe("overloaded");
    expect(kindFromStatus(500)).toBe("network");
    expect(kindFromStatus(502)).toBe("network");
  });

  it("separates a per-minute rate limit from a spent daily quota", () => {
    // Both are 429. Only the message body tells them apart, and on a free tier the
    // difference is "wait thirty seconds" versus "that's it until tomorrow".
    expect(kindFromStatus(429, false)).toBe("rateLimit");
    expect(kindFromStatus(429, true)).toBe("quota");
  });

  it("treats auth failures as the user's to fix", () => {
    expect(kindFromStatus(401)).toBe("auth");
    expect(kindFromStatus(403)).toBe("auth");
    expect(new ProviderError("auth", "x", { provider: "gemini" }).retryable).toBe(false);
  });

  it("marks everything worth retrying as retryable", () => {
    const retryable = ["rateLimit", "quota", "network", "overloaded"] as const;
    for (const kind of retryable) {
      expect(new ProviderError(kind, "x", { provider: "gemini" }).retryable).toBe(true);
    }
    for (const kind of ["auth", "badRequest", "refusal", "unknown"] as const) {
      expect(new ProviderError(kind, "x", { provider: "gemini" }).retryable).toBe(false);
    }
  });
});

describe("what the user actually hears", () => {
  it("never leaks a stack trace, a status code, or SDK jargon", () => {
    const kinds = [
      "auth",
      "quota",
      "rateLimit",
      "network",
      "overloaded",
      "refusal",
      "badRequest",
      "unknown",
    ] as const;

    for (const kind of kinds) {
      const message = new ProviderError(kind, "APIError: 429 {\"error\":{\"code\":429}}", {
        provider: "gemini",
      }).userMessage();

      expect(message).not.toMatch(/error:|APIError|\{|\}|\bhttps?:\/\//i);
      expect(message.length).toBeLessThan(120); // it gets read aloud
    }
  });

  it("tells you when the quota comes back, if the provider said", () => {
    const withHint = new ProviderError("quota", "x", {
      provider: "gemini",
      retryAfterSeconds: 3600,
    });
    expect(withHint.userMessage()).toContain("1 hour");

    const withoutHint = new ProviderError("quota", "x", { provider: "gemini" });
    expect(withoutHint.userMessage()).toContain("tomorrow");
  });

  it("says durations the way a person would, since they're read aloud", () => {
    const at = (seconds: number) =>
      new ProviderError("rateLimit", "x", { provider: "gemini", retryAfterSeconds: seconds })
        .userMessage();

    expect(at(1)).toContain("1 second");
    expect(at(30)).toContain("30 seconds");
    expect(at(300)).toContain("5 minutes");
    expect(at(3600)).toContain("1 hour");
    expect(at(7200)).toContain("2 hours");
    // Never "1 hours" or "1 minutes".
    for (const s of [1, 30, 60, 300, 3600, 7200]) {
      expect(at(s)).not.toMatch(/\b1 \w+s\b/);
    }
  });
});
