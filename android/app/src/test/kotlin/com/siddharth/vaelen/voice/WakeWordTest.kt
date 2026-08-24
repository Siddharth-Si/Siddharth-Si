package com.siddharth.vaelen.voice

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The recogniser will not write "Vaelen" correctly. It is an invented word, so a general
 * language model reaches for the nearest real phrase — which is how "Hi Vaelen" became
 * "high villain". Every mishearing below is a wake that would otherwise be silently missed.
 */
class WakeWordTest {

    @Test
    fun `hears its own name`() {
        assertTrue(WakeWord.heard("Vaelen"))
        assertTrue(WakeWord.heard("vaelen"))
    }

    @Test
    fun `hears the name through the mishearings`() {
        // "villain" is in here because it is what actually came back from a real phone.
        for (spoken in listOf("villain", "valen", "waylen", "vaylen", "whalen")) {
            assertTrue("missed \"$spoken\"", WakeWord.heard(spoken))
        }
    }

    @Test
    fun `ignores a sentence that never says it`() {
        assertFalse(WakeWord.heard("what's the weather like"))
        assertFalse(WakeWord.heard(""))
        assertFalse(WakeWord.heard("open whatsapp"))
    }

    @Test
    fun `returns the request that came after the name`() {
        // People say it in one breath. Losing the second half means asking them to repeat it.
        assertEquals("open whatsapp", WakeWord.detect("Vaelen, open WhatsApp"))
        assertEquals("what time is it", WakeWord.detect("Hey Vaelen what time is it"))
    }

    @Test
    fun `returns an empty remainder when only the name was said`() {
        assertEquals("", WakeWord.detect("Vaelen"))
        assertEquals("", WakeWord.detect("Hey Vaelen"))
    }

    @Test
    fun `only wakes on the name near the start`() {
        // Otherwise the word "villain" anywhere in a reply being read aloud would wake it,
        // and a HUD that opens itself while you are reading is worse than a missed wake.
        assertNull(WakeWord.detect("the story had a really memorable villain in it"))
    }

    @Test
    fun `treats trailing words as a request only when there are enough of them`() {
        assertTrue(WakeWord.isCommand("open whatsapp"))
        assertTrue(WakeWord.isCommand("what time is it"))
        assertFalse(WakeWord.isCommand(""))
        assertFalse(WakeWord.isCommand("hello"))
    }

    @Test
    fun `is not confused by punctuation or case`() {
        assertEquals("open whatsapp", WakeWord.detect("VAELEN! Open WhatsApp."))
    }

    @Test
    fun `keeps the variant list short enough not to wake constantly`() {
        // Every entry is another chance to wake when nobody called. This is a deliberate
        // ceiling rather than a fact about the current list.
        assertTrue("too many variants: ${WakeWord.VARIANTS.size}", WakeWord.VARIANTS.size <= 16)
        assertTrue(WakeWord.VARIANTS.all { it == it.lowercase() })
    }
}
