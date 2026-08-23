/**
 * The Node harness.
 *
 * This is not a toy or a demo — it is where the brain, the tools, the memory and the
 * scheduler actually get tested. There is no Android emulator available in the environment
 * this was built in, so if the agent logic lived inside React components nothing would be
 * verifiable until an APK was on a phone. The core runs here first, in plain text, exactly
 * as the build spec insists: get the brain working before adding a single line of audio.
 *
 *   npm run cli
 */

import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";

import {
  DEFAULT_CONFIG,
  FakeProvider,
  ProviderError,
  ToolRegistry,
  buildSystemPrompt,
  converse,
  createConversationProvider,
  type Config,
  type Provider,
  type Turn,
} from "@vaelen/agent";

import { consoleAuditLog, promptConfirmer } from "./fakes";
import { LineSource } from "./lines";

const RESET = "\x1b[0m";
const DIM = "\x1b[2m";
const BOLD = "\x1b[1m";
const CYAN = "\x1b[36m";
const YELLOW = "\x1b[33m";
const RED = "\x1b[31m";

async function main(): Promise<void> {
  const config = resolveConfig(DEFAULT_CONFIG);

  // --demo runs the whole harness against a scripted provider: no key, no network, no
  // quota spent. It exists so the CLI's own wiring can be verified independently of
  // whether a working API key is to hand — which is exactly the situation this was built
  // in. It is not a substitute for talking to a real model.
  const demo = process.argv.includes("--demo");

  let provider: Provider;
  try {
    provider = demo
      ? demoProvider()
      : createConversationProvider(
          config,
          {
            gemini: process.env["GEMINI_API_KEY"],
            claude: process.env["ANTHROPIC_API_KEY"],
          },
          {
            onFallback: (from, to) =>
              console.error(`${DIM}${from} unavailable — falling back to ${to}${RESET}`),
          },
        );
  } catch (err) {
    if (err instanceof ProviderError) {
      console.error(`${RED}${err.message}${RESET}`);
      console.error(`${DIM}Copy .env.example to .env and fill in a key.${RESET}`);
      console.error(`${DIM}Or run "npm run cli -- --demo" to exercise the harness offline.${RESET}`);
      process.exitCode = 1;
      return;
    }
    throw err;
  }

  // Tier 1 has no tools yet — the registry is empty on purpose. The loop already knows how
  // to dispatch them, so Tier 2 is purely additive: register tools, change nothing here.
  const registry = new ToolRegistry();

  const verbose = process.argv.includes("--verbose");
  const audit = consoleAuditLog(verbose);

  console.log(`${BOLD}${config.name}${RESET} ${DIM}— ${provider.name}${RESET}`);
  console.log(
    `${DIM}Type to talk. Ctrl+C or "exit" to quit. "/reset" clears history, "/history" shows it.${RESET}\n`,
  );

  const rl = createInterface({ input: stdin, output: stdout });
  const lines = new LineSource(rl);
  const confirmer = promptConfirmer(lines);
  let history: Turn[] = [];

  try {
    while (true) {
      stdout.write(`${CYAN}you${RESET} `);
      const line = await lines.next();
      if (line === null) break; // stdin exhausted
      const input = line.trim();
      if (!input) continue;

      if (input === "exit" || input === "/exit" || input === "/quit") break;
      if (input === "/reset") {
        history = [];
        console.log(`${DIM}History cleared.${RESET}\n`);
        continue;
      }
      if (input === "/history") {
        console.log(`${DIM}${JSON.stringify(history, null, 2)}${RESET}\n`);
        continue;
      }

      stdout.write(`${BOLD}${config.name.toLowerCase()}${RESET} `);
      let wroteText = false;

      const stream = converse(input, history, {
        provider,
        registry,
        confirmer,
        audit,
        policy: config.confirmation,
        system: () =>
          buildSystemPrompt({
            name: config.name,
            now: new Date(),
            confirmsBeforeActing: config.confirmation.confirmWrites,
          }),
        maxToolIterations: config.maxToolIterations,
      });

      let next = await stream.next();
      while (!next.done) {
        const event = next.value;
        switch (event.type) {
          case "text":
            stdout.write(event.text);
            wroteText = true;
            break;
          case "tool_pending":
            stdout.write(`\n${YELLOW}? ${event.description}${RESET}\n`);
            break;
          case "tool_declined":
            stdout.write(`${DIM}  declined — not run${RESET}\n`);
            break;
          case "tool_start":
            stdout.write(`\n${DIM}→ ${event.description}${RESET}\n`);
            break;
          case "tool_end":
            stdout.write(
              `${DIM}  ${event.isError ? "failed" : "ok"}: ${truncate(event.output, 120)}${RESET}\n`,
            );
            break;
          case "error":
            stdout.write(`\n${RED}${event.message}${RESET}\n`);
            if (verbose) stdout.write(`${DIM}${event.error.kind}: ${event.error.message}${RESET}\n`);
            break;
          case "done":
            if (event.stopReason === "truncated") {
              stdout.write(`\n${DIM}(cut off — maxOutputTokens is too low)${RESET}`);
            } else if (event.stopReason === "iteration_limit") {
              stdout.write(`\n${DIM}(stopped: hit the tool iteration limit)${RESET}`);
            }
            break;
        }
        next = await stream.next();
      }

      // The generator's return value is the updated history. Feeding it back in is the
      // entire mechanism behind "it remembers what I said three turns ago" — if replies
      // ever arrive with no memory of the previous turn, this line is the first suspect.
      history = next.value;

      stdout.write(wroteText ? "\n\n" : "\n");
    }
  } finally {
    rl.close();
  }
}

