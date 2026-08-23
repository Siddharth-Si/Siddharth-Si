package com.siddharth.vaelen.hud

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.hypot

/**
 * The cloud generator cannot be run on a device from the environment it was written in, so
 * these are the only thing standing between a subtle bug and a face that silently draws
 * wrong on the phone. Everything asserted here is something that would otherwise show up
 * only as "it looks broken".
 */
class HeadCloudTest {

    @Test
    fun `is deterministic, so the face is identical on every launch`() {
        // A cloud that reshuffles when you reopen the app reads as a rendering glitch.
        val a = HeadCloud.generate()
        val b = HeadCloud.generate()
        assertEquals(a.points, b.points)
        assertEquals(a.edges, b.edges)
    }

    @Test
    fun `produces a dense cloud rather than a sparse outline`() {
        // The first attempt was too sparse and read as a dotted outline instead of a scan.
        val cloud = HeadCloud.generate()
        assertTrue("too few points: ${cloud.points.size}", cloud.points.size > 900)
        assertTrue("too many points: ${cloud.points.size}", cloud.points.size < 2200)
    }

    @Test
    fun `stays cheap enough to draw every frame`() {
        // Each edge is four floats in a batched drawLines call. Past a few thousand this
        // stops holding 60fps on a phone that is also rendering the app underneath.
        val cloud = HeadCloud.generate()
        assertTrue("too many edges: ${cloud.edges.size}", cloud.edges.size < 4000)
    }

    @Test
    fun `never links points across the face`() {
        // The length cap is what separates a cloud that reads as a head from one that reads
        // as a scribble — long edges cut straight across the features.
        val maxEdge = 8.5f
        val cloud = HeadCloud.generate(maxEdge = maxEdge)

        for (edge in cloud.edges) {
            val a = cloud.points[edge.a]
            val b = cloud.points[edge.b]
            val length = hypot(a.x - b.x, a.y - b.y)
            assertTrue("edge of length $length exceeds $maxEdge", length <= maxEdge + 0.01f)
        }
    }

    @Test
    fun `every edge references a real point and never itself`() {
        val cloud = HeadCloud.generate()
        for (edge in cloud.edges) {
            assertTrue(edge.a in cloud.points.indices)
            assertTrue(edge.b in cloud.points.indices)
            assertTrue(edge.a != edge.b)
        }
    }

    @Test
    fun `has no duplicate edges`() {
        // Drawing the same line twice wastes fill rate and makes it subtly brighter than
        // its neighbours, which shows up as a seam.
        val cloud = HeadCloud.generate()
        val seen = HashSet<Long>()
        for (edge in cloud.edges) {
            val lo = minOf(edge.a, edge.b).toLong()
            val hi = maxOf(edge.a, edge.b).toLong()
            assertTrue("duplicate edge $lo-$hi", seen.add(lo * 1_000_000L + hi))
        }
    }

    @Test
    fun `produces the lip points the speaking glow depends on`() {
        // If this region is ever emptied, the mouth silently stops lighting up while
        // talking — which is the one visual behaviour that was explicitly asked for.
        val cloud = HeadCloud.generate()
        val lips = cloud.points.count { it.region == HeadCloud.Region.LIP }
        assertTrue("no lip points", lips > 15)

        val jaw = cloud.points.count { it.region == HeadCloud.Region.JAW }
        assertTrue("no jaw points", jaw > 10)
    }

    @Test
    fun `builds every facial region`() {
        val cloud = HeadCloud.generate()
        val regions = cloud.points.map { it.region }.toSet()
        for (region in HeadCloud.Region.entries) {
            assertTrue("missing region $region", regions.contains(region))
        }
    }

    @Test
    fun `keeps weights within 0 to 1`() {
        // A weight outside this range becomes an out-of-range alpha, which Android clamps
        // silently — the band would just look wrong with nothing to explain why.
        for (point in HeadCloud.generate().points) {
            assertTrue(point.weight in 0f..1f)
        }
    }

    @Test
    fun `produces no NaN coordinates`() {
        // A NaN coordinate makes drawLines drop the whole batch, so one bad point would
        // erase an entire brightness band with no error anywhere.
        val cloud = HeadCloud.generate()
        for (point in cloud.points) {
            assertTrue(!point.x.isNaN() && !point.y.isNaN())
            assertTrue(!point.weight.isNaN())
        }
    }

    @Test
    fun `keeps the cloud roughly inside the design space`() {
        val cloud = HeadCloud.generate()
        for (point in cloud.points) {
            // The outer halo is deliberately allowed past the silhouette, but nothing
            // should be far outside the viewport or it will be clipped away.
            assertTrue("x out of range: ${point.x}", point.x > -20f && point.x < HeadCloud.VIEW_WIDTH + 20f)
            assertTrue("y out of range: ${point.y}", point.y > -20f && point.y < HeadCloud.VIEW_HEIGHT + 20f)
        }
    }

    @Test
    fun `concentrates points at the rim, which is what makes the silhouette appear`() {
        // No outline is ever drawn — the head's edge exists purely because points collect
        // there. If the rim ever thins out, the head stops having a shape.
        val cloud = HeadCloud.generate()
        val rim = cloud.points.count { it.region == HeadCloud.Region.RIM }
        assertTrue("rim too thin: $rim", rim > 300)
    }
}
