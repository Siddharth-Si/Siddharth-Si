/**
 * Node implementations of the ports.
 *
 * The confirmer prompts on the terminal instead of showing a modal; the audit log prints
 * instead of writing to the phone's storage. The agent core cannot tell the difference,
 * which is the point.
 */

import { stdout } from "node:process";

import type { AuditLog, Confirmer, ConfirmationRequest } from "@vaelen/agent";

import type { LineSource } from "./lines.js";

const RESET = "\x1b[0m";
const DIM = "\x1b[2m";
const YELLOW = "\x1b[33m";

/**
 * Terminal stand-in for the confirmation modal.
 *
 * Note what it does *not* do: remember an answer. Approving one action never pre-approves
 * the next, which is mildly more friction and is exactly what makes the assistant safe to
 * leave running.
 *
 * Anything other than an explicit yes is a no — including end-of-input. Defaulting to
 * "no" when the answer is unclear is the only safe direction for a gate that stands in
 * front of sending and deleting.
 */
export function promptConfirmer(lines: LineSource): Confirmer {
  return {
    async confirm(request: ConfirmationRequest): Promise<boolean> {
      stdout.write(`${YELLOW}  allow? [y/N] ${RESET}`);
      const answer = await withTimeout(lines.next(), request.timeoutSeconds);

      // Timed out: a background action nobody was present to approve. Do nothing — never
      // block the scheduler waiting on a person who isn't there.
      if (answer === TIMED_OUT) {
        stdout.write(`\n${DIM}  timed out — not run${RESET}\n`);
        return false;
      }

      if (answer === null) return false;
      return /^y(es)?$/i.test(answer.trim());
    },
  };
}

const TIMED_OUT = Symbol("timed-out");

async function withTimeout<T>(
  promise: Promise<T>,
  seconds: number | undefined,
): Promise<T | typeof TIMED_OUT> {
  if (seconds === undefined) return promise;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race<T | typeof TIMED_OUT>([
      promise,
      new Promise<typeof TIMED_OUT>((resolve) => {
        timer = setTimeout(() => resolve(TIMED_OUT), seconds * 1000);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** Prints the audit trail. Quiet unless --verbose, so it doesn't drown the conversation. */
export function consoleAuditLog(verbose: boolean): AuditLog {
  return {
    async record(entry): Promise<void> {
      if (!verbose) return;
      const time = entry.at.toISOString().slice(11, 19);
      console.log(`${DIM}[${time}] ${entry.kind}: ${entry.summary}${RESET}`);
    },
  };
}
