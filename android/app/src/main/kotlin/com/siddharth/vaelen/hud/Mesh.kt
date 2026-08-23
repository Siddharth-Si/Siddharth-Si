package com.siddharth.vaelen.hud

import kotlin.math.cos
import kotlin.math.sin

/**
 * The wireframe over the skull.
 *
 * An orthographic latitude/longitude projection of a sphere — what a wireframe head
 * actually is. Two earlier structures were tried and discarded: random scatter with
 * distance-based links (read as a cracked windscreen) and concentric rings around a pole
 * (put a bullseye clump in the middle of the forehead, because that is where every ring
 * converges). A lat/long grid has neither problem, and its edges follow the curvature,
 * which is what makes a flat drawing read as a curved surface.
 *
 * Seeded, so the small irregularity that stops it looking machine-made is identical on
 * every launch. A mesh that reshuffles when you reopen the app reads as a glitch.
 */
object Mesh {

    data class Point(val x: Float, val y: Float, val weight: Float)
    data class Edge(val a: Int, val b: Int)
    data class Result(val points: List<Point>, val edges: List<Edge>)

    private const val HALF_PI = (Math.PI / 2).toFloat()

    fun generate(
        cx: Float = Geometry.DOME_CX,
        cy: Float = Geometry.DOME_CY,
        rx: Float = Geometry.DOME_RX,
        ry: Float = Geometry.DOME_RY,
        rings: Int = Geometry.DOME_RINGS,
        segments: Int = Geometry.DOME_SEGMENTS,
        latFrom: Float = Geometry.DOME_LAT_FROM,
        latTo: Float = Geometry.DOME_LAT_TO,
        jitter: Float = 0.1f,
        seed: Int = 20260823,
    ): Result {
        val random = Mulberry32(seed)
        val points = ArrayList<Point>(rings * segments)
        val edges = ArrayList<Edge>()

        for (i in 0 until rings) {
            val latT = if (rings == 1) 0.5f else i.toFloat() / (rings - 1)
            val phi = (latFrom + (latTo - latFrom) * latT) * HALF_PI

            for (j in 0 until segments) {
                val lonT = if (segments == 1) 0.5f else j.toFloat() / (segments - 1)
                val theta = (-1f + 2f * lonT) * HALF_PI

                val wobbleA = (random.next() - 0.5f) * 2f * jitter
                val wobbleB = (random.next() - 0.5f) * 2f * jitter

                val phiJ = phi + wobbleA * (Math.PI.toFloat() / rings) / 3f
                val thetaJ = theta + wobbleB * (Math.PI.toFloat() / segments) / 3f

                points.add(
                    Point(
                        x = cx + sin(thetaJ) * cos(phiJ) * rx,
                        y = cy + sin(phiJ) * ry,
                        // Brightest where the surface faces the viewer, falling to zero at
                        // the silhouette edge. This is the shading that sells the curve.
                        weight = (cos(thetaJ) * cos(phiJ)).coerceIn(0f, 1f),
                    ),
                )
            }
        }

        for (i in 0 until rings) {
            for (j in 0 until segments) {
                val here = i * segments + j
                if (j < segments - 1) edges.add(Edge(here, here + 1))
                if (i < rings - 1) edges.add(Edge(here, here + segments))
            }
        }

        return Result(points, edges)
    }

    /** Mulberry32. Small, fast, and a dependency for this would be absurd. */
    private class Mulberry32(seed: Int) {
        private var state: Int = seed

        fun next(): Float {
            state += -0x61c88647 // 0x6d2b79f5 as a signed Int
            var t = state
            t = (t xor (t ushr 15)) * (t or 1)
            t = t xor (t + (t xor (t ushr 7)) * (t or 61))
            return ((t xor (t ushr 14)).toLong() and 0xffffffffL).toFloat() / 4294967296f
        }
    }
}
