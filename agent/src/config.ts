/**
 * Every tunable in one place.
 *
 * The rule from the build spec: thresholds, intervals, quiet hours, model names and
 * confirmation policy live here, not as literals scattered through the code. Changing how
 * Vaelen behaves should be a one-line edit, because these get tuned constantly.
 */

export type ProviderName = "gemini" | "claude";

export interface ModelConfig {
  provider: ProviderName;
  /** Model id. Deliberately a plain string — provider-specific, validated at the seam. */
  model: string;
  maxOutputTokens: number;
}

export interface Config {
  /** The assistant's name. Used in greetings, the system prompt, and logs. */
  name: string;

  /** Model used for conversation — the turns you're waiting on. */
  conversation: ModelConfig;

  /**
   * Models to try, in order, when the conversation model is unavailable.
   *
   * Not a nicety. The free tier's popular models are genuinely oversubscribed — in real
   * use two of three requests came back 503 from `gemini-flash-latest` while
   * `gemini-flash-lite-latest` answered fine on the same key in the same second.
   *
   * Only consulted for failures another model could plausibly survive (503, rate limit,
   * quota, network) and only before any text has been emitted. See providers/fallback.ts.
   */
  fallbacks: ModelConfig[];

  /**
   * Model used for unattended background checks. Separate on purpose: the heartbeat runs
   * on the model with the largest free-tier quota so it can never starve conversation.
   */
  heartbeat: ModelConfig;

  confirmation: ConfirmationConfig;
  budget: BudgetConfig;

  /** Hard stop on tool-call rounds within a single turn, so a loop can't run away. */
  maxToolIterations: number;
}

export interface ConfirmationConfig {
  /**
   * Ask before running any tool that changes something. Siddharth's instruction was
   * "ask me everything before doing", so this defaults on and should stay on.
   */
  confirmWrites: boolean;

  /**
   * Also ask before read-only lookups. Off by default: an assistant that asks permission
   * to read your own calendar in order to answer your own question is unusable, and
   * confirming everything trains you to tap yes without reading — which turns the gate
   * into decoration. Available for when you want maximum paranoia.
   */
  confirmReads: boolean;

  /**
   * Tools named here always confirm, whatever their own declaration says. An escape hatch
   * for tightening one specific tool without touching its source.
   */
  alwaysConfirm: string[];

  /**
   * How long a heartbeat-initiated confirmation waits before giving up.
   *
   * Critical: a background action that blocks forever on a tap that never comes will
   * deadlock the scheduler, and you won't notice until you wonder why it's gone quiet.
   * On timeout the action does nothing and leaves a note in the inbox.
   */
  backgroundTimeoutSeconds: number;
}

export interface BudgetConfig {
  /**
   * Ceiling on model requests the heartbeat may spend per day. Conversation is never
   * blocked by this — it exists so unattended work cannot eat the free tier's daily
   * allowance before you've had your first conversation of the morning.
   */
  maxBackgroundRequestsPerDay: number;

  /** Warn once per day when total requests cross this fraction of the free-tier limit. */
  warnAtFractionOfQuota: number;
}

/**
 * Gemini free tier, as configured.
 *
 * Model ids use Google's floating "-latest" aliases so this doesn't rot every time a
 * point release lands. Verify current free-tier rate limits at
 * https://ai.google.dev/gemini-api/docs/rate-limits before tuning heartbeat intervals —
 * the numbers move.
 */
export const DEFAULT_CONFIG: Config = {
  name: "Vaelen",

  conversation: {
    provider: "gemini",
    model: "gemini-flash-latest",
    maxOutputTokens: 2048,
  },

  // Flash stays first because it's the better model; lite catches it when flash is busy,
  // which on the free tier is often.
  fallbacks: [
    {
      provider: "gemini",
      model: "gemini-flash-lite-latest",
      maxOutputTokens: 2048,
    },
  ],

  heartbeat: {
    provider: "gemini",
    model: "gemini-flash-lite-latest",
    maxOutputTokens: 1024,
  },

  confirmation: {
    confirmWrites: true,
    confirmReads: false,
    alwaysConfirm: [],
    backgroundTimeoutSeconds: 120,
  },

  budget: {
    maxBackgroundRequestsPerDay: 120,
    warnAtFractionOfQuota: 0.8,
  },

  maxToolIterations: 8,
};

/**
 * The swap target, kept in the repo so switching is a copy-paste rather than a research
 * task. Claude is not rate-limited the way the free tier is, but it bills per token — see
 * AGENT.md for the tradeoff.
 */
export const CLAUDE_CONFIG: Pick<Config, "conversation" | "heartbeat"> = {
  conversation: {
    provider: "claude",
    model: "claude-opus-5",
    maxOutputTokens: 2048,
  },
  heartbeat: {
    provider: "claude",
    model: "claude-haiku-4-5",
    maxOutputTokens: 1024,
  },
};

export function withOverrides(base: Config, overrides: Partial<Config>): Config {
  return {
    ...base,
    ...overrides,
    confirmation: { ...base.confirmation, ...overrides.confirmation },
    budget: { ...base.budget, ...overrides.budget },
  };
}
