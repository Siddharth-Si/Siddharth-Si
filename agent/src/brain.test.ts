/**
 * Tier 1 + the loop machinery Tier 2 will lean on.
 *
 * Everything here runs offline against FakeProvider — no API key, no network, no free-tier
 * quota burned. A test suite that spent real requests against a rate-limited tier would
 * make the tier unusable for its actual purpose.
 */

import { describe, expect, it } from "vitest";

import { converse, type BrainDeps, type BrainEvent } from "./brain.js";
import { ProviderError } from "./errors.js";
import { allowAllConfirmer, nullAuditLog, type Confirmer } from "./ports.js";
import { FakeProvider } from "./providers/fake.js";
import { ToolRegistry, type Tool } from "./registry.js";
import type { Turn } from "./types.js";

function deps(overrides: Partial<BrainDeps> & { provider: FakeProvider }): BrainDeps {
  return {
    registry: new ToolRegistry(),
    confirmer: allowAllConfirmer,
    audit: nullAuditLog,
    policy: {
      confirmWrites: true,
      confirmReads: false,
      alwaysConfirm: [],
      backgroundTimeoutSeconds: 5,
    },
    system: () => "You are a test assistant.",
    maxToolIterations: 8,
    ...overrides,
  };
}

/** Drain a conversation into its events plus the returned history. */
async function drain(
  gen: AsyncGenerator<BrainEvent, Turn[], undefined>,
): Promise<{ events: BrainEvent[]; history: Turn[] }> {
  const events: BrainEvent[] = [];
  let next = await gen.next();
  while (!next.done) {
    events.push(next.value);
    next = await gen.next();
  }
  return { events, history: next.value };
}

function textOf(events: BrainEvent[]): string {
  return events
    .filter((e): e is Extract<BrainEvent, { type: "text" }> => e.type === "text")
    .map((e) => e.text)
    .join("");
}

/** A minimal tool that records what it was called with. */
function spyTool(opts: {
  name?: string;
  mutates: boolean;
  result?: string;
  throws?: string;
}): Tool<{ value?: string }> & { calls: { value?: string }[] } {
  const calls: { value?: string }[] = [];
  return {
    calls,
    name: opts.name ?? "spy",
    description: "A test tool.",
    parameters: { type: "object", properties: { value: { type: "string" } } },
    mutates: opts.mutates,
    describe: (input) => `Spy with ${input.value ?? "nothing"}`,
    async run(input) {
      calls.push(input);
      if (opts.throws) throw new Error(opts.throws);
      return opts.result ?? "done";
    },
  };
}