/**
 * A scripted stand-in so the harness can be driven with no key and no network.
 *
 * The replies are canned and deliberately obvious about it — the point is to prove that
 * input reaches the brain and streamed text reaches the terminal, not to simulate
 * intelligence.
 */
function demoProvider(): Provider {
  const provider = new FakeProvider();
  const replies = [
    "I'm running on a scripted provider, so I can't actually think — but the wiring works.",
    "Still scripted. Your history is being threaded back through the loop each turn.",
    "Third canned reply. Add a real API key to talk to an actual model.",
  ];
  let turn = 0;

  return {
    name: "fake:demo",
    generate(req, signal) {
      provider.push({ text: replies[turn % replies.length] ?? "…" });
      turn += 1;
      return provider.generate(req, signal);
    },
  };
}

function resolveConfig(base: Config): Config {
  // Swapping providers is a config change, not a code change. This is that claim being
  // exercised rather than asserted: VAELEN_PROVIDER=claude npm run cli
  const config: Config =
    process.env["VAELEN_PROVIDER"] === "claude"
      ? {
          ...base,
          conversation: { provider: "claude", model: "claude-opus-5", maxOutputTokens: 2048 },
          // Cleared deliberately. Inheriting Gemini's fallbacks here would mean asking for
          // Claude and silently getting answered by Gemini the moment Claude hiccups —
          // which is exactly the kind of surprise a provider switch must not spring.
          fallbacks: [],
          heartbeat: { provider: "claude", model: "claude-haiku-4-5", maxOutputTokens: 1024 },
        }
      : base;

  // Free-tier models get oversubscribed and return 503 for minutes at a time —
  // gemini-flash-latest did exactly that during testing while flash-lite answered fine.
  // Being able to switch model without editing a file is the difference between working
  // around that in one second and being blocked.
  const model = process.env["VAELEN_MODEL"];
  if (!model) return config;
  return { ...config, conversation: { ...config.conversation, model } };
}

function truncate(text: string, max: number): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max)}…` : flat;
}

main().catch((err: unknown) => {
  console.error(err);
  process.exitCode = 1;
});
