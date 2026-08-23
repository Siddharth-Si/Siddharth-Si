/**
 * The conversation loop. One brain, many ways in.
 *
 * A typed turn, a spoken turn, and a turn the heartbeat starts on its own all call
 * `converse`. If the agent logic ever gets written a second time — a voice path that
 * duplicates the text path — that's the bug this file exists to prevent.
 *
 * The loop is deliberately small and readable. It streams text out as it arrives (so
 * speech can start on the first finished sentence rather than the last), allows the model
 * several tool calls in a row before it answers, and routes every tool through the
 * confirmation gate on the way.
 */

import { ProviderError } from "./errors.js";
import type { AuditLog, Confirmer } from "./ports.js";
import type { ToolRegistry } from "./registry.js";
import type { Part, Provider, StopReason, ToolCallPart, ToolResultPart, Turn } from "./types.js";

export interface ConfirmationPolicy {
  confirmWrites: boolean;
  confirmReads: boolean;
  alwaysConfirm: string[];
  backgroundTimeoutSeconds: number;
}

export interface BrainDeps {
  provider: Provider;
  registry: ToolRegistry;
  confirmer: Confirmer;
  audit: AuditLog;
  policy: ConfirmationPolicy;
  /**
   * Built fresh each turn rather than passed as a string, because from Tier 4 it includes
   * stored memory that can change mid-conversation — the model should see a fact the moment
   * it's recorded, not on next launch.
   */
  system: () => string | Promise<string>;
  maxToolIterations: number;
  origin?: "conversation" | "background";
  signal?: AbortSignal;
}

/** What the UI (or the CLI, or the speaker) consumes. */
export type BrainEvent =
  | { type: "text"; text: string }
  | { type: "tool_pending"; name: string; description: string }
  | { type: "tool_declined"; name: string; description: string }
  | { type: "tool_start"; name: string; description: string }
  | { type: "tool_end"; name: string; output: string; isError: boolean }
  | { type: "error"; error: ProviderError; message: string }
  | { type: "done"; stopReason: StopReason | "iteration_limit" };

/**
 * Run one exchange.
 *
 * Yields events as they happen and returns the updated history, so the caller can persist
 * it or hand it straight back on the next turn. Errors are yielded, never thrown: a
 * daily-driver assistant has to shrug off a dropped connection or an exhausted quota with
 * a sentence, not a stack trace.
 */
export async function* converse(
  input: string,
  history: Turn[],
  deps: BrainDeps,
): AsyncGenerator<BrainEvent, Turn[], undefined> {
  const origin = deps.origin ?? "conversation";
  const working: Turn[] = [...history, { role: "user", parts: [{ type: "text", text: input }] }];
  const system = await deps.system();
  const tools = deps.registry.specs();

  for (let iteration = 0; iteration < deps.maxToolIterations; iteration++) {
    let text = "";
    const toolCalls: ToolCallPart[] = [];
    let stopReason: StopReason = "end";

    try {
      for await (const event of deps.provider.generate(
        { system, history: working, tools },
        deps.signal,
      )) {
        switch (event.type) {
          case "text":
            text += event.text;
            yield { type: "text", text: event.text };
            break;
          case "tool_call":
            toolCalls.push({
              type: "tool_call",
              id: event.id,
              name: event.name,
              input: event.input,
            });
            break;
          case "done":
            stopReason = event.stopReason;
            break;
        }
      }
    } catch (err) {
      const error =
        err instanceof ProviderError
          ? err
          : new ProviderError("unknown", String(err), { provider: deps.provider.name, cause: err });

      await deps.audit.record({
        at: new Date(),
        kind: "provider_error",
        summary: `${error.kind}: ${error.message}`,
        detail: { provider: deps.provider.name, retryable: error.retryable },
      });

      yield { type: "error", error, message: error.userMessage() };
      return working;
    }

    const assistantParts: Part[] = [];
    if (text) assistantParts.push({ type: "text", text });
    assistantParts.push(...toolCalls);
    if (assistantParts.length > 0) {
      working.push({ role: "assistant", parts: assistantParts });
    }

    if (stopReason !== "tool_use" || toolCalls.length === 0) {
      yield { type: "done", stopReason };
      return working;
    }

    const results: ToolResultPart[] = [];
    for (const call of toolCalls) {
      yield* runOneTool(call, results, deps, origin);
    }

    // Every tool_result for a round goes back in a single turn. Splitting them across
    // turns is accepted by both providers but teaches the model to stop calling tools in
    // parallel, which costs a round trip on every future multi-tool request.
    working.push({ role: "user", parts: results });
  }

  // Ran out of iterations. Not fatal — the model gets no further turn, but the user gets
  // whatever was said and a clear signal rather than a silent truncation.
  await deps.audit.record({
    at: new Date(),
    kind: "turn",
    summary: `Hit the ${deps.maxToolIterations}-iteration tool limit.`,
  });
  yield { type: "done", stopReason: "iteration_limit" };
  return working;
}