describe("converse — the brain", () => {
  it("streams text and returns history containing both turns", async () => {
    const provider = new FakeProvider([{ text: "Morning. Two things today." }]);
    const { events, history } = await drain(converse("what's on?", [], deps({ provider })));

    expect(textOf(events)).toBe("Morning. Two things today.");
    expect(history).toHaveLength(2);
    expect(history[0]).toEqual({
      role: "user",
      parts: [{ type: "text", text: "what's on?" }],
    });
    expect(history[1]?.role).toBe("assistant");
  });

  it("carries prior turns back to the provider, which is what 'it remembers' means", async () => {
    const provider = new FakeProvider([{ text: "First." }, { text: "Second." }]);
    const d = deps({ provider });

    const first = await drain(converse("one", [], d));
    await drain(converse("two", first.history, d));

    // The second request must contain the whole conversation so far: user, assistant, user.
    const secondRequest = provider.requests[1];
    expect(secondRequest?.history).toHaveLength(3);
    expect(secondRequest?.history[0]?.parts[0]).toEqual({ type: "text", text: "one" });
    expect(secondRequest?.history[2]?.parts[0]).toEqual({ type: "text", text: "two" });
  });

  it("runs a tool, feeds the result back, and lets the model answer with it", async () => {
    const tool = spyTool({ mutates: false, result: "18 degrees and raining" });
    const registry = new ToolRegistry().register(tool);
    const provider = new FakeProvider([
      { toolCalls: [{ name: "spy", input: { value: "weather" } }] },
      { text: "Eighteen and raining." },
    ]);

    const { events } = await drain(
      converse("weather?", [], deps({ provider, registry })),
    );

    expect(tool.calls).toEqual([{ value: "weather" }]);
    expect(textOf(events)).toBe("Eighteen and raining.");

    // The tool's output must reach the model, or the second turn is answering blind.
    const followUp = provider.requests[1];
    const resultTurn = followUp?.history.at(-1);
    expect(resultTurn?.parts[0]).toMatchObject({
      type: "tool_result",
      output: "18 degrees and raining",
      isError: false,
    });
  });

  it("returns all parallel tool results in ONE turn", async () => {
    // Splitting results across turns is accepted by both providers but quietly teaches the
    // model to stop making parallel calls, costing a round trip on every later request.
    const registry = new ToolRegistry()
      .register(spyTool({ name: "alpha", mutates: false }))
      .register(spyTool({ name: "beta", mutates: false }));
    const provider = new FakeProvider([
      {
        toolCalls: [
          { name: "alpha", input: {} },
          { name: "beta", input: {} },
        ],
      },
      { text: "Both done." },
    ]);

    await drain(converse("go", [], deps({ provider, registry })));

    const resultTurn = provider.requests[1]?.history.at(-1);
    expect(resultTurn?.role).toBe("user");
    expect(resultTurn?.parts).toHaveLength(2);
  });

  it("hands a failing tool back to the model as an error instead of crashing", async () => {
    const registry = new ToolRegistry().register(
      spyTool({ mutates: false, throws: "calendar unavailable" }),
    );
    const provider = new FakeProvider([
      { toolCalls: [{ name: "spy", input: {} }] },
      { text: "I couldn't reach your calendar." },
    ]);

    const { events } = await drain(converse("what's on?", [], deps({ provider, registry })));

    const end = events.find((e) => e.type === "tool_end");
    expect(end).toMatchObject({ isError: true, output: "calendar unavailable" });
    expect(textOf(events)).toBe("I couldn't reach your calendar.");
  });

  it("tells the model when it invents a tool that doesn't exist", async () => {
    const provider = new FakeProvider([
      { toolCalls: [{ name: "teleport", input: {} }] },
      { text: "I can't do that." },
    ]);

    const { events } = await drain(converse("teleport me", [], deps({ provider })));

    const end = events.find((e) => e.type === "tool_end");
    expect(end).toMatchObject({ isError: true });
    expect((end as Extract<BrainEvent, { type: "tool_end" }>).output).toContain("teleport");
  });

  it("stops at the iteration limit rather than looping forever", async () => {
    const registry = new ToolRegistry().register(spyTool({ mutates: false }));
    // A model that asks for a tool every single time — the runaway-loop scenario.
    const provider = new FakeProvider(
      Array.from({ length: 10 }, () => ({ toolCalls: [{ name: "spy", input: {} }] })),
    );

    const { events } = await drain(
      converse("loop", [], deps({ provider, registry, maxToolIterations: 3 })),
    );

    expect(events.at(-1)).toEqual({ type: "done", stopReason: "iteration_limit" });
    expect(provider.requests).toHaveLength(3);
  });
});

