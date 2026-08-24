package com.siddharth.vaelen.tools

/**
 * Matching a spoken app name to an installed one.
 *
 * This is harder than it looks and it is where "open WhatsApp" quietly fails. The recogniser
 * writes what it heard, not what is installed: "whats app", "Whatsapp", "what's app". The
 * label on the phone is "WhatsApp", and there may also be "WhatsApp Business" sitting next to
 * it. Picking the wrong one, or none, is the difference between the assistant working and
 * not.
 *
 * Pure Kotlin so it can actually be tested. Every case below is one that would otherwise be
 * found by talking to a phone and being disappointed.
 */
object AppMatch {

    /** An installed, launchable app. */
    data class App(val label: String, val packageName: String)

    data class Hit(val app: App, val score: Int)

    /** Below this, a match is a guess. Opening the wrong app is worse than admitting defeat. */
    const val MINIMUM_SCORE = 55

    /**
     * Strips everything that survives being spoken aloud differently.
     *
     * "What's App", "whats app" and "WhatsApp" are the same request; only the punctuation and
     * spacing differ, and none of that survives a microphone.
     */
    fun normalise(text: String): String =
        text.lowercase().filter { it.isLetterOrDigit() }

    private fun words(text: String): List<String> =
        text.lowercase()
            .map { if (it.isLetterOrDigit()) it else ' ' }
            .joinToString("")
            .split(' ')
            .filter { it.isNotBlank() }

    /**
     * How well a spoken name matches an app's label, 0..100.
     *
     * Ordered so that an exact match always beats a prefix, and a prefix always beats a
     * mention — otherwise "WhatsApp Business" can outrank "WhatsApp" for the query
     * "whatsapp", which is the single most annoying way this can go wrong.
     */
    fun score(query: String, label: String): Int {
        val q = normalise(query)
        val l = normalise(label)
        if (q.isEmpty() || l.isEmpty()) return 0

        if (q == l) return 100

        // A shorter label that still starts with the query is the better match, so longer
        // labels are penalised by how much they overrun.
        if (l.startsWith(q)) return (92 - (l.length - q.length).coerceAtMost(30)).coerceAtLeast(60)
        if (q.startsWith(l)) return (85 - (q.length - l.length).coerceAtMost(30)).coerceAtLeast(58)

        if (l.contains(q)) return (72 - (l.length - q.length).coerceAtMost(20)).coerceAtLeast(56)
        if (q.contains(l)) return 60

        // Nothing matched as a run of characters, so fall back to whole words. This is what
        // catches "open settings app" against "Settings".
        val queryWords = words(query).toSet()
        val labelWords = words(label).toSet()
        if (queryWords.isEmpty() || labelWords.isEmpty()) return 0

        val shared = queryWords.count { labelWords.contains(it) }
        if (shared == 0) return 0
        return (shared * 100 / maxOf(queryWords.size, labelWords.size)).coerceAtMost(70)
    }

    /**
     * The best match, or null when nothing is close enough.
     *
     * Ties break towards the shorter label: asked for "whatsapp" with both "WhatsApp" and
     * "WhatsApp Business" installed, the plain one is what was meant.
     */
    fun best(query: String, apps: List<App>): Hit? =
        apps.asSequence()
            .map { Hit(it, score(query, it.label)) }
            .filter { it.score >= MINIMUM_SCORE }
            .sortedWith(compareByDescending<Hit> { it.score }.thenBy { it.app.label.length })
            .firstOrNull()

    /**
     * Trims the framing off a spoken request.
     *
     * The model is asked for a bare app name, but people say "open up the WhatsApp for me"
     * and models pass some of that straight through.
     */
    fun cleanQuery(raw: String): String {
        var text = raw.trim().lowercase()
        for (prefix in listOf("open ", "launch ", "start ", "go to ", "switch to ")) {
            if (text.startsWith(prefix)) text = text.removePrefix(prefix)
        }
        for (prefix in listOf("the ", "my ", "up ")) {
            if (text.startsWith(prefix)) text = text.removePrefix(prefix)
        }
        for (suffix in listOf(" app", " application", " for me", " please")) {
            if (text.endsWith(suffix)) text = text.removeSuffix(suffix)
        }
        return text.trim()
    }
}
