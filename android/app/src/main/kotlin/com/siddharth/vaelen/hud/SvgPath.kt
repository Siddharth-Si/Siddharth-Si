package com.siddharth.vaelen.hud

import android.graphics.Path

/**
 * A deliberately tiny SVG path parser: M, L, C, Z, and nothing else.
 *
 * Android exposes no public API for turning SVG path data into a `Path`
 * (`androidx.core.graphics.PathParser` is restricted), and the alternative is transcribing
 * every curve into `cubicTo` calls by hand — hundreds of lines of unreadable coordinates,
 * where the geometry currently reads like the shape it describes.
 *
 * Split in two on purpose. `segments()` is pure Kotlin with no Android types, so it runs in
 * a JVM unit test; `toPath()` is a thin loop that only forwards those segments to `Path`.
 * That matters because there is no Android SDK in the environment this was written in — the
 * parser cannot be run here, so as much of it as possible is made runnable in CI instead.
 */
object SvgPath {

    /** One drawing instruction, already scaled. */
    sealed interface Segment {
        data class MoveTo(val x: Float, val y: Float) : Segment
        data class LineTo(val x: Float, val y: Float) : Segment
        data class CubicTo(
            val c1x: Float,
            val c1y: Float,
            val c2x: Float,
            val c2y: Float,
            val x: Float,
            val y: Float,
        ) : Segment
        data object Close : Segment
    }

    fun toPath(data: String, scale: Float): Path {
        val path = Path()
        for (segment in segments(data, scale)) {
            when (segment) {
                is Segment.MoveTo -> path.moveTo(segment.x, segment.y)
                is Segment.LineTo -> path.lineTo(segment.x, segment.y)
                is Segment.CubicTo -> path.cubicTo(
                    segment.c1x,
                    segment.c1y,
                    segment.c2x,
                    segment.c2y,
                    segment.x,
                    segment.y,
                )
                is Segment.Close -> path.close()
            }
        }
        return path
    }

    /** Pure: no Android types, so this is the part CI can actually verify. */
    fun segments(data: String, scale: Float = 1f): List<Segment> {
        val tokens = tokenize(data)
        val out = ArrayList<Segment>()

        var i = 0
        while (i < tokens.size) {
            when (tokens[i]) {
                "M" -> {
                    if (i + 2 >= tokens.size) break
                    out.add(Segment.MoveTo(scaled(tokens[i + 1], scale), scaled(tokens[i + 2], scale)))
                    i += 3
                }

                "L" -> {
                    if (i + 2 >= tokens.size) break
                    out.add(Segment.LineTo(scaled(tokens[i + 1], scale), scaled(tokens[i + 2], scale)))
                    i += 3
                }

                "C" -> {
                    // Cubic segments repeat without repeating the command letter, so keep
                    // consuming sextuples until a letter or the end of input.
                    var j = i + 1
                    while (j + 5 < tokens.size && !isCommand(tokens[j])) {
                        out.add(
                            Segment.CubicTo(
                                scaled(tokens[j], scale),
                                scaled(tokens[j + 1], scale),
                                scaled(tokens[j + 2], scale),
                                scaled(tokens[j + 3], scale),
                                scaled(tokens[j + 4], scale),
                                scaled(tokens[j + 5], scale),
                            ),
                        )
                        j += 6
                    }
                    // No valid sextuple consumed: step past the command rather than spin.
                    i = if (j > i + 1) j else i + 1
                }

                "Z", "z" -> {
                    out.add(Segment.Close)
                    i += 1
                }

                // Anything unrecognised is skipped rather than thrown. A malformed path
                // should leave a gap in the drawing, not crash the overlay you are looking at.
                else -> i += 1
            }
        }

        return out
    }

    private fun scaled(token: String, scale: Float): Float =
        (token.toFloatOrNull() ?: 0f) * scale

    private fun isCommand(token: String): Boolean =
        token.length == 1 && token[0].isLetter()

    private fun tokenize(data: String): List<String> {
        val out = ArrayList<String>()
        val number = StringBuilder()

        fun flush() {
            if (number.isNotEmpty()) {
                out.add(number.toString())
                number.setLength(0)
            }
        }

        for (char in data) {
            when {
                char.isLetter() -> {
                    flush()
                    out.add(char.toString())
                }

                char == ',' || char.isWhitespace() -> flush()

                // A minus sign starts a new number rather than continuing one, except
                // straight after an exponent marker.
                char == '-' -> {
                    if (number.isNotEmpty() && number.last() != 'e' && number.last() != 'E') flush()
                    number.append(char)
                }

                else -> number.append(char)
            }
        }
        flush()

        return out
    }
}
