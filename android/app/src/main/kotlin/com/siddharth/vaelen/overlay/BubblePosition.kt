package com.siddharth.vaelen.overlay

import kotlin.math.abs
import kotlin.math.hypot

/**
 * Where the bubble sits, and whether you were dragging it or tapping it.
 *
 * All of this is arithmetic with no Android types in it, which is deliberate: telling a drag
 * from a tap is the kind of thing that is either right or maddening, and "the bubble opens
 * when I try to move it" is not a bug you want to discover by rebuilding and reinstalling.
 * CI is the only compiler here, so the parts that can be tested off-device are.
 */
object BubblePosition {

    data class Point(val x: Int, val y: Int)

    /**
     * How far a finger may wander and still count as a tap.
     *
     * Android's own ViewConfiguration touch slop is the right idea, but it is a scaled pixel
     * value that needs a Context, and this file deliberately has none. The service passes the
     * real one in; this is only the fallback.
     */
    const val DEFAULT_SLOP = 24

    /**
     * A tap is a press that did not travel. Duration deliberately does not come into it.
     *
     * An earlier version also required the press to be under 400ms, and that was the bug
     * that made the bubble look dead: hold it a beat longer than a flick — which a
     * deliberate press very often is — and it counted as neither a tap nor a drag, so
     * nothing happened at all. Distance alone answers the only question being asked, which
     * is whether you were moving the bubble or pressing it.
     */
    fun isTap(dx: Int, dy: Int, slop: Int = DEFAULT_SLOP): Boolean =
        hypot(dx.toDouble(), dy.toDouble()) <= slop

    /** Keeps the bubble wholly on screen, however hard it is flung at a corner. */
    fun clamp(
        point: Point,
        bubbleWidth: Int,
        bubbleHeight: Int,
        screenWidth: Int,
        screenHeight: Int,
    ): Point {
        val maxX = (screenWidth - bubbleWidth).coerceAtLeast(0)
        val maxY = (screenHeight - bubbleHeight).coerceAtLeast(0)
        return Point(
            x = point.x.coerceIn(0, maxX),
            y = point.y.coerceIn(0, maxY),
        )
    }

    /**
     * Snaps to whichever side edge is nearer when you let go.
     *
     * A bubble left floating in the middle of the screen covers what you are reading. Every
     * chat head anyone has ever used slides to an edge, and doing anything else would feel
     * broken rather than novel.
     */
    fun snapToEdge(
        point: Point,
        bubbleWidth: Int,
        bubbleHeight: Int,
        screenWidth: Int,
        screenHeight: Int,
    ): Point {
        val clamped = clamp(point, bubbleWidth, bubbleHeight, screenWidth, screenHeight)
        val centre = clamped.x + bubbleWidth / 2
        val x = if (centre < screenWidth / 2) 0 else (screenWidth - bubbleWidth).coerceAtLeast(0)
        return Point(x, clamped.y)
    }

    /**
     * Where the bubble starts life: against the right edge, a little above the middle —
     * out of the way of both the status bar and a thumb resting at the bottom.
     */
    fun default(bubbleWidth: Int, bubbleHeight: Int, screenWidth: Int, screenHeight: Int): Point =
        clamp(
            Point(screenWidth - bubbleWidth, (screenHeight * 0.42f).toInt()),
            bubbleWidth,
            bubbleHeight,
            screenWidth,
            screenHeight,
        )

    /**
     * Rescales a saved position onto a screen of a different size.
     *
     * Rotating the phone, or restoring a position saved in another orientation, would
     * otherwise strand the bubble off the edge where it cannot be tapped or recovered.
     */
    fun rescale(
        point: Point,
        fromWidth: Int,
        fromHeight: Int,
        bubbleWidth: Int,
        bubbleHeight: Int,
        screenWidth: Int,
        screenHeight: Int,
    ): Point {
        if (fromWidth <= 0 || fromHeight <= 0) {
            return default(bubbleWidth, bubbleHeight, screenWidth, screenHeight)
        }
        if (fromWidth == screenWidth && fromHeight == screenHeight) {
            return clamp(point, bubbleWidth, bubbleHeight, screenWidth, screenHeight)
        }

        val scaled = Point(
            x = (point.x.toFloat() / fromWidth * screenWidth).toInt(),
            y = (point.y.toFloat() / fromHeight * screenHeight).toInt(),
        )
        return snapToEdge(scaled, bubbleWidth, bubbleHeight, screenWidth, screenHeight)
    }

    /** True when the two positions differ enough to be worth a window update. */
    fun moved(a: Point, b: Point): Boolean = abs(a.x - b.x) > 0 || abs(a.y - b.y) > 0
}
