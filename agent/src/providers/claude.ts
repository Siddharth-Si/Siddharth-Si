/**
 * Claude implementation of the provider seam. The swap target.
 *
 * Written now, alongside Gemini, rather than "when we need it". Two reasons: a seam with
 * one implementation is an assumption, not an abstraction — the second implementation is
 * what proves the interface actually covers the differences. And switching later, under
 * pressure (quota exhausted, quality complaint), is exactly when you don't want to be
 * discovering that the abstraction leaks.
 *
 * Unlike the free tier, Claude bills per token and does not train on your prompts.
 */

import Anthropic from "@anthropic-ai/sdk";

import { ProviderError, kindFromStatus } from "../errors.js";
import type {
  GenerateRequest,
  Provider,
  StopReason,
  StreamEvent,
  ToolSpec,
  Turn,
} from "../types.js";

export interface ClaudeOptions {
  apiKey: string;
  model: string;
  maxOutputTokens: number;
  /**
   * React Native override. The Anthropic SDK accepts a custom fetch directly — pass Expo's
   * `fetch` here on device so streaming works under Hermes. (Gemini has no equivalent hook;
   * see `installFetchPolyfill` in ./gemini.ts.)
   */
  fetchImpl?: typeof fetch;
}

export class ClaudeProvider implements Provider {
  readonly name: string;
  readonly #client: Anthropic;
  readonly #model: string;
  readonly #maxOutputTokens: number;

  constructor(opts: ClaudeOptions) {
    if (!opts.apiKey) {
      throw new ProviderError("auth", "No Anthropic API key configured.", { provider: "claude" });
    }
    this.name = `claude:${opts.model}`;
    this.#model = opts.model;
    this.#maxOutputTokens = opts.maxOutputTokens;
    this.#client = new Anthropic({
      apiKey: opts.apiKey,
      ...(opts.fetchImpl ? { fetch: opts.fetchImpl } : {}),
      // The key lives in the Android Keystore and is entered by the user at runtime, not
      // bundled. This flag only silences the SDK's browser-environment guard; it does not
      // make shipping a key safe. See AGENT.md.
      dangerouslyAllowBrowser: true,
    });
  }

  async *generate(req: GenerateRequest, signal?: AbortSignal): AsyncIterable<StreamEvent> {
    // Tool inputs arrive as a stream of partial JSON fragments keyed by content-block
    // index, so they have to be accumulated and parsed at content_block_stop. Emitting a
    // half-parsed tool call would mean dispatching a tool with garbage arguments.
    const pending = new Map<number, { id: string; name: string; json: string }>();
    let stopReason: string | null = null;
    let sawToolCall = false;

    try {
      const stream = this.#client.messages.stream(
        {
          model: this.#model,
          max_tokens: this.#maxOutputTokens,
          system: req.system,
          messages: toClaudeMessages(req.history),
          ...(req.tools.length > 0 ? { tools: req.tools.map(toClaudeTool) } : {}),
        },
        signal ? { signal } : undefined,
      );

      for await (const event of stream) {
        switch (event.type) {
          case "content_block_start":
            if (event.content_block.type === "tool_use") {
              pending.set(event.index, {
                id: event.content_block.id,
                name: event.content_block.name,
                json: "",
              });
            }
            break;

          case "content_block_delta":
            if (event.delta.type === "text_delta") {
              yield { type: "text", text: event.delta.text };
            } else if (event.delta.type === "input_json_delta") {
              const block = pending.get(event.index);
              if (block) block.json += event.delta.partial_json;
            }
            break;

          case "content_block_stop": {
            const block = pending.get(event.index);
            if (block) {
              pending.delete(event.index);
              sawToolCall = true;
              yield {
                type: "tool_call",
                id: block.id,
                name: block.name,
                // An empty string means a tool with no arguments — `{}`, not a parse error.
                input: parseToolInput(block.json, block.name),
              };
            }
            break;
          }

          case "message_delta":
            if (event.delta.stop_reason) stopReason = event.delta.stop_reason;
            break;
        }
      }
    } catch (err) {
      throw translateClaudeError(err);
    }

    yield { type: "done", stopReason: toStopReason(stopReason, sawToolCall) };
  }
}

function parseToolInput(json: string, toolName: string): Record<string, unknown> {
  const trimmed = json.trim();
  if (!trimmed) return {};
  try {
    const parsed: unknown = JSON.parse(trimmed);
    return typeof parsed === "object" && parsed !== null ? (parsed as Record<string, unknown>) : {};
  } catch (err) {
    throw new ProviderError(
      "badRequest",
      `Could not parse arguments for tool "${toolName}": ${String(err)}`,
      { provider: "claude", cause: err },
    );
  }
}

function toStopReason(stopReason: string | null, sawToolCall: boolean): StopReason {
  if (sawToolCall || stopReason === "tool_use") return "tool_use";
  if (stopReason === "max_tokens") return "truncated";
  return "end";
}

function toClaudeTool(tool: ToolSpec): Anthropic.Tool {
  return {
    name: tool.name,
    description: tool.description,
    input_schema: tool.parameters as Anthropic.Tool.InputSchema,
  };
}

function toClaudeMessages(history: Turn[]): Anthropic.MessageParam[] {
  const messages: Anthropic.MessageParam[] = [];

  for (const turn of history) {
    const content: Anthropic.ContentBlockParam[] = [];

    for (const part of turn.parts) {
      switch (part.type) {
        case "text":
          if (part.text) content.push({ type: "text", text: part.text });
          break;
        case "tool_call":
          content.push({ type: "tool_use", id: part.id, name: part.name, input: part.input });
          break;
        case "tool_result":
          content.push({
            type: "tool_result",
            tool_use_id: part.id,
            content: part.output,
            ...(part.isError ? { is_error: true } : {}),
          });
          break;
      }
    }

    if (content.length === 0) continue;
    messages.push({ role: turn.role, content });
  }

  return messages;
}

function translateClaudeError(err: unknown): ProviderError {
  if (err instanceof ProviderError) return err;

  if (err instanceof Anthropic.APIError) {
    const message = err.message ?? "";
    const quotaHint = /credit|balance|quota|spend/i.test(message);
    const status = err.status ?? 0;
    return new ProviderError(kindFromStatus(status, quotaHint), message || `Claude returned ${status}`, {
      provider: "claude",
      cause: err,
    });
  }

  if (err instanceof Error) {
    if (err.name === "AbortError") {
      return new ProviderError("network", "Request cancelled.", { provider: "claude", cause: err });
    }
    if (/fetch failed|ENOTFOUND|ECONNREFUSED|ETIMEDOUT|network/i.test(err.message)) {
      return new ProviderError("network", err.message, { provider: "claude", cause: err });
    }
    return new ProviderError("unknown", err.message, { provider: "claude", cause: err });
  }

  return new ProviderError("unknown", String(err), { provider: "claude" });
}
