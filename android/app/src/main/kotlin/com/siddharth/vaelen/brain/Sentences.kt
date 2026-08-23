package com.siddharth.vaelen.brain

/**
 * Turning a stream of text deltas into speakable sentences.
 *
 * This is what replaces a paid streaming-speech API. Android's TextToSpeech cannot speak a
 * string that is still growing, but it *does* queue utterances natively — so rather than
 * waiting for the model to finish and then speaking the whole reply, which puts a dead pause
 * between your question and any sound at all, each sentence is handed over the moment it is
 * complete. The first sentence plays while the model is still writing the third.
 *
 * Latency is the entire experience of a voice assistant, and this is where most of it is won
 * or lost.
 *
 * Pure Kotlin so it can be tested: getting sentence boundaries wrong is *audible*
 * ("I'll remind you at 3." … "5pm"), and there is no device here to hear it on.
 */
class SentenceSplitter {

    private val buffer = StringBuilder()

    /**
     * Feed a delta. Returns any sentences that are now complete and safe to speak.
     *
     * Returns a list because one delta can complete more than one sentence — a slow network
     * can deliver a whole paragraph in a single chunk.
     */
    fun push(delta: String): List<String> {
        buffer.append(delta)
        val out = mutableListOf<String>()

        while (true) {
            val end = findSentenceEnd(buffer)
            if (end == -1) break
            val sentence = buffer.substring(0, end).trim()
            buffer.delete(0, end)
            if (sentence.isNotEmpty()) out.add(sentence)
        }

        // A long run with no terminal punctuation — a list, or a model that forgot full
        // stops. Break at the last word boundary rather than leaving someone in silence
        // waiting for a full stop that may never arrive.
        if (buffer.length > MAX_BUFFER_BEFORE_FORCED_FLUSH) {
            val cut = buffer.lastIndexOf(" ", MAX_BUFFER_BEFORE_FORCED_FLUSH)
            if (cut > 0) {
                val chunk = buffer.substring(0, cut).trim()
                buffer.delete(0, cut)
                if (chunk.isNotEmpty()) out.add(chunk)
            }
        }

        return out
    }

    /**
     * Whatever is left when the model stops. Must be called at end of turn, or the final
     * sentence — very often the actual answer — is never spoken.
     */
    fun flush(): String? {
        val rest = buffer.toString().trim()
        buffer.setLength(0)
        return rest.ifEmpty { null }
    }

    fun reset() {
        buffer.setLength(0)
    }

    val pending: String
        get() = buffer.toString()

    private companion object {
        /** Roughly how much unpunctuated text to accumulate before speaking anyway. */
        const val MAX_BUFFER_BEFORE_FORCED_FLUSH = 220

        /**
         * Abbreviations that end in a full stop without ending a sentence. Deliberately
         * short: this only needs to cover what an assistant says out loud, and every entry
         * is another chance to wrongly *fail* to split.
         */
        val ABBREVIATIONS = setOf(
            "mr", "mrs", "ms", "dr", "prof", "sr", "jr", "st",
            "e.g", "i.e", "etc", "vs", "approx", "no",
            "jan", "feb", "mar", "apr", "jun", "jul", "aug", "sep", "sept", "oct", "nov", "dec",
            "mon", "tue", "wed", "thu", "fri", "sat", "sun",
            "a.m", "p.m", "am", "pm",
        )

        const val TERMINATORS = ".!?"
        const val CLOSERS = "\"')]”’"

        /**
         * Index just past the end of the first complete sentence, or -1.
         *
         * A boundary needs terminal punctuation *followed by whitespace*. Requiring the
         * whitespace is what stops "3.5" and "google.com" being torn in half: the text is
         * still streaming, and the character after the dot may simply not have arrived yet.
         */
        fun findSentenceEnd(text: CharSequence): Int {
            for (i in text.indices) {
                val char = text[i]

                if (char == '\n') return i + 1
                if (!TERMINATORS.contains(char)) continue

                // Consume runs like "?!" and any closing quote or bracket that belongs to it.
                var end = i
                while (end + 1 < text.length && TERMINATORS.contains(text[end + 1])) end += 1
                while (end + 1 < text.length && CLOSERS.contains(text[end + 1])) end += 1

                // Nothing after it yet: might be mid-number or mid-domain. Wait for more.
                if (end + 1 >= text.length) return -1
                if (!text[end + 1].isWhitespace()) continue

                if (char == '.' && endsWithAbbreviation(text.subSequence(0, i))) continue

                return end + 1
            }

            return -1
        }

        fun endsWithAbbreviation(text: CharSequence): Boolean {
            var end = text.length
            while (end > 0 && !text[end - 1].isWhitespace()) end -= 1
            val word = text.subSequence(end, text.length).toString().lowercase()
            return word.isNotEmpty() && ABBREVIATIONS.contains(word)
        }
    }
}
