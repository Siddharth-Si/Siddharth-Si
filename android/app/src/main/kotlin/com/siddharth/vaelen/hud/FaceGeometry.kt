package com.siddharth.vaelen.hud

/**
 * Where the face's features are, and how brightly they burn.
 *
 * The face is a photograph now rather than something drawn, which moves the hard problem:
 * the picture is already right, so all that matters is landing the glows exactly on the eyes
 * and the lip line. A few pixels out and the mouth appears to light up a chin.
 *
 * The feature fractions were measured off the asset by `scripts/key-face.ts` rather than
 * guessed — the eyes are by far the brightest thing in the image, so their centroids can be
 * found directly. Everything is a fraction of the image, so it survives any view size.
 *
 * Pure Kotlin with no Android types, because there is no Android SDK in the environment this
 * was written in and CI is the only compiler. The fitting arithmetic in particular is worth
 * a test: it is the thing standing between a glow on the lips and a glow on the cheek.
 */
object FaceGeometry {

    const val LEFT_EYE_X = 0.298f
    const val LEFT_EYE_Y = 0.409f
    const val RIGHT_EYE_X = 0.692f
    const val RIGHT_EYE_Y = 0.408f
    const val MOUTH_X = 0.497f
    const val MOUTH_Y = 0.646f

    /** Radius of an eye's bloom, as a fraction of the fitted square. */
    const val EYE_RADIUS = 0.05f

    /** Half-width of the mouth glow. Matches the ellipse tuned in the rendered preview. */
    const val MOUTH_RADIUS = 0.145f

    /**
     * The scrim's centre and radius. It sits behind the head so the hologram has something
     * to read against — cyan particles over a white app are almost no contrast, and an
     * overlay has no say in what is underneath it.
     */
    const val SCRIM_Y = 0.46f
    const val SCRIM_RADIUS = 0.56f

    /** The square the image occupies inside a view of any shape. */
    data class Fit(val left: Float, val top: Float, val size: Float)

    /**
     * Largest centred square that fits. The asset is square, and letterboxing it keeps the
     * face's proportions — stretching it to the view would be visible immediately.
     */
    fun fit(viewWidth: Float, viewHeight: Float): Fit {
        val size = minOf(viewWidth, viewHeight).coerceAtLeast(0f)
        return Fit(
            left = (viewWidth - size) / 2f,
            top = (viewHeight - size) / 2f,
            size = size,
        )
    }

    fun x(fit: Fit, fraction: Float): Float = fit.left + fraction * fit.size

    fun y(fit: Fit, fraction: Float): Float = fit.top + fraction * fit.size

    fun scale(fit: Fit, fraction: Float): Float = fraction * fit.size

    /**
     * How hard the lips burn, 0..1.
     *
     * Nothing while quiet: a mouth that glows permanently is a mouth that says nothing about
     * whether it is talking. While speaking it never drops to zero either, so the lips stay
     * lit between words instead of strobing on every syllable.
     */
    fun mouthGlow(speaking: Boolean, mouthOpen: Float): Float =
        if (!speaking) 0f else (0.4f + mouthOpen.coerceIn(0f, 1f) * 0.6f)

    /**
     * The mouth glow's vertical squash.
     *
     * A circular bloom over a mouth reads as a ball of light; flattened to roughly a tenth
     * of its width it reads as a lit lip line, which is what was asked for. It opens a
     * little with the voice on top of that.
     */
    fun mouthSquash(mouthOpen: Float): Float =
        0.076f + mouthOpen.coerceIn(0f, 1f) * 0.090f

    /**
     * Eye brightness. Dimmed while thinking so the face reads as looking inward, and
     * squeezed to nothing by a blink — which is a vertical squash, not a fade, because a
     * fading eye looks like a bulb being dimmed rather than a lid coming down.
     */
    fun eyeGlow(thinking: Boolean): Float = if (thinking) 0.55f else 1f
}
