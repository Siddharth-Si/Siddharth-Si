package com.siddharth.vaelen.hud

import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.sin

/**
 * A head made of particles, not lines.
 *
 * The reference this matches is a point cloud: the silhouette emerges from a dense rim of
 * dots rather than any drawn outline, and the nose, lips and eye sockets are legible purely
 * because more points collect along them. So points come first and every edge is derived
 * from proximity — the opposite of the earlier versions, which drew shapes and scattered
 * dots on top.
 *
 * Pure Kotlin with no Android types, so it runs in a JVM unit test. That matters: there is
 * no Android SDK in the environment this was written in, and a generator this fiddly is not
 * something to first exercise on a phone.
 *
 * Tuned against a rendered preview (`scripts/preview-cloud.ts`), so the constants here are
 * the ones that were actually looked at.
 */
object HeadCloud {

    /** Which part of the face a point belongs to — this is what lets the mouth light up. */
    enum class Region { RIM, SKULL, BROW, EYE, NOSE, LIP, JAW, NECK }

    data class Point(val x: Float, val y: Float, val weight: Float, val region: Region)
    data class Edge(val a: Int, val b: Int, val weight: Float)
    data class Result(val points: List<Point>, val edges: List<Edge>)

    /** The design space. Everything scales from this. */
    const val VIEW_WIDTH = 200f
    const val VIEW_HEIGHT = 215f

    const val EYE_Y = 92f
    const val EYE_LEFT_X = 79f
    const val EYE_RIGHT_X = 121f

    /** Head silhouette, as cubic segments. Sampled rather than drawn. */
    private val OUTLINE_SEGMENTS = arrayOf(
        floatArrayOf(100f, 14f, 68f, 14f, 47f, 38f, 47f, 72f),
        floatArrayOf(47f, 72f, 47f, 91f, 50f, 103f, 57f, 113f),
        floatArrayOf(57f, 113f, 66f, 130f, 83f, 149f, 100f, 149f),
        floatArrayOf(100f, 149f, 117f, 149f, 134f, 130f, 143f, 113f),
        floatArrayOf(143f, 113f, 150f, 103f, 153f, 91f, 153f, 72f),
        floatArrayOf(153f, 72f, 153f, 38f, 132f, 14f, 100f, 14f),
    )

    private class Feature(val region: Region, val density: Int, val pts: Array<FloatArray>)

    /**
     * Extra points collect along these, so features emerge from density instead of being
     * drawn as outlines — which is exactly what makes the reference look like a scan rather
     * than a diagram.
     */
    private val FEATURES: Array<Feature> by lazy {
        arrayOf(
            Feature(Region.NOSE, 3, arrayOf(f(100, 84), f(100, 96), f(100, 106), f(100, 114))),
            Feature(Region.NOSE, 3, arrayOf(f(92, 118), f(96, 121), f(100, 122), f(104, 121), f(108, 118))),
            Feature(Region.NOSE, 2, arrayOf(f(93, 112), f(96, 116), f(104, 116), f(107, 112))),
            Feature(Region.LIP, 4, arrayOf(f(86, 131), f(92, 128), f(100, 129), f(108, 128), f(114, 131))),
            Feature(Region.LIP, 4, arrayOf(f(86, 131), f(92, 136), f(100, 137), f(108, 136), f(114, 131))),
            Feature(Region.LIP, 3, arrayOf(f(88, 131), f(94, 131), f(100, 131), f(106, 131), f(112, 131))),
            Feature(Region.BROW, 3, arrayOf(f(66, 82), f(74, 77), f(84, 76), f(93, 79))),
            Feature(Region.BROW, 3, arrayOf(f(134, 82), f(126, 77), f(116, 76), f(107, 79))),
            Feature(Region.EYE, 3, eyeRing(EYE_LEFT_X, EYE_Y)),
            Feature(Region.EYE, 3, eyeRing(EYE_RIGHT_X, EYE_Y)),
            Feature(Region.JAW, 2, arrayOf(f(70, 126), f(80, 140), f(90, 146), f(100, 147), f(110, 146), f(120, 140), f(130, 126))),
            Feature(Region.JAW, 2, arrayOf(f(62, 100), f(70, 110), f(80, 118))),
            Feature(Region.JAW, 2, arrayOf(f(138, 100), f(130, 110), f(120, 118))),
        )
    }

    private fun f(x: Int, y: Int) = floatArrayOf(x.toFloat(), y.toFloat())

    private fun eyeRing(cx: Float, cy: Float): Array<FloatArray> =
        Array(10) { i ->
            val a = (i / 10f) * Math.PI.toFloat() * 2f
            floatArrayOf(cx + cos(a) * 11f, cy + sin(a) * 6.5f)
        }

