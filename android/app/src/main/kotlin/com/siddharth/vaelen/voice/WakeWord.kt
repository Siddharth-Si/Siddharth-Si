package com.siddharth.vaelen.voice

/**
 * Deciding whether someone just said "Vaelen".
 *
 * The recogniser is not going to write the name correctly. It is invented, so a general
 * language model reaches for the nearest real phrase it knows — which is how "Hi Vaelen"
 * became "high villain". Biasing helps on Android 13 and up and does nothing below it, so the
 * match has to expect to be wrong and cope.
 *
 * Pure Kotlin so the mishearings can be tested. Everything in the list below is a plausible
 * transcription of the same two syllables, and each one is a wake that would otherwise be
 * missed with no way to tell why.
 */
object WakeWord {

    /**
     * What "Vaelen" comes out as.
     *
     * Kept tight on purpose. Every entry is another chance to wake up when nobody called,
     * and a HUD that opens itself while you are reading is worse than one that occasionally
     * needs a second try. "Villain" earns its place because it was observed in practice.
     */
    val VARIANTS = listOf(
        "vaelen", "valen", "vailen", "vaylen", "waylen", "whalen",
        "villain", "villain", "valin", "vallen", "veilen", "wailin",
    )

    private fun normalise(text: String): String =
        text.lowercase().map { if (it.isLetterOrDigit()) it else ' ' }.joinToString("")

    /**
     * Was the name said, and if so what came after it?
     *
     * Returns the remainder of the sentence, which is very often the whole request — people
     * say "Vaelen, open WhatsApp" in one breath rather than waiting to be acknowledged.
     * An empty string means the name was heard with nothing following it.
     */
    fun detect(heard: String): String? {
        val words = normalise(heard).split(' ').filter { it.isNotBlank() }
        if (words.isEmpty()) return null

        // Only the opening of the sentence counts. Matching anywhere means the word "villain"
        // in the middle of a reply read aloud would wake it up.
        val limit = minOf(words.size, 3)
        for (i in 0 until limit) {
            if (VARIANTS.contains(words[i])) {
                return words.drop(i + 1).joinToString(" ")
            }
        }
        return null
    }

    /** True when the name was said at all. */
    fun heard(text: String): Boolean = detect(text) != null

    /**
     * Whether the trailing words are a request in their own right.
     *
     * "Vaelen" alone should open the face and listen. "Vaelen open WhatsApp" should just do
     * it — making someone repeat themselves because the assistant only heard its own name is
     * exactly the friction that makes people stop using it.
     */
    fun isCommand(remainder: String): Boolean = remainder.trim().split(' ').size >= 2
}
