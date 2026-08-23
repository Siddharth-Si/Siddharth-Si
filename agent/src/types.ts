/**
 * The vocabulary the whole agent speaks.
 *
 * These types are deliberately provider-neutral. Gemini and Claude disagree about almost
 * every detail of how a conversation is represented on the wire — role names, how a tool
 * call is encoded, whether results go in a "user" turn or a "function" turn. All of that
 * is confined to `providers/`. Everything above the seam speaks only the types below.
 */

export type Role = "user" | "assistant";

/** Plain prose, from either side. */
export interface TextPart {
  type: "text";
  text: string;
}

/** The model asking for a tool to be run. */
export interface ToolCallPart {
  type: "tool_call";
  /** Correlates a call with its result. Providers that don't supply one get a generated id. */
  id: string;
  name: string;
  input: Record<string, unknown>;
}

/** What we hand back after running (or refusing, or failing) a tool. */
export interface ToolResultPart {
  type: "tool_result";
  id: string;
  name: string;
  /**
   * Always a string. Structured results get JSON-stringified by the caller, because the
   * model reads this as text either way and a stringified object is easier to eyeball in
   * the audit log than a nested blob.
   */
  output: string;
  /**
   * A failure the model should reason about, not a crash. Declined confirmations set this
   * too — "the user said no" is information the model needs in order to respond sensibly.
   */
  isError?: boolean;
}

export type Part = TextPart | ToolCallPart | ToolResultPart;

export interface Turn {
  role: Role;
  parts: Part[];
}

/**
 * A tool as the model sees it.
 *
 * `parameters` is plain JSON Schema (object type, named properties, `required`). Both
 * providers accept that shape, which is the main reason the seam can stay this thin.
 */
export interface ToolSpec {
  name: string;
  description: string;
  parameters: JsonSchema;
}

export interface JsonSchema {
  type: "object";
  properties: Record<string, JsonSchemaProperty>;
  required?: string[];
}

export interface JsonSchemaProperty {
  type: "string" | "number" | "integer" | "boolean" | "array" | "object";
  description?: string;
  enum?: string[];
  items?: JsonSchemaProperty;
  properties?: Record<string, JsonSchemaProperty>;
  required?: string[];
}

export interface GenerateRequest {
  /** The system prompt: identity, tone, and (from Tier 4) loaded memory. */
  system: string;
  history: Turn[];
  tools: ToolSpec[];
}

/**
 * What a provider emits while generating.
 *
 * Text arrives incrementally so the UI can render it as it lands and — from Tier 3 — so
 * speech can begin on the first finished sentence rather than the last. Tool calls arrive
 * whole, because a half-parsed tool call is not useful to anyone.
 */
export type StreamEvent =
  | { type: "text"; text: string }
  | { type: "tool_call"; id: string; name: string; input: Record<string, unknown> }
  | { type: "done"; stopReason: StopReason };

/**
 * `tool_use` means the model wants results before it can answer — the loop must run the
 * tools and go again. `end` means it's finished talking. `truncated` means it hit the
 * output ceiling mid-thought, which is a bug in our max-tokens setting, not a normal end.
 */
export type StopReason = "end" | "tool_use" | "truncated";

/**
 * The seam.
 *
 * One method. Give it a conversation and the available tools, get back a stream of events.
 * Nothing above this interface may import a vendor SDK — that rule is what makes switching
 * providers a config change instead of a rewrite, and it's enforced by a test.
 */
export interface Provider {
  /** For logs and the audit trail, e.g. "gemini:gemini-flash-latest". */
  readonly name: string;
  generate(req: GenerateRequest, signal?: AbortSignal): AsyncIterable<StreamEvent>;
}
