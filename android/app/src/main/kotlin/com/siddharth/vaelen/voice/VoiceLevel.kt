package com.siddharth.vaelen.voice

/**
 * Turning what the microphone reports into how far the mouth should light up.
 *
 * Two things here are not obvious and both are audible-by-eye when wrong.
 *
 * The scale is non-linear because perceived loudness is. A linear map spends most of its
 * range on volumes nobody actually speaks at, so the face barely moves during normal
 * conversation and then slams open when you raise your voice.
 *
 * The smoothing is asymmetric — quick to open, slow to close. A mouth that tracks the signal
 * exactly flickers between syllables; one that rises fast and falls slowly catches the attack
 * of each word and rides through the gaps, which is what a real mouth does.
 *
 * Pure, and therefore tested, because none of it can be checked without standing in front of
 * the phone talking to it.
 */
object VoiceLevel {

    /** Android reports RMS roughly in this range. Below is silence, above is shouting. */
    const val QUIET_DB = -2f
    const val LOUD_DB = 10f

    private const val ATTACK = 0.55f
    private const val RELEASE = 0.14f

    /** Raw RMS in dB to a 0..1 level, curved so ordinary speech uses most of the range. */
    fun normalise(rmsDb: Float): Float {
        if (rmsDb.isNaN()) return 0f
        val linear = ((rmsDb - QUIET_DB) / (LOUD_DB - QUIET_DB)).coerceIn(0f, 1f)
        // Below 1 lifts the quiet end, which is where speech actually lives.
        return Math.pow(linear.toDouble(), 0.6).toFloat()
    }

    /**
     * One smoothing step towards [target].
     *
     * Frame-rate independent, so the mouth does not close at a different speed on a slower
     * phone — the same reply should look the same on any device.
     */
    fun smooth(current: Float, target: Float, deltaMs: Long): Float {
        val rate = if (target > current) ATTACK else RELEASE
        // 16ms is one frame at 60fps; the exponent makes a longer gap catch up proportionally.
        val factor = 1f - Math.pow((1f - rate).toDouble(), deltaMs / 16.0).toFloat()
        return (current + (target - current) * factor.coerceIn(0f, 1f)).coerceIn(0f, 1f)
    }

    /**
     * The shape of a single spoken word, 0..1, given how far through it we are.
     *
     * Text-to-speech reports word boundaries but not amplitude, so the mouth cannot follow
     * the actual sound. It follows the *rhythm* instead: a quick rise and a slower fall for
     * each word, which reads as speech far better than a mouth flapping on a timer.
     */
    fun wordEnvelope(progress: Float): Float {
        val t = progress.coerceIn(0f, 1f)
        return if (t < 0.3f) t / 0.3f else 1f - ((t - 0.3f) / 0.7f) * 0.85f
    }
}
