/**
 * Sentence splitting is the one piece of Tier 3 that can be tested without a phone, and
 * the one whose failures are audible rather than visible — a wrong boundary means the
 * assistant says "I'll remind you at three." then, after a beat, "thirty pm."
 */

import { describe, expect, it } from "vitest";

import { SentenceSplitter } from "./sentences.js";

/** Feed text one character at a time — the worst case a real stream can produce. */
function streamByChar(text: string): { spoken: string[]; leftover: string | null } {
  const splitter = new SentenceSplitter();
  const spoken: string[] = [];
  for (const char of text) spoken.push(...splitter.push(char));
  return { spoken, leftover: splitter.flush() };
}

describe("SentenceSplitter", () => {
  it("emits a sentence as soon as it completes, not at end of turn", () => {
    const splitter = new SentenceSplitter();

    expect(splitter.push("You have two things today. ")).toEqual([
      "You have two things today.",
    ]);
    // This is the whole point: the first sentence is already speakable while the model
    // is still writing the second.
    expect(splitter.push("A dentist at nine")).toEqual([]);
  });

  it("handles several sentences arriving in one chunk", () => {
    const splitter = new SentenceSplitter();
    expect(splitter.push("Done. Sent it. Anything else? ")).toEqual([
      "Done.",
      "Sent it.",
      "Anything else?",
    ]);
  });

  it("survives being fed one character at a time", () => {
    const { spoken, leftover } = streamByChar("Morning. Two things today. Both before noon.");
    expect(spoken).toEqual(["Morning.", "Two things today."]);
    // The last sentence has no trailing space, so it can only be known complete at flush.
    expect(leftover).toBe("Both before noon.");
  });

  it("does not split decimals", () => {
    const { spoken, leftover } = streamByChar("It's 3.5 degrees out. Take a coat.");
    expect(spoken).toEqual(["It's 3.5 degrees out."]);
    expect(leftover).toBe("Take a coat.");
  });

  it("does not split a time like 'at 3. 30'", () => {
    // The failure this guards against is audible: "I'll remind you at three." <pause>
    const { spoken } = streamByChar("Reminder set for 6. Anything else? ");
    expect(spoken).toEqual(["Reminder set for 6. Anything else?"]);
  });

  it("does not split common abbreviations", () => {
    const { spoken, leftover } = streamByChar("Dr. Meera called. Ring her back.");
    expect(spoken).toEqual(["Dr. Meera called."]);
    expect(leftover).toBe("Ring her back.");
  });

  it("keeps trailing punctuation and quotes with the sentence", () => {
    const splitter = new SentenceSplitter();
    expect(splitter.push('She said "no way!" Then left. ')).toEqual([
      'She said "no way!"',
      "Then left.",
    ]);
  });

  it("treats a newline as a boundary", () => {
    const splitter = new SentenceSplitter();
    expect(splitter.push("First line\nSecond line\n")).toEqual(["First line", "Second line"]);
  });

  it("flushes eventually even with no punctuation at all", () => {
    // A model that forgets full stops shouldn't leave the user in silence indefinitely.
    const splitter = new SentenceSplitter();
    const spoken = splitter.push(`${"word ".repeat(60)}`);
    expect(spoken.length).toBeGreaterThan(0);
    expect(spoken[0]).not.toContain("undefined");
  });

  it("loses no text: everything in comes back out", () => {
    const source =
      "Morning. You have a dentist at 9.30 and a call with Dr. Rao at 2. " +
      'He said "bring the file!" Shall I set a reminder?';

    const { spoken, leftover } = streamByChar(source);
    const rebuilt = [...spoken, leftover ?? ""].join(" ").replace(/\s+/g, " ").trim();

    expect(rebuilt).toBe(source.replace(/\s+/g, " ").trim());
  });

  it("returns null from flush when there is nothing pending", () => {
    const splitter = new SentenceSplitter();
    splitter.push("All done. ");
    expect(splitter.flush()).toBeNull();
  });

  it("resets cleanly for the next turn", () => {
    const splitter = new SentenceSplitter();
    splitter.push("half a sentence");
    splitter.reset();
    expect(splitter.pending).toBe("");
    expect(splitter.flush()).toBeNull();
  });
});