describe("the confirmation gate", () => {
  it("asks before a mutating tool and runs it on approval", async () => {
    const tool = spyTool({ mutates: true });
    const registry = new ToolRegistry().register(tool);
    const provider = new FakeProvider([
      { toolCalls: [{ name: "spy", input: { value: "x" } }] },
      { text: "Sent." },
    ]);

    const { events } = await drain(converse("send it", [], deps({ provider, registry })));

    expect(events.some((e) => e.type === "tool_pending")).toBe(true);
    expect(tool.calls).toHaveLength(1);
  });

  it("does NOT run the tool when declined, and tells the model it didn't happen", async () => {
    const tool = spyTool({ mutates: true });
    const registry = new ToolRegistry().register(tool);
    const decline: Confirmer = { confirm: async () => false };
    const provider = new FakeProvider([
      { toolCalls: [{ name: "spy", input: { value: "x" } }] },
      { text: "Okay, I haven't sent it." },
    ]);

    const { events } = await drain(
      converse("send it", [], deps({ provider, registry, confirmer: decline })),
    );

    expect(tool.calls).toHaveLength(0);
    expect(events.some((e) => e.type === "tool_declined")).toBe(true);

    // Flagged as an error so the model can't mistake a refusal for a success and then
    // cheerfully report that it sent something it never sent.
    const resultTurn = provider.requests[1]?.history.at(-1);
    expect(resultTurn?.parts[0]).toMatchObject({ type: "tool_result", isError: true });
  });

  it("lets read-only tools run ungated by default", async () => {
    const tool = spyTool({ mutates: false });
    const registry = new ToolRegistry().register(tool);
    const provider = new FakeProvider([
      { toolCalls: [{ name: "spy", input: {} }] },
      { text: "Nothing on today." },
    ]);

    const { events } = await drain(converse("what's on?", [], deps({ provider, registry })));

    expect(events.some((e) => e.type === "tool_pending")).toBe(false);
    expect(tool.calls).toHaveLength(1);
  });

  it("gates reads too when confirmReads is on", async () => {
    const tool = spyTool({ mutates: false });
    const registry = new ToolRegistry().register(tool);
    const provider = new FakeProvider([
      { toolCalls: [{ name: "spy", input: {} }] },
      { text: "Done." },
    ]);

    const { events } = await drain(
      converse("look", [], deps({
        provider,
        registry,
        policy: {
          confirmWrites: true,
          confirmReads: true,
          alwaysConfirm: [],
          backgroundTimeoutSeconds: 5,
        },
      })),
    );

    expect(events.some((e) => e.type === "tool_pending")).toBe(true);
  });

  it("never lets one approval carry over to the next action", async () => {
    const tool = spyTool({ mutates: true });
    const registry = new ToolRegistry().register(tool);
    let asked = 0;
    const counting: Confirmer = {
      confirm: async () => {
        asked += 1;
        return true;
      },
    };
    const provider = new FakeProvider([
      { toolCalls: [{ name: "spy", input: { value: "a" } }] },
      { toolCalls: [{ name: "spy", input: { value: "b" } }] },
      { text: "Both sent." },
    ]);

    await drain(converse("send both", [], deps({ provider, registry, confirmer: counting })));

    expect(asked).toBe(2);
  });

  it("passes a timeout for background actions so the scheduler can't deadlock", async () => {
    const registry = new ToolRegistry().register(spyTool({ mutates: true }));
    const seen: (number | undefined)[] = [];
    const capturing: Confirmer = {
      confirm: async (req) => {
        seen.push(req.timeoutSeconds);
        return false;
      },
    };
    const provider = new FakeProvider([
      { toolCalls: [{ name: "spy", input: {} }] },
      { text: "Left it." },
    ]);

    await drain(
      converse("check", [], deps({
        provider,
        registry,
        confirmer: capturing,
        origin: "background",
      })),
    );

    expect(seen).toEqual([5]);
  });
});

describe("failure handling", () => {
  it("surfaces quota exhaustion as a calm sentence, not a crash", async () => {
    const provider = new FakeProvider([
      {
        error: new ProviderError("quota", "429 quota exceeded per day", {
          provider: "gemini",
          retryAfterSeconds: 3600,
        }),
      },
    ]);

    const { events, history } = await drain(converse("hello", [], deps({ provider })));

    const error = events.find((e) => e.type === "error");
    expect(error).toBeDefined();
    expect((error as Extract<BrainEvent, { type: "error" }>).message).toContain("free quota");
    // The user's turn is preserved so the conversation isn't lost along with the request.
    expect(history).toHaveLength(1);
  });

  it("classifies a network failure as retryable", async () => {
    const provider = new FakeProvider([
      { error: new ProviderError("network", "fetch failed", { provider: "gemini" }) },
    ]);

    const { events } = await drain(converse("hello", [], deps({ provider })));
    const error = events.find((e) => e.type === "error") as Extract<
      BrainEvent,
      { type: "error" }
    >;

    expect(error.error.retryable).toBe(true);
    expect(error.message).not.toMatch(/stack|Error:/i);
  });
});
