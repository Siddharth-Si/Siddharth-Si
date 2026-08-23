package com.siddharth.vaelen.overlay

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

private const val SCREEN_W = 1080
private const val SCREEN_H = 2340
private const val BUBBLE_W = 200
private const val BUBBLE_H = 240

class BubblePositionTest {

    @Test
    fun `a still press is a tap`() {
        assertTrue(BubblePosition.isTap(dx = 0, dy = 0))
    }

    @Test
    fun `a slightly shaky thumb is still a tap`() {
        // Nobody presses a bubble without moving at all, and a tap that fails because your
        // thumb drifted three pixels reads as the app being broken.
        assertTrue(BubblePosition.isTap(dx = 5, dy = 4))
    }

    @Test
    fun `a press that travels is a drag, not a tap`() {
        // The failure this exists to stop: the face opening every time you try to move it.
        assertFalse(BubblePosition.isTap(dx = 90, dy = 10))
        assertFalse(BubblePosition.isTap(dx = 0, dy = 70))
    }

    @Test
    fun `a slow, deliberate press is still a tap`() {
        // This is the regression. isTap also required the press to be under 400ms, so
        // holding the bubble a beat longer than a flick counted as neither tap nor drag and
        // nothing happened at all — the bubble looked completely dead. Duration must not
        // come into it: the only question is whether the finger travelled.
        assertTrue(BubblePosition.isTap(dx = 1, dy = 1))
        assertTrue(BubblePosition.isTap(dx = 0, dy = 0))
    }

    @Test
    fun `respects a custom slop, since the real one comes from the system`() {
        assertTrue(BubblePosition.isTap(dx = 20, dy = 0, slop = 40))
        assertFalse(BubblePosition.isTap(dx = 20, dy = 0, slop = 10))
    }

    @Test
    fun `keeps the bubble wholly on screen`() {
        val flung = BubblePosition.Point(9000, -400)
        val clamped = BubblePosition.clamp(flung, BUBBLE_W, BUBBLE_H, SCREEN_W, SCREEN_H)
        assertEquals(SCREEN_W - BUBBLE_W, clamped.x)
        assertEquals(0, clamped.y)
    }

    @Test
    fun `never produces a negative position on an absurdly small screen`() {
        // A bubble wider than the screen would otherwise be placed at a negative x, putting
        // it permanently off the left edge where it cannot be recovered.
        val clamped = BubblePosition.clamp(BubblePosition.Point(50, 50), 400, 400, 100, 100)
        assertTrue(clamped.x >= 0 && clamped.y >= 0)
    }

    @Test
    fun `snaps to the left edge from the left half`() {
        val snapped = BubblePosition.snapToEdge(
            BubblePosition.Point(120, 800), BUBBLE_W, BUBBLE_H, SCREEN_W, SCREEN_H,
        )
        assertEquals(0, snapped.x)
        assertEquals(800, snapped.y)
    }

    @Test
    fun `snaps to the right edge from the right half`() {
        val snapped = BubblePosition.snapToEdge(
            BubblePosition.Point(700, 500), BUBBLE_W, BUBBLE_H, SCREEN_W, SCREEN_H,
        )
        assertEquals(SCREEN_W - BUBBLE_W, snapped.x)
    }

    @Test
    fun `snapping keeps the vertical position you dragged it to`() {
        // Sliding sideways is expected; jumping vertically is not, and would feel like the
        // bubble had a mind of its own.
        for (y in listOf(0, 400, 1500, 2000)) {
            val snapped = BubblePosition.snapToEdge(
                BubblePosition.Point(300, y), BUBBLE_W, BUBBLE_H, SCREEN_W, SCREEN_H,
            )
            assertEquals(y, snapped.y)
        }
    }

    @Test
    fun `starts against the right edge, clear of the status bar`() {
        val start = BubblePosition.default(BUBBLE_W, BUBBLE_H, SCREEN_W, SCREEN_H)
        assertEquals(SCREEN_W - BUBBLE_W, start.x)
        assertTrue(start.y > 0)
        assertTrue(start.y + BUBBLE_H < SCREEN_H)
    }

    @Test
    fun `rescales a position saved on a differently shaped screen`() {
        // Saved in landscape, restored in portrait. Without rescaling the bubble lands off
        // the edge, where it can be neither tapped nor dragged back.
        val saved = BubblePosition.Point(2100, 900)
        val moved = BubblePosition.rescale(
            saved, 2340, 1080, BUBBLE_W, BUBBLE_H, SCREEN_W, SCREEN_H,
        )
        assertTrue("x escaped the screen: ${moved.x}", moved.x in 0..(SCREEN_W - BUBBLE_W))
        assertTrue("y escaped the screen: ${moved.y}", moved.y in 0..(SCREEN_H - BUBBLE_H))
    }

    @Test
    fun `leaves a position alone when the screen has not changed`() {
        val saved = BubblePosition.Point(880, 1200)
        val same = BubblePosition.rescale(
            saved, SCREEN_W, SCREEN_H, BUBBLE_W, BUBBLE_H, SCREEN_W, SCREEN_H,
        )
        assertEquals(saved, same)
    }

    @Test
    fun `falls back to the default when the saved screen size is missing`() {
        // Preferences written by an older build have no screen recorded; dividing by it
        // would be a crash on launch.
        val recovered = BubblePosition.rescale(
            BubblePosition.Point(500, 500), 0, 0, BUBBLE_W, BUBBLE_H, SCREEN_W, SCREEN_H,
        )
        assertEquals(BubblePosition.default(BUBBLE_W, BUBBLE_H, SCREEN_W, SCREEN_H), recovered)
    }

    @Test
    fun `reports whether a position actually changed`() {
        assertFalse(BubblePosition.moved(BubblePosition.Point(3, 4), BubblePosition.Point(3, 4)))
        assertTrue(BubblePosition.moved(BubblePosition.Point(3, 4), BubblePosition.Point(3, 5)))
    }
}
