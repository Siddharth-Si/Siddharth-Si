package com.siddharth.vaelen.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

class JournalTest {

    @Before
    fun reset() {
        Journal.clear()
    }

    @Test
    fun `keeps entries oldest first, which is the order events happened in`() {
        Journal.record("a", "first")
        Journal.record("b", "second")
        val lines = Journal.lines()
        assertTrue(lines[0].contains("first"))
        assertTrue(lines[1].contains("second"))
    }

    @Test
    fun `records the tag and the message`() {
        Journal.record("http", "503 overloaded")
        val line = Journal.lines().single()
        assertTrue(line.contains("http"))
        assertTrue(line.contains("503 overloaded"))
    }

    @Test
    fun `drops the oldest once it is full, rather than growing without limit`() {
        // This lives for the whole life of the process, holding whatever was said to the
        // assistant. Unbounded, it would be both a leak and a growing pile of transcript.
        repeat(Journal.CAPACITY + 25) { Journal.record("n", "entry $it") }
        val lines = Journal.lines()
        assertEquals(Journal.CAPACITY, lines.size)
        assertTrue("oldest survived", lines.none { it.contains("entry 0 ") || it.endsWith("entry 0") })
        assertTrue("newest was dropped", lines.last().contains("entry ${Journal.CAPACITY + 24}"))
    }

    @Test
    fun `clear empties it`() {
        Journal.record("a", "something")
        Journal.clear()
        assertTrue(Journal.lines().isEmpty())
        assertEquals("", Journal.text())
    }

    @Test
    fun `brief shortens a long value`() {
        // The log is meant to be screenshotted, and a whole streamed reply pasted into it
        // would push every other line out of the buffer.
        val long = "x".repeat(500)
        val short = Journal.brief(long, limit = 20)
        assertTrue(short.length <= 21)
        assertTrue(short.endsWith("…"))
    }

    @Test
    fun `brief leaves a short value alone`() {
        assertEquals("all good", Journal.brief("all good"))
    }

    @Test
    fun `brief flattens newlines so one entry stays one line`() {
        val flattened = Journal.brief("first\nsecond")
        assertFalse(flattened.contains("\n"))
    }

    @Test
    fun `text joins the lines for copying off the phone`() {
        Journal.record("a", "one")
        Journal.record("b", "two")
        assertEquals(2, Journal.text().lines().size)
    }

    @Test
    fun `survives being written from several threads at once`() {
        // Brain writes from its worker, the recogniser from the main thread. A plain
        // ArrayDeque would corrupt or throw, and losing the log to a crash while debugging a
        // crash is a bad afternoon.
        val threads = (1..8).map { thread ->
            Thread { repeat(50) { Journal.record("t$thread", "entry $it") } }
        }
        threads.forEach { it.start() }
        threads.forEach { it.join() }
        assertEquals(Journal.CAPACITY, Journal.lines().size)
    }
}