async function* runOneTool(
  call: ToolCallPart,
  results: ToolResultPart[],
  deps: BrainDeps,
  origin: "conversation" | "background",
): AsyncGenerator<BrainEvent, void, undefined> {
  const tool = deps.registry.get(call.name);

  // The model asked for a tool that doesn't exist. Tell it so, in words, and let it
  // recover — that's a far better outcome than throwing, and it happens for real when a
  // tool is renamed while a conversation is in flight.
  if (!tool) {
    const output = `No tool named "${call.name}" exists. Available tools: ${
      deps.registry.specs().map((s) => s.name).join(", ") || "(none)"
    }.`;
    results.push({ type: "tool_result", id: call.id, name: call.name, output, isError: true });
    yield { type: "tool_end", name: call.name, output, isError: true };
    return;
  }

  let description: string;
  try {
    description = tool.describe(call.input as never);
  } catch {
    // A tool whose describe() throws usually means the model sent malformed arguments.
    // Fall back to something honest rather than letting the gate show nothing.
    description = `Run ${tool.name} with ${JSON.stringify(call.input)}`;
  }

  await deps.audit.record({
    at: new Date(),
    kind: "tool_call",
    summary: description,
    detail: { tool: tool.name, input: call.input, origin },
  });

  if (needsConfirmation(tool.mutates, tool.name, deps.policy)) {
    yield { type: "tool_pending", name: tool.name, description };

    const approved = await deps.confirmer.confirm({
      toolName: tool.name,
      description,
      origin,
      // A background action that blocks forever on a tap nobody is there to give would
      // deadlock the scheduler — and you would not notice until you wondered why the
      // assistant had gone quiet. Time out into "do nothing", always.
      ...(origin === "background"
        ? { timeoutSeconds: deps.policy.backgroundTimeoutSeconds }
        : {}),
    });

    await deps.audit.record({
      at: new Date(),
      kind: "confirmation",
      summary: `${approved ? "Approved" : "Declined"}: ${description}`,
      detail: { tool: tool.name, origin },
    });

    if (!approved) {
      // Reported as an error so the model treats it as "this did not happen" and responds
      // accordingly, rather than confirming an action it never performed.
      const output = `The user declined this action: ${description}. It was not performed.`;
      results.push({ type: "tool_result", id: call.id, name: tool.name, output, isError: true });
      yield { type: "tool_declined", name: tool.name, description };
      return;
    }
  }

  yield { type: "tool_start", name: tool.name, description };

  let output: string;
  let isError = false;
  try {
    output = await tool.run(call.input as never, {
      origin,
      ...(deps.signal ? { signal: deps.signal } : {}),
    });
  } catch (err) {
    isError = true;
    output = err instanceof Error ? err.message : String(err);
  }

  await deps.audit.record({
    at: new Date(),
    kind: "tool_result",
    summary: `${tool.name} ${isError ? "failed" : "ok"}`,
    detail: { tool: tool.name, isError, output: output.slice(0, 500) },
  });

  results.push({ type: "tool_result", id: call.id, name: tool.name, output, isError });
  yield { type: "tool_end", name: tool.name, output, isError };
}

function needsConfirmation(
  mutates: boolean,
  name: string,
  policy: ConfirmationPolicy,
): boolean {
  if (policy.alwaysConfirm.includes(name)) return true;
  if (mutates) return policy.confirmWrites;
  return policy.confirmReads;
}
