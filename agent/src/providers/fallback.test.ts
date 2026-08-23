/**
 * The fallback chain exists because the free tier's popular models are genuinely
 * unreliable — two of three real requests came back 503. These tests pin down when it
 * moves on and, more importantly, when it must not.
 */

import { describe, expect, it } from "vitest";

import { ProviderError } from "../errors";
import type { GenerateRequest, Provider, StreamEvent } from "../types";
import { FallbackProvider } from "./fallback";
import { FakeProvider } from "./fake";

const request: GenerateRequest = {
  system: "test",
  history: [{ role: "user", parts: [{ type: "text", text: "hello" }] }],
  tools: [],
};

async function collect(provider: Provider): Promise<StreamEvent[]> {
  const events: StreamEvent[] = [];
  for await (const event of provider.generate(request)) events.push(event);
  return events;
}

function textOf(events: StreamEvent[]): string {
  return events
    .filter((e): e is Extract<StreamEvent, { type: "text" }> => e.type === "text")
    .map((e) => e.text)
    .join("");
}

/** Fails before emitting anything — the case worth falling over for. */
function failsWith(error: ProviderError, name = "failing"): Provider {
  return {
    name,
    // eslint-disable-next-line require-yield
    async *generate() {
      throw error;
    },
  };
}

/** Emits some text and *then* dies — the case where falling over would duplicate. */
function failsMidStream(error: ProviderError, name = "flaky"): Provider {
  return {
    name,
    async *generate() {
      yield { type: "text", text: "You have two things " };
      throw error;
    },
  };
}

const overloaded = () =>
  new ProviderError("overloaded", "503 high demand", { provider: "gemini" });

describe("FallbackProvider", () => {
  it("uses the first provider when it works", async () => {
    const primary = new FakeProvider([{ text: "From flash." }]);
    const backup = new FakeProvider([{ text: "From lite." }]);

    const events = await collect(new FallbackProvider([primary, backup]));

    expect(textOf(events)).toBe("From flash.");
    expect(backup.requests).toHaveLength(0);
  });

  it("moves to the next provider on a 503", async () => {
    // The exact scenario from the screenshot: flash busy, lite fine.
    const backup = new FakeProvider([{ text: "From lite." }]);
    const chain = new FallbackProvider([failsWith(overloaded()), backup]);

    expect(textOf(await collect(chain))).toBe("From lite.");
    expect(backup.requests).toHaveLength(1);
  });

  it("does NOT fall over once text has been emitted", async () => {
    // The rule that keeps this safe. That text is already on screen and already being
    // spoken; restarting elsewhere would replay the answer from the beginning.
    const backup = new FakeProvider([{ text: "Completely different answer." }]);
    const chain = new FallbackProvider([failsMidStream(overloaded()), backup]);

    const events: StreamEvent[] = [];
    await expect(async () => {
      for await (const event of chain.generate(request)) events.push(event);
    }).rejects.toThrow(ProviderError);

    expect(textOf(events)).toBe("You have two things ");
    expect(backup.requests).toHaveLength(0);
  });

  it("never falls over on a bad API key", async () => {
    // Would fail identically on every provider. Retrying wastes quota and delays telling
    // the user the one thing they can actually fix.
    const backup = new FakeProvider([{ text: "unreachable" }]);
    const auth = new ProviderError("auth", "invalid key", { provider: "gemini" });
    const chain = new FallbackProvider([failsWith(auth), backup]);

    await expect(collect(chain)).rejects.toMatchObject({ kind: "auth" });
    expect(backup.requests).toHaveLength(0);
  });

  it("never falls over on a malformed request", async () => {
    const backup = new FakeProvider([{ text: "unreachable" }]);
    const bad = new ProviderError("badRequest", "bad schema", { provider: "gemini" });
    const chain = new FallbackProvider([failsWith(bad), backup]);

    await expect(collect(chain)).rejects.toMatchObject({ kind: "badRequest" });
    expect(backup.requests).toHaveLength(0);
  });

  it("walks the whole chain", async () => {
    const last = new FakeProvider([{ text: "Third time lucky." }]);
    const chain = new FallbackProvider([
      failsWith(overloaded(), "one"),
      failsWith(overloaded(), "two"),
      last,
    ]);

    expect(textOf(await collect(chain))).toBe("Third time lucky.");
  });

  it("surfaces the last error when everything is down", async () => {
    const chain = new FallbackProvider([
      failsWith(overloaded(), "one"),
      failsWith(new ProviderError("quota", "daily limit", { provider: "gemini" }), "two"),
    ]);

    // The final failure is what the user hears about, so it has to be the *last* one
    // rather than the first — "that's today's quota" is more useful than "busy".
    await expect(collect(chain)).rejects.toMatchObject({ kind: "quota" });
  });

  it("reports each fallover so it can be logged", async () => {
    const seen: string[] = [];
    const chain = new FallbackProvider(
      [failsWith(overloaded(), "flash"), new FakeProvider([{ text: "ok" }])],
      { onFallback: (from, to) => seen.push(`${from}->${to}`) },
    );

    await collect(chain);
    expect(seen).toEqual(["flash->fake"]);
  });

  it("passes tools and history through untouched", async () => {
    const backup = new FakeProvider([{ text: "ok" }]);
    const chain = new FallbackProvider([failsWith(overloaded()), backup]);

    await collect(chain);

    expect(backup.requests[0]?.history).toEqual(request.history);
    expect(backup.requests[0]?.system).toBe(request.system);
  });

  it("refuses to be constructed empty", () => {
    expect(() => new FallbackProvider([])).toThrow(/at least one/i);
  });

  it("names itself after the whole chain, for the audit log", () => {
    const chain = new FallbackProvider([
      new FakeProvider([{ text: "a" }]),
      new FakeProvider([{ text: "b" }]),
    ]);
    expect(chain.name).toBe("fake → fake");
  });
});
