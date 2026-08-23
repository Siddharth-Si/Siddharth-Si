package com.siddharth.vaelen.voice

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * None of this can be checked without standing in front of the phone talking to it, which
 * makes it exactly the kind of thing that ships wrong and stays wrong.
 */
class VoiceLevelTest {

    @Test
    fun `silence closes the mouth and shouting opens it fully`() {
        assertEquals(0f, VoiceLevel.normalise(-40f), 0.001f)
        assertEquals(1f, VoiceLevel.normalise(40f), 0.001f)
    }

    @Test
    fun `ordinary speech uses most of the range`() {
        // The point of the curve. A linear map spends its range on volumes nobody speaks at,
        // so the face barely moves during a normal sentence.
        val conversational = VoiceLevel.normalise(2f)
        assertTrue("normal speech barely moves the mouth: $conversational", conversational > 0.4f)
        assertTrue(conversational < 1f)
    }

    @Test
    fun `is monotonic, so a louder voice never closes the mouth`() {
        var previous = -1f
        var db = -5f
        while (db <= 12f) {
            val level = VoiceLevel.normalise(db)
            assertTrue("level fell at $db dB", level >= previous)
            previous = level
            db += 0.5f
        }
    }

    @Test
    fun `survives a NaN from the microphone`() {
        // A NaN would propagate into the alpha and erase the mouth entirely, with nothing to
        // explain it.
        assertEquals(0f, VoiceLevel.normalise(Float.NaN), 0.001f)
    }

    @Test
    fun `opens faster than it closes`() {
        // Asymmetry is what stops the mouth flickering between syllables while still
        // catching the attack of each word.
        val opening = VoiceLevel.smooth(current = 0f, target = 1f, deltaMs = 16)
        val closing = 1f - VoiceLevel.smooth(current = 1f, target = 0f, deltaMs = 16)
        assertTrue("attack ($opening) should outpace release ($closing)", opening > closing)
    }

    @Test
    fun `is frame-rate independent`() {
        // Otherwise the mouth closes at a different speed on a slower phone, and the same
        // reply looks different on different devices.
        val oneLongStep = VoiceLevel.smooth(0f, 1f, 64)
        var stepped = 0f
        repeat(4) { stepped = VoiceLevel.smooth(stepped, 1f, 16) }
        assertEquals(oneLongStep, stepped, 0.02f)
    }

    @Test
    fun `never leaves the zero to one range`() {
        for (target in listOf(-3f, 0f, 0.5f, 1f, 7f)) {
            for (current in listOf(0f, 0.5f, 1f)) {
                val out = VoiceLevel.smooth(current, target, 16)
                assertTrue("$out escaped 0..1", out in 0f..1f)
            }
        }
    }

    @Test
    fun `settles at its target rather than overshooting`() {
        var level = 0f
        repeat(200) { level = VoiceLevel.smooth(level, 1f, 16) }
        assertEquals(1f, level, 0.01f)
    }

    @Test
    fun `a word rises quickly and falls away`() {
        // Text-to-speech gives word boundaries but no amplitude, so the mouth follows the
        // rhythm instead. A flat envelope reads as flapping.
        val start = VoiceLevel.wordEnvelope(0f)
        val peak = VoiceLevel.wordEnvelope(0.3f)
        val end = VoiceLevel.wordEnvelope(1f)
        assertTrue(peak > start)
        assertTrue(peak > end)
        assertEquals(1f, peak, 0.01f)
    }

    @Test
    fun `the word envelope stays in range for any progress`() {
        for (t in listOf(-1f, 0f, 0.15f, 0.3f, 0.7f, 1f, 4f)) {
            val value = VoiceLevel.wordEnvelope(t)
            assertTrue("$value escaped 0..1 at $t", value in 0f..1f)
        }
    }
}
