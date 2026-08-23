/**
 * Failure taxonomy.
 *
 * The point of this file is that the UI never has to string-match an error message to
 * decide what to tell the user. Providers translate their own SDK's exceptions into one
 * of these kinds; everything above the seam branches on `kind`.
 *
 * `quota` earns its own kind rather than folding into `rateLimit` because on a free tier
 * it is the expected steady-state outcome, not an anomaly — the assistant should say
 * "that's today's budget" calmly rather than treating it as a fault.
 */
export type ProviderErrorKind =
  /** Bad or missing API key. Not retryable — the user has to fix it. */
  | "auth"
  /** Per-minute rate limit. Retryable after a short wait. */
  | "rateLimit"
  /** Daily quota exhausted. Retryable, but not for hours. */
  | "quota"
  /** Network unreachable, DNS failure, timeout. Retryable. */
  | "network"
  /** We built a request the provider rejected. A bug in our code, not the user's problem. */
  | "badRequest"
  /** The model declined to answer. */
  | "refusal"
  | "unknown";

export class ProviderError extends Error {
  readonly kind: ProviderErrorKind;
  /** Seconds to wait before retrying, when the provider tells us. */
  readonly retryAfterSeconds?: number;
  readonly provider: string;

  constructor(
    kind: ProviderErrorKind,
    message: string,
    opts: { provider: string; retryAfterSeconds?: number; cause?: unknown } = {
      provider: "unknown",
    },
  ) {
    super(message, opts.cause !== undefined ? { cause: opts.cause } : undefined);
    this.name = "ProviderError";
    this.kind = kind;
    this.provider = opts.provider;
    if (opts.retryAfterSeconds !== undefined) {
      this.retryAfterSeconds = opts.retryAfterSeconds;
    }
  }

  /** True when waiting and trying again could plausibly succeed. */
  get retryable(): boolean {
    return this.kind === "rateLimit" || this.kind === "network" || this.kind === "quota";
  }

  /**
   * What to actually say to the user. Spoken aloud, so: short, no jargon, no stack traces,
   * and it always tells them what they can do about it.
   */
  userMessage(): string {
    switch (this.kind) {
      case "auth":
        return "My API key isn't working. Check it in settings.";
      case "quota":
        return this.retryAfterSeconds
          ? `That's today's free quota used up. It resets in about ${formatDuration(this.retryAfterSeconds)}.`
          : "That's today's free quota used up. It resets tomorrow.";
      case "rateLimit":
        return this.retryAfterSeconds
          ? `I'm being rate limited. Try again in ${formatDuration(this.retryAfterSeconds)}.`
          : "I'm being rate limited — give it a moment and try again.";
      case "network":
        return "I can't reach the network right now.";
      case "refusal":
        return "I wasn't able to answer that one.";
      case "badRequest":
        return "Something's wrong with how I built that request — that's a bug on my side.";
      default:
        return "Something went wrong on my side.";
    }
  }
}

function formatDuration(seconds: number): string {
  if (seconds < 90) return `${Math.max(1, Math.round(seconds))} seconds`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 90) return `${minutes} minutes`;
  return `${Math.round(minutes / 60)} hours`;
}

/**
 * Best-effort classification for provider SDKs that surface HTTP status codes.
 *
 * Both Gemini and Claude use 429 for both per-minute limits and daily quota exhaustion, so
 * the status alone can't separate them — the caller passes a hint drawn from the message
 * body, which is the only place the distinction actually shows up.
 */
export function kindFromStatus(status: number, quotaHint = false): ProviderErrorKind {
  if (status === 401 || status === 403) return "auth";
  if (status === 429) return quotaHint ? "quota" : "rateLimit";
  if (status === 400 || status === 404 || status === 422) return "badRequest";
  if (status >= 500) return "network";
  return "unknown";
}
