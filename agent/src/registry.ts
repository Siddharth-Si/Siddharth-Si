/**
 * The tool registry — the thing this project extends forever.
 *
 * Adding a capability should mean writing one self-contained tool and registering it,
 * never editing the conversation loop. That single constraint is what will let the
 * AccessibilityService work (driving other apps) land later as one more family rather
 * than a rewrite.
 */

import type { JsonSchema, ToolSpec } from "./types.js";

export interface ToolContext {
  /** Where this call came from. Background calls can't block forever on a confirmation. */
  origin: "conversation" | "background";
  signal?: AbortSignal;
}

export interface Tool<Input = Record<string, unknown>> {
  name: string;
  /**
   * Written for the model to read, not for a compiler. "Look up what's on the calendar for
   * a given day" beats "getCalendar". Vague descriptions are the single most common reason
   * a model calls the wrong tool, or none at all.
   */
  description: string;
  parameters: JsonSchema;

  /**
   * Does this change anything — send, spend, delete, or alter state?
   *
   * Drives the confirmation gate. Declared per tool at the moment the tool is written,
   * which is the only time anyone actually knows the answer.
   */
  mutates: boolean;

  /**
   * A plain sentence describing what is about to happen, shown in the confirmation prompt
   * and written to the audit log. Must name specifics — "Send 'running late' to Raj",
   * not "Send a message". A confirmation you can't evaluate is not a confirmation.
   */
  describe(input: Input): string;

  /**
   * Do the thing. Return a string the model will read.
   *
   * Throwing is fine and expected: the registry catches it and hands the model a
   * plain-language error so it can explain or recover. A tool that crashes the loop is a
   * bug; a tool that fails and says why is working as designed.
   */
  run(input: Input, ctx: ToolContext): Promise<string>;
}

export class ToolRegistry {
  readonly #tools = new Map<string, Tool<never>>();

  register<Input>(tool: Tool<Input>): this {
    if (this.#tools.has(tool.name)) {
      throw new Error(`Tool "${tool.name}" is already registered.`);
    }
    validateName(tool.name);
    this.#tools.set(tool.name, tool as unknown as Tool<never>);
    return this;
  }

  registerAll(tools: Tool<never>[]): this {
    for (const tool of tools) this.register(tool);
    return this;
  }

  get(name: string): Tool<never> | undefined {
    return this.#tools.get(name);
  }

  has(name: string): boolean {
    return this.#tools.has(name);
  }

  get size(): number {
    return this.#tools.size;
  }

  /**
   * What the model sees. Sorted by name so the serialised tool list is byte-identical
   * between turns — an unstable ordering would silently break prompt caching on providers
   * that support it, and makes diffing two requests in the audit log needlessly hard.
   */
  specs(): ToolSpec[] {
    return [...this.#tools.values()]
      .map((tool) => ({
        name: tool.name,
        description: tool.description,
        parameters: tool.parameters,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }
}

/**
 * Both providers constrain tool names, and Gemini is the stricter of the two: letters,
 * digits, underscores, dots, colons and dashes, starting with a letter or underscore.
 * Catching this at registration turns a confusing runtime 400 into an obvious startup error.
 */
function validateName(name: string): void {
  if (!/^[A-Za-z_][A-Za-z0-9_.:-]{0,127}$/.test(name)) {
    throw new Error(
      `Invalid tool name "${name}": must start with a letter or underscore and contain ` +
        `only letters, digits, underscores, dots, colons or dashes (max 128 chars).`,
    );
  }
}