    fun generate(
        rimPoints: Int = 340,
        interiorSpacing: Float = 4.2f,
        neighbours: Int = 3,
        maxEdge: Float = 8.5f,
        seed: Int = 20260823,
    ): Result {
        val random = Mulberry32(seed)
        val outline = sampleOutline()
        val points = ArrayList<Point>(1400)

        fun push(x: Float, y: Float, weight: Float, region: Region) {
            points.add(Point(x, y, weight.coerceIn(0f, 1f), region))
        }

        // 1. The rim. Dense, bright, scattered a little either side of the silhouette —
        //    this is what makes the head's edge appear without an outline being drawn.
        for (i in 0 until rimPoints) {
            val p = outline[(i * outline.size / rimPoints) % outline.size]
            push(
                p[0] + (random.next() - 0.5f) * 5f,
                p[1] + (random.next() - 0.5f) * 5f,
                0.75f + random.next() * 0.25f,
                Region.RIM,
            )
        }

        // 2. A sparse halo just outside, so the head dissolves into the dark instead of
        //    stopping at a hard boundary.
        val haloCount = (rimPoints * 0.4f).toInt()
        for (i in 0 until haloCount) {
            val p = outline[(random.next() * outline.size).toInt().coerceIn(0, outline.size - 1)]
            val dx = p[0] - 100f
            val dy = p[1] - 82f
            val len = hypot(dx, dy).takeIf { it > 0.001f } ?: 1f
            val out = 3f + random.next() * 11f
            push(p[0] + dx / len * out, p[1] + dy / len * out, 0.25f + random.next() * 0.4f, Region.RIM)
        }

        // 3. Interior fill on a jittered grid. A regular grid reads as graph paper; the
        //    jitter is what makes the triangulation irregular the way the reference is.
        var y = 20f
        while (y < 150f) {
            var x = 44f
            while (x < 156f) {
                val jx = x + (random.next() - 0.5f) * interiorSpacing * 0.9f
                val jy = y + (random.next() - 0.5f) * interiorSpacing * 0.9f
                if (inside(jx, jy, outline)) {
                    push(jx, jy, 0.22f + random.next() * 0.34f, Region.SKULL)
                }
                x += interiorSpacing
            }
            y += interiorSpacing
        }

        // 4. Features.
        for (feature in FEATURES) {
            for (i in 0 until feature.pts.size - 1) {
                val a = feature.pts[i]
                val b = feature.pts[i + 1]
                for (d in 0 until feature.density) {
                    val t = d.toFloat() / feature.density
                    push(
                        a[0] + (b[0] - a[0]) * t + (random.next() - 0.5f) * 2.2f,
                        a[1] + (b[1] - a[1]) * t + (random.next() - 0.5f) * 2.2f,
                        0.7f + random.next() * 0.3f,
                        feature.region,
                    )
                }
            }
        }

        // 5. A short neck, fading out. The reference is essentially all head.
        for (i in 0 until 34) {
            val t = random.next()
            val halfWidth = 15f + t * 26f
            push(
                100f + (random.next() - 0.5f) * 2f * halfWidth,
                148f + t * 34f,
                (0.5f - t * 0.42f) * (0.6f + random.next() * 0.4f),
                Region.NECK,
            )
        }

        return Result(points, connect(points, neighbours, maxEdge))
    }

    /**
     * Edges from proximity, with long links dropped.
     *
     * The length cap is not a detail: without it, edges cut straight across the face and the
     * whole thing collapses into a scribble. It was the single biggest difference between a
     * cloud that reads as a head and one that reads as noise.
     */
    private fun connect(points: List<Point>, neighbours: Int, maxEdge: Float): List<Edge> {
        val edges = ArrayList<Edge>(points.size * neighbours)
        val seen = HashSet<Long>(points.size * neighbours * 2)
        val maxSq = maxEdge * maxEdge

        val candidates = ArrayList<IntArray>(32)
        for (i in points.indices) {
            val a = points[i]
            candidates.clear()

            for (j in points.indices) {
                if (i == j) continue
                val b = points[j]
                val dx = a.x - b.x
                val dy = a.y - b.y
                val distSq = dx * dx + dy * dy
                if (distSq > maxSq) continue
                // Distance is quantised into the second slot so the list can be sorted
                // without boxing a float per candidate.
                candidates.add(intArrayOf(j, (distSq * 1000f).toInt()))
            }

            candidates.sortBy { it[1] }

            for (k in 0 until minOf(neighbours, candidates.size)) {
                val j = candidates[k][0]
                val key = if (i < j) i.toLong() * 1_000_000L + j else j.toLong() * 1_000_000L + i
                if (!seen.add(key)) continue
                edges.add(Edge(i, j, (a.weight + points[j].weight) / 2f))
            }
        }

        return edges
    }

    private fun sampleOutline(steps: Int = 26): Array<FloatArray> {
        val out = ArrayList<FloatArray>(OUTLINE_SEGMENTS.size * steps)
        for (s in OUTLINE_SEGMENTS) {
            for (i in 0 until steps) {
                out.add(cubic(s, i.toFloat() / steps))
            }
        }
        return out.toTypedArray()
    }

    private fun cubic(s: FloatArray, t: Float): FloatArray {
        val u = 1f - t
        val a = u * u * u
        val b = 3f * u * u * t
        val c = 3f * u * t * t
        val d = t * t * t
        return floatArrayOf(
            a * s[0] + b * s[2] + c * s[4] + d * s[6],
            a * s[1] + b * s[3] + c * s[5] + d * s[7],
        )
    }

    private fun inside(x: Float, y: Float, poly: Array<FloatArray>): Boolean {
        var result = false
        var j = poly.size - 1
        for (i in poly.indices) {
            val xi = poly[i][0]
            val yi = poly[i][1]
            val xj = poly[j][0]
            val yj = poly[j][1]
            if ((yi > y) != (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) result = !result
            j = i
        }
        return result
    }

    /** Mulberry32. Seeded so the cloud is identical on every launch. */
    private class Mulberry32(seed: Int) {
        private var state: Int = seed

        fun next(): Float {
            state += -0x61c88647
            var t = state
            t = (t xor (t ushr 15)) * (t or 1)
            t = t xor (t + (t xor (t ushr 7)) * (t or 61))
            return ((t xor (t ushr 14)).toLong() and 0xffffffffL).toFloat() / 4294967296f
        }
    }
}
