package com.siddharth.vaelen.core

import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * A rolling log you can read on the phone.
 *
 * This exists because of a debugging session that went badly. The only symptom available was
 * "it's listening but not responding back", and from here that is indistinguishable from a
 * dozen different faults — a rejected key, a blocked microphone, a speech engine that never
 * started, a reply that arrived and was thrown away. Every one of them looked identical from
 * outside, so the fix was guesswork, and guesswork costs a build, an install and someone's
 * patience each time.
 *
 * So every step now records what it did. Not for tidiness — so that the next report can be a
 * line of text instead of a symptom.
 *
 * In memory only, capped, and never written to disk: it will contain whatever you said to
 * the assistant, and that should not outlive the process or leave the phone.
 */
object Journal {

    /** Enough to hold a whole failed exchange, small enough to read on a phone screen. */
    const val CAPACITY = 60

    private val entries = ArrayDeque<String>()
    private val clock = SimpleDateFormat("HH:mm:ss", Locale.UK)

    fun record(tag: String, message: String) {
        val line = "${clock.format(Date())}  $tag  $message"
        synchronized(entries) {
            entries.addLast(line)
            while (entries.size > CAPACITY) entries.removeFirst()
        }
    }

    /** Oldest first, which is the order you read a sequence of events in. */
    fun lines(): List<String> = synchronized(entries) { entries.toList() }

    fun text(): String = lines().joinToString("\n")

    fun clear() {
        synchronized(entries) { entries.clear() }
    }

    /**
     * Trims a value to something loggable.
     *
     * An API key must never appear here — the log is meant to be screenshotted and sent to
     * someone — and a whole streamed reply would push everything else out of the buffer.
     */
    fun brief(value: String, limit: Int = 60): String {
        val flat = value.replace('\n', ' ').trim()
        return if (flat.length <= limit) flat else flat.take(limit) + "…"
    }
}
