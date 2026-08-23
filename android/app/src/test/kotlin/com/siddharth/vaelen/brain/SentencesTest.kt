package com.siddharth.vaelen.brain

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Sentence boundaries are audible when wrong — "I'll remind you at 3." followed by a pause
 * and then "5pm" — and there is no device here to hear it on. So every failure mode that
 * would produce a wrong pause gets a test.
 */
class SentencesTest {

    @Test
    fun `emits a sentence as soon as it is complete`() {
        val splitter = SentenceSplitter()
        assertEquals(emptyList<String>(), splitter.push("Your meeting is"))
        assertEquals(listOf("Your meeting is at four."), splitter.push(" at four. "))
    }

    @Test
    fun `emits several sentences from one chunk`() {
        // A slow network delivers a whole paragraph at once; speaking only the first
        // sentence of it would silently drop the rest of the answer.
        val out = SentenceSplitter().push("Yes. It's at four. Shall I remind you? ")
        assertEquals(listOf("Yes.", "It's at four.", "Shall I remind you?"), out)
    }

    @Test
    fun `does not split a decimal that arrives across two deltas`() {
        // "Three point five" spoken as "three." … "five" is the exact bug this guards, and
        // a delta boundary landing mid-number is how it would happen in practice.
        val splitter = SentenceSplitter()
        assertEquals(emptyList<String>(), splitter.push("It costs 3.5"))
        assertEquals(listOf("It costs 3.5 million."), splitter.push(" million. "))
    }

    @Test
    fun `keeps a decimal whole`() {
        val out = SentenceSplitter().push("It costs 3.5 million pounds. ")
        assertEquals(listOf("It costs 3.5 million pounds."), out)
    }

    @Test
    fun `does not split a domain name`() {
        val out = SentenceSplitter().push("Go to google.com for that. ")
        assertEquals(listOf("Go to google.com for that."), out)
    }

    @Test
    fun `waits rather than splitting on a dot that may still be mid-word`() {
        // The character after the dot has not arrived yet. Splitting now is a guess, and
        // guessing wrong is audible.
        val splitter = SentenceSplitter()
        assertEquals(emptyList<String>(), splitter.push("The file is called notes."))
        assertEquals(listOf<String>(), splitter.push("txt"))
    }

    @Test
    fun `does not split after an abbreviation`() {
        val out = SentenceSplitter().push("Dr. Patel called about it. ")
        assertEquals(listOf("Dr. Patel called about it."), out)
    }

    @Test
    fun `does not split after a time abbreviation`() {
        val out = SentenceSplitter().push("It's at 4 p.m. tomorrow. ")
        assertEquals(listOf("It's at 4 p.m. tomorrow."), out)
    }

    @Test
    fun `keeps trailing punctuation and quotes with their sentence`() {
        val out = SentenceSplitter().push("She said \"be there at four.\" Then she left. ")
        assertEquals(2, out.size)
        assertTrue(out[0].endsWith("\""))
    }

    @Test
    fun `treats a newline as a boundary`() {
        // Models write lists without terminal punctuation; without this the whole list
        // arrives as one unbroken utterance.
        val out = SentenceSplitter().push("Milk\nBread\n")
        assertEquals(listOf("Milk", "Bread"), out)
    }

    @Test
    fun `speaks anyway after a long run with no punctuation`() {
        // A model that forgot full stops must not leave someone sitting in silence.
        val long = "word ".repeat(80)
        val out = SentenceSplitter().push(long)
        assertTrue("nothing was emitted from ${long.length} chars", out.isNotEmpty())
    }

    @Test
    fun `flush returns the unspoken tail`() {
        // The last sentence is very often the actual answer. Losing it is the worst
        // possible failure of the whole pipeline.
        val splitter = SentenceSplitter()
        splitter.push("Yes. It's at four")
        assertEquals("It's at four", splitter.flush())
    }

    @Test
    fun `flush returns null when nothing is pending`() {
        val splitter = SentenceSplitter()
        splitter.push("All done. ")
        assertNull(splitter.flush())
    }

    @Test
    fun `flush empties the buffer so the next reply starts clean`() {
        val splitter = SentenceSplitter()
        splitter.push("Half a thought")
        splitter.flush()
        assertEquals("", splitter.pending)
        assertNull(splitter.flush())
    }

    @Test
    fun `reset drops a reply that was cancelled mid-stream`() {
        val splitter = SentenceSplitter()
        splitter.push("Something you interrupted")
        splitter.reset()
        assertEquals("", splitter.pending)
    }

    @Test
    fun `ignores empty deltas`() {
        val splitter = SentenceSplitter()
        assertEquals(emptyList<String>(), splitter.push(""))
        assertNull(splitter.flush())
    }
}
