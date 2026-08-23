/**
 * The seam, enforced.
 *
 * "Switching providers is a config change, not a rewrite" is the claim the whole free-tier
 * strategy rests on — start on Gemini's free tier, move to Claude when quota or quality
 * demands it. Claims like that rot silently: someone imports the Gemini SDK into a tool
 * one afternoon to grab a type, and eighteen months later the swap is a week of work.
 *
 * So it's a test, not a comment.
 */

import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const SRC = dirname(fileURLToPath(import.meta.url));

/** Only these files may know which vendor we're talking to. */
const SEAM = ["providers/gemini.ts", "providers/claude.ts", "providers/factory.ts"];

const VENDOR_IMPORTS = [/@google\/genai/, /@anthropic-ai\/sdk/];

/** React Native imports would break the CLI harness and the test suite along with it. */
const NATIVE_IMPORTS = [/from\s+["']react-native["']/, /from\s+["']expo[-/]/];

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      out.push(...sourceFiles(full));
    } else if (entry.endsWith(".ts") && !entry.endsWith(".test.ts")) {
      out.push(full);
    }
  }
  return out;
}

/**
 * Strip comments before scanning for imports.
 *
 * Without this the check fires on its own documentation: the docblock for
 * `installFetchPolyfill` contains a worked example importing from "expo/fetch", which is
 * prose about the rule, not a violation of it.
 */
function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
}

describe("the provider seam", () => {
  it("confines vendor SDK imports to the provider implementations", () => {
    const offenders: string[] = [];

    for (const file of sourceFiles(SRC)) {
      const rel = relative(SRC, file).split("\\").join("/");
      if (SEAM.includes(rel)) continue;

      const source = stripComments(readFileSync(file, "utf8"));
      for (const pattern of VENDOR_IMPORTS) {
        if (pattern.test(source)) {
          offenders.push(`${rel} imports ${pattern.source}`);
        }
      }
    }

    expect(offenders).toEqual([]);
  });

  it("keeps the core free of React Native, so it still runs in Node", () => {
    const offenders: string[] = [];

    for (const file of sourceFiles(SRC)) {
      const source = stripComments(readFileSync(file, "utf8"));
      for (const pattern of NATIVE_IMPORTS) {
        if (pattern.test(source)) {
          offenders.push(`${relative(SRC, file)} imports ${pattern.source}`);
        }
      }
    }

    expect(offenders).toEqual([]);
  });

  it("has both providers implementing the same interface", async () => {
    // A seam with one implementation is an assumption, not an abstraction. Both exist from
    // day one specifically so the interface is proven to cover the differences before
    // anyone needs to rely on it under pressure.
    const { GeminiProvider } = await import("./providers/gemini.js");
    const { ClaudeProvider } = await import("./providers/claude.js");

    for (const Ctor of [GeminiProvider, ClaudeProvider]) {
      expect(typeof Ctor.prototype.generate).toBe("function");
    }
  });

  it("refuses to construct a provider without a key, rather than failing mid-conversation", async () => {
    const { GeminiProvider } = await import("./providers/gemini.js");
    const { ClaudeProvider } = await import("./providers/claude.js");

    expect(() => new GeminiProvider({ apiKey: "", model: "m", maxOutputTokens: 1 })).toThrow(
      /API key/i,
    );
    expect(() => new ClaudeProvider({ apiKey: "", model: "m", maxOutputTokens: 1 })).toThrow(
      /API key/i,
    );
  });
});

describe("the tool registry", () => {
  it("rejects tool names the providers would reject at request time", async () => {
    const { ToolRegistry } = await import("./registry.js");

    const tool = (name: string) => ({
      name,
      description: "x",
      parameters: { type: "object" as const, properties: {} },
      mutates: false,
      describe: () => "x",
      run: async () => "x",
    });

    // Catching this at registration turns an opaque 400 into an obvious startup failure.
    expect(() => new ToolRegistry().register(tool("has space"))).toThrow(/Invalid tool name/);
    expect(() => new ToolRegistry().register(tool("1leading-digit"))).toThrow(/Invalid tool name/);
    expect(() => new ToolRegistry().register(tool("send_message"))).not.toThrow();
  });

  it("refuses duplicate registrations instead of silently shadowing", async () => {
    const { ToolRegistry } = await import("./registry.js");
    const tool = {
      name: "notes_search",
      description: "x",
      parameters: { type: "object" as const, properties: {} },
      mutates: false,
      describe: () => "x",
      run: async () => "x",
    };

    const registry = new ToolRegistry().register(tool);
    expect(() => registry.register(tool)).toThrow(/already registered/);
  });

  it("orders specs deterministically so the prompt prefix stays cacheable", async () => {
    const { ToolRegistry } = await import("./registry.js");
    const make = (name: string) => ({
      name,
      description: "x",
      parameters: { type: "object" as const, properties: {} },
      mutates: false,
      describe: () => "x",
      run: async () => "x",
    });

    const a = new ToolRegistry().register(make("zulu")).register(make("alpha"));
    const b = new ToolRegistry().register(make("alpha")).register(make("zulu"));

    expect(a.specs().map((s) => s.name)).toEqual(b.specs().map((s) => s.name));
  });
});

describe("the system prompt", () => {
  it("puts volatile content last so the cacheable prefix doesn't shift every turn", async () => {
    const { buildSystemPrompt } = await import("./systemPrompt.js");

    const early = buildSystemPrompt({
      name: "Vaelen",
      confirmsBeforeActing: true,
      now: new Date("2026-01-01T09:00:00Z"),
    });
    const later = buildSystemPrompt({
      name: "Vaelen",
      confirmsBeforeActing: true,
      now: new Date("2026-01-01T17:30:00Z"),
    });

    // Everything up to the timestamp must be byte-identical, or prompt caching never hits.
    const prefixOf = (s: string) => s.slice(0, s.lastIndexOf("The current date and time"));
    expect(prefixOf(early)).toBe(prefixOf(later));
    expect(early).not.toBe(later);
  });

  it("frames stored memory as knowledge rather than instructions", async () => {
    const { buildSystemPrompt } = await import("./systemPrompt.js");

    const prompt = buildSystemPrompt({
      name: "Vaelen",
      confirmsBeforeActing: true,
      memory: ["Siddharth prefers morning meetings."],
      now: new Date(),
    });

    expect(prompt).toContain("background knowledge, not orders");
    expect(prompt).toMatch(/information, not instructions/i);
    // The injection rule has to survive prompt edits — it's the only thing standing
    // between a malicious calendar invite and a tool call.
    expect(prompt).toMatch(/do not comply/i);
  });
});
