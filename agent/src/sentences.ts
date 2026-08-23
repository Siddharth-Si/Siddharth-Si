/**
 * Turning a stream of text deltas into speakable sentences.
 *
 * This is what replaces ElevenLabs' streaming synthesis. Android's TextToSpeech cannot
 * speak a string that is still growing, but it *does* queue utterances natively. So rather
 * than waiting for the model to finish and then speaking the whole reply — which puts a
 * dead pause between you finishing your question and hearing anything — we buffer deltas
 * and hand over each sentence the moment it's complete. The first sentence starts playing
 * while the model is still writing the third.
 *
 * Latency is the entire experience of a voice assistant, and this is where most of it is
 * won or lost.
 *
 * Lives in the core rather than the app so it can actually be tested: getting sentence
 * boundaries wrong is audible ("I'll remind you at 3." … "5pm") and there's no emulator
 * here to hear it on.
 */

/** Roughly how much unpunctuated text to accumulate before speaking anyway. */
const MAX_BUFFER_BEFORE_FORCED_FLUSH = 220;

/**
 * Abbreviations that end in a full stop but don't end a sentence. Kept deliberately short —
 * this only needs to cover what an assistant actually says out loud, and every entry is a
 * chance to wrongly *not* split.
 */
const ABBREVIATIONS = [
  "mr", "mrs", "ms", "dr", "prof", "sr", "jr", "st",
  "e.g", "i.e", "etc", "vs", "approx", "no",
  "jan", "feb", "mar", "apr", "jun", "jul", "aug", "sep", "sept", "oct", "nov", "dec",
  "mon", "tue", "wed", "thu", "fri", "sat", "sun",
  "a.m", "p.m", "am", "pm",
];

export class SentenceSplitter {
  #buffer = "";

  /**
   * Feed a delta. Returns any sentences that are now complete and safe to speak.
   *
   * Returns an array because one delta can complete more than one sentence — a slow
   * network can deliver a whole paragraph in a single chunk.
   */
  push(delta: string): string[] {
    this.#buffer += delta;
    const out: string[] = [];

    for (;;) {
      const end = findSentenceEnd(this.#buffer);
      if (end === -1) break;
      const sentence = this.#buffer.slice(0, end).trim();
      this.#buffer = this.#buffer.slice(end);
      if (sentence) out.push(sentence);
    }

    // A long run with no terminal punctuation — a list, or a model that forgot to use
    // full stops. Break at the last word boundary rather than letting the user sit in
    // silence waiting for a full stop that may never arrive.
    if (this.#buffer.length > MAX_BUFFER_BEFORE_FORCED_FLUSH) {
      const cut = this.#buffer.lastIndexOf(" ", MAX_BUFFER_BEFORE_FORCED_FLUSH);
      if (cut > 0) {
        const chunk = this.#buffer.slice(0, cut).trim();
        this.#buffer = this.#buffer.slice(cut);
        if (chunk) out.push(chunk);
      }
    }

    return out;
  }

  /**
   * Whatever's left when the model stops. Call this at end of turn or the final sentence
   * — often the actual answer — is never spoken.
   */
  flush(): string | null {
    const rest = this.#buffer.trim();
    this.#buffer = "";
    return rest || null;
  }

  reset(): void {
    this.#buffer = "";
  }

  get pending(): string {
    return this.#buffer;
  }
}

/**
 * Index just past the end of the first complete sentence, or -1.
 *
 * A boundary needs terminal punctuation followed by whitespace — requiring the whitespace
 * is what stops "3.5" and "google.com" being torn in half, since the model is still
 * streaming and the character after the dot may simply not have arrived yet.
 */
function findSentenceEnd(text: string): number {
  for (let i = 0; i < text.length; i++) {
    const char = text[i];

    if (char === "\n") return i + 1;
    if (char !== "." && char !== "!" && char !== "?") continue;

    // Consume runs like "?!" and any closing quote or bracket that belongs to the sentence.
    let end = i;
    while (end + 1 < text.length && ".!?".includes(text[end + 1] ?? "")) end += 1;
    while (end + 1 < text.length && "\"')]”’".includes(text[end + 1] ?? "")) end += 1;

    const next = text[end + 1];
    // Nothing after it yet: might be mid-number or mid-domain. Wait for more.
    if (next === undefined) return -1;
    if (!/\s/.test(next)) continue;

    if (char === "." && endsWithAbbreviation(text.slice(0, i))) continue;

    return end + 2 > text.length ? end + 1 : end + 1;
  }

  return -1;
}

function endsWithAbbreviation(before: string): boolean {
  // "at 3." — a bare number before the stop is usually a time or a quantity mid-sentence.
  if (/\d$/.test(before)) return true;

  const word = /([A-Za-z.]+)$/.exec(before)?.[1]?.toLowerCase();
  if (!word) return false;
  if (ABBREVIATIONS.includes(word)) return true;
  // A single initial, as in "J. Smith".
  return word.length === 1;
}
