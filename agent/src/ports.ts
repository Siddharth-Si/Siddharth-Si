/**
 * The boundary between the agent core and the world it runs in.
 *
 * The core imports nothing from React Native and nothing from Node's filesystem. Every
 * capability it needs arrives through one of these interfaces, and each host supplies its
 * own implementation: the Node CLI supplies fakes (in-memory calendar, console speaker,
 * a clock you can fast-forward), the Expo app supplies the real device.
 *
 * That indirection is not architecture for its own sake. There is no Android emulator in
 * the environment this was built in, so without it nothing could be tested until an APK
 * was installed on a phone — and a scheduler you can only test by waiting fifteen real
 * minutes is a scheduler that never gets tested properly.
 */

/**
 * The human-in-the-loop gate.
 *
 * Sits between the model deciding to use a tool and the tool actually running, which is
 * what makes it cover typed, spoken and heartbeat-initiated actions with one piece of code.
 */
export interface Confirmer {
  confirm(request: ConfirmationRequest): Promise<boolean>;
}

export interface ConfirmationRequest {
  toolName: string;
  /** A plain sentence describing what is about to happen. Shown to the user verbatim. */
  description: string;
  /**
   * Where the action came from. `background` requests must never block indefinitely — if
   * nobody is there to tap, the scheduler would deadlock and quietly stop working.
   */
  origin: "conversation" | "background";
  /** For background requests: give up after this long and treat it as declined. */
  timeoutSeconds?: number;
}

/** Injectable time, so schedule tests don't have to actually wait. */
export interface Clock {
  now(): Date;
  sleep(ms: number): Promise<void>;
}

export const systemClock: Clock = {
  now: () => new Date(),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};

/**
 * Durable key-value storage. JSON files via expo-file-system on device, a temp directory
 * in the CLI. Deliberately tiny — memory and the notice inbox are small enough that a
 * database would be more machinery than the problem needs.
 */
export interface Storage {
  read(key: string): Promise<string | null>;
  write(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
  list(prefix: string): Promise<string[]>;
}

/**
 * The audit trail: what ran, why, what was confirmed, what it cost.
 *
 * Also where free-tier request counting lives — when something surprises you, or the quota
 * evaporates before lunch, this is how you find out what happened.
 */
export interface AuditLog {
  record(entry: AuditEntry): Promise<void>;
}

export interface AuditEntry {
  at: Date;
  kind:
    | "turn"
    | "tool_call"
    | "tool_result"
    | "confirmation"
    | "provider_request"
    | "provider_error"
    | "heartbeat";
  summary: string;
  detail?: Record<string, unknown>;
}

/** Speaks text aloud. expo-speech on device; prints in the CLI. */
export interface Speaker {
  /** Queue a finished sentence. Implementations must not drop queued speech. */
  speak(text: string): Promise<void>;
  /** Cut off mid-sentence, for barge-in. */
  stop(): Promise<void>;
  isSpeaking(): boolean;
}

/** Surfaces something the user wasn't present to see. */
export interface Notifier {
  notify(notice: Notice): Promise<void>;
}

export interface Notice {
  id: string;
  title: string;
  body: string;
  at: Date;
  /**
   * `interrupt` earns a real notification; `quiet` accumulates in the inbox for whenever
   * the user next looks. Most checks should produce `quiet` most of the time — an
   * assistant that cries wolf gets muted, and a muted assistant is useless.
   */
  urgency: "quiet" | "interrupt";
  dismissed?: boolean;
}

/** Always says yes. For Tier 1, where there are no tools to gate yet. */
export const allowAllConfirmer: Confirmer = {
  confirm: async () => true,
};

/** Discards everything. For tests that don't assert on the audit trail. */
export const nullAuditLog: AuditLog = {
  record: async () => {},
};
