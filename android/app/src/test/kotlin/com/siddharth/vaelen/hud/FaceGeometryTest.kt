package com.siddharth.vaelen.hud

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The face is a photograph now, so nothing about how it looks can go wrong here — but where
 * the glows land absolutely can, and that is invisible until it is on a phone. A few percent
 * of drift puts the speaking glow on a chin.
 *
 * These are the only checks that run without a device, so they cover the arithmetic between
 * a measured feature position and a pixel on screen.
 */
class FaceGeometryTest {

    @Test
    fun `fits a centred square into a wide view`() {
        // The overlay is full-width and 340dp tall, so this is the shape that actually ships.
        val fit = FaceGeometry.fit(1080f, 400f)
        assertEquals(400f, fit.size, 0.001f)
        assertEquals(340f, fit.left, 0.001f)
        assertEquals(0f, fit.top, 0.001f)
    }

    @Test
    fun `fits a centred square into a tall view`() {
        val fit = FaceGeometry.fit(300f, 900f)
        assertEquals(300f, fit.size, 0.001f)
        assertEquals(0f, fit.left, 0.001f)
        assertEquals(300f, fit.top, 0.001f)
    }

    @Test
    fun `survives a zero-sized view without producing nonsense`() {
        // onSizeChanged can fire with zeroes; a negative size would silently invert every
        // shader and draw nothing at all.
        val fit = FaceGeometry.fit(0f, 0f)
        assertEquals(0f, fit.size, 0.001f)
        assertTrue(fit.left >= 0f && fit.top >= 0f)
    }

    @Test
    fun `places both eyes level and symmetrically about the centre`() {
        // Measured off the asset rather than guessed, so this pins the measurement: a face
        // whose glows sit at different heights looks broken in a way nothing else catches.
        val fit = FaceGeometry.fit(600f, 600f)
        val leftY = FaceGeometry.y(fit, FaceGeometry.LEFT_EYE_Y)
        val rightY = FaceGeometry.y(fit, FaceGeometry.RIGHT_EYE_Y)
        assertEquals(leftY, rightY, 2f)

        val leftX = FaceGeometry.x(fit, FaceGeometry.LEFT_EYE_X)
        val rightX = FaceGeometry.x(fit, FaceGeometry.RIGHT_EYE_X)
        assertTrue("eyes are not either side of centre", leftX < 300f && rightX > 300f)
    }

    @Test
    fun `keeps every feature inside the fitted square`() {
        val fit = FaceGeometry.fit(500f, 800f)
        val fractions = listOf(
            FaceGeometry.LEFT_EYE_X,
            FaceGeometry.RIGHT_EYE_X,
            FaceGeometry.MOUTH_X,
        )
        for (f in fractions) {
            val x = FaceGeometry.x(fit, f)
            assertTrue("x $x escaped the square", x >= fit.left && x <= fit.left + fit.size)
        }
        for (f in listOf(FaceGeometry.LEFT_EYE_Y, FaceGeometry.MOUTH_Y)) {
            val y = FaceGeometry.y(fit, f)
            assertTrue("y $y escaped the square", y >= fit.top && y <= fit.top + fit.size)
        }
    }

    @Test
    fun `puts the mouth below the eyes`() {
        // Cheap, but it is the exact failure that would make the lips appear to glow on the
        // forehead, and the fractions are hand-entered numbers.
        assertTrue(FaceGeometry.MOUTH_Y > FaceGeometry.LEFT_EYE_Y)
    }

    @Test
    fun `lips stay dark unless it is speaking`() {
        // A permanently lit mouth says nothing about whether it is talking, which is the
        // entire point of the glow.
        assertEquals(0f, FaceGeometry.mouthGlow(speaking = false, mouthOpen = 1f), 0.001f)
        assertEquals(0f, FaceGeometry.mouthGlow(speaking = false, mouthOpen = 0f), 0.001f)
    }

    @Test
    fun `lips stay lit between words`() {
        // Falling to zero at every word boundary would strobe rather than glow.
        val quietest = FaceGeometry.mouthGlow(speaking = true, mouthOpen = 0f)
        assertTrue("mouth goes dark mid-sentence: $quietest", quietest > 0.3f)
    }

    @Test
    fun `lips brighten with the voice, and never past full`() {
        val soft = FaceGeometry.mouthGlow(speaking = true, mouthOpen = 0.2f)
        val loud = FaceGeometry.mouthGlow(speaking = true, mouthOpen = 1f)
        assertTrue(loud > soft)
        assertEquals(1f, loud, 0.001f)
    }

    @Test
    fun `clamps a mouth level that arrives out of range`() {
        // Mic level is smoothed elsewhere and has overshot before; an alpha above 255 wraps.
        assertEquals(1f, FaceGeometry.mouthGlow(speaking = true, mouthOpen = 4f), 0.001f)
        assertEquals(0.4f, FaceGeometry.mouthGlow(speaking = true, mouthOpen = -2f), 0.001f)
    }

    @Test
    fun `squashes the mouth glow into a lip line rather than a ball of light`() {
        // Round is the failure mode: a circular bloom over a mouth reads as a headlight.
        val closed = FaceGeometry.mouthSquash(0f)
        val open = FaceGeometry.mouthSquash(1f)
        assertTrue("glow is too round when closed: $closed", closed < 0.2f)
        assertTrue("glow is too round when open: $open", open < 0.3f)
        assertTrue("mouth does not open with the voice", open > closed)
    }

    @Test
    fun `dims the eyes while thinking and not otherwise`() {
        assertTrue(FaceGeometry.eyeGlow(thinking = true) < FaceGeometry.eyeGlow(thinking = false))
        assertEquals(1f, FaceGeometry.eyeGlow(thinking = false), 0.001f)
    }
}
