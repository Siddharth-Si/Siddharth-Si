/**
 * A buffered line source.
 *
 * `readline.question()` registers a one-shot listener, so any line that arrives while no
 * question is pending is dropped on the floor. Interactively that never shows up — you
 * can't type faster than the prompt appears — but piping input (`printf '...' | npm run
 * cli`) delivers every line in a single chunk and all but the first vanish.
 *
 * It also solves a second problem: the conversation loop and the confirmation prompt both
 * need to read stdin. Two competing `question()` calls on one interface race each other.
 * Routing both through this queue means there is exactly one consumer.
 */

import type { Interface as ReadlineInterface } from "node:readline/promises";

export class LineSource {
  readonly #queue: string[] = [];
  readonly #waiting: ((line: string | null) => void)[] = [];
  #ended = false;

  constructor(rl: ReadlineInterface) {
    rl.on("line", (line: string) => {
      const waiter = this.#waiting.shift();
      if (waiter) waiter(line);
      else this.#queue.push(line);
    });

    rl.on("close", () => {
      this.#ended = true;
      // Wake everyone still waiting with null rather than leaving them pending forever —
      // a hung promise here would just look like a frozen prompt.
      while (this.#waiting.length > 0) this.#waiting.shift()?.(null);
    });
  }

  /** Next line, or null once input is exhausted. */
  async next(): Promise<string | null> {
    const queued = this.#queue.shift();
    if (queued !== undefined) return queued;
    if (this.#ended) return null;
    return new Promise<string | null>((resolve) => {
      this.#waiting.push(resolve);
    });
  }
}
