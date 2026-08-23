package com.siddharth.vaelen.hud

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The parser cannot be run on a device from the environment it was written in, so this is
 * the only thing standing between a subtle tokenizing bug and a face that silently draws
 * wrong on the phone. It runs on the JVM, which is why `segments()` avoids Android types.
 */
class SvgPathTest {

    @Test
    fun `parses a move and a line`() {
        val segments = SvgPath.segments("M10 20 L30 40")
        assertEquals(
            listOf(
                SvgPath.Segment.MoveTo(10f, 20f),
                SvgPath.Segment.LineTo(30f, 40f),
            ),
            segments,
        )
    }

    @Test
    fun `parses a cubic`() {
        val segments = SvgPath.segments("M0 0 C1 2 3 4 5 6")
        assertEquals(
            listOf(
                SvgPath.Segment.MoveTo(0f, 0f),
                SvgPath.Segment.CubicTo(1f, 2f, 3f, 4f, 5f, 6f),
            ),
            segments,
        )
    }

    @Test
    fun `keeps consuming repeated cubics without a repeated command letter`() {
        // This is how every path in Geometry is written, so getting it wrong would break
        // the entire face rather than one curve.
        val segments = SvgPath.segments("M0 0 C1 1 2 2 3 3 C4 4 5 5 6 6")
        assertEquals(3, segments.size)
        assertTrue(segments[1] is SvgPath.Segment.CubicTo)
        assertTrue(segments[2] is SvgPath.Segment.CubicTo)
        assertEquals(SvgPath.Segment.CubicTo(4f, 4f, 5f, 5f, 6f, 6f), segments[2])
    }

    @Test
    fun `closes a path`() {
        val segments = SvgPath.segments("M0 0 L1 1 Z")
        assertEquals(SvgPath.Segment.Close, segments.last())
    }

    @Test
    fun `applies scale to every coordinate`() {
        val segments = SvgPath.segments("M10 20 L30 40", scale = 2f)
        assertEquals(SvgPath.Segment.MoveTo(20f, 40f), segments[0])
        assertEquals(SvgPath.Segment.LineTo(60f, 80f), segments[1])
    }

    @Test
    fun `handles negative numbers without a separator`() {
        // "C1-2 3-4 5-6" is valid SVG and appears whenever a coordinate goes negative.
        val segments = SvgPath.segments("M0 0 C1-2 3-4 5-6")
        assertEquals(SvgPath.Segment.CubicTo(1f, -2f, 3f, -4f, 5f, -6f), segments[1])
    }

    @Test
    fun `handles comma separators and decimals`() {
        val segments = SvgPath.segments("M1.5,2.5 L3.25,4.75")
        assertEquals(SvgPath.Segment.MoveTo(1.5f, 2.5f), segments[0])
        assertEquals(SvgPath.Segment.LineTo(3.25f, 4.75f), segments[1])
    }

    @Test
    fun `terminates on malformed input instead of spinning`() {
        // A truncated command must not loop forever — this runs inside a View's onDraw,
        // so an infinite loop would freeze the whole overlay.
        val segments = SvgPath.segments("M10 20 C1 2 3")
        assertEquals(1, segments.size)
    }

    @Test
    fun `skips unknown commands rather than throwing`() {
        val segments = SvgPath.segments("M0 0 Q1 1 2 2 L5 5")
        assertTrue(segments.any { it is SvgPath.Segment.LineTo })
    }

    @Test
    fun `parses every path the face actually uses`() {
        val all = buildList {
            add(Geometry.HEAD)
            addAll(Geometry.BODY)
            addAll(Geometry.EARS)
            addAll(Geometry.BROWS)
            addAll(Geometry.NOSE)
            add(Geometry.UPPER_LIP)
            add(Geometry.LOWER_LIP)
        }

        for (data in all) {
            val segments = SvgPath.segments(data)
            assertTrue("no segments parsed from: $data", segments.isNotEmpty())
            assertTrue("must start with a move: $data", segments[0] is SvgPath.Segment.MoveTo)
        }
    }
}
