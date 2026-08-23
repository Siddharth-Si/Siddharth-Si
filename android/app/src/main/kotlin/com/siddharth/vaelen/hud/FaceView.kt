package com.siddharth.vaelen.hud

import android.animation.Animator
import android.animation.AnimatorListenerAdapter
import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.view.View

/**
 * The holographic head, drawn as a particle cloud.
 *
 * Performance is the whole design here. The cloud is ~1200 points and ~2300 edges, and
 * calling `drawLine` that many times per frame would not hold 60fps on a phone — especially
 * not while the app underneath is also drawing. So the geometry is flattened once into
 * `FloatArray`s bucketed by brightness, and each frame is a handful of batched `drawLines`
 * and `drawPoints` calls instead of thousands of individual ones.
 *
 * A plain `View` rather than Compose, because this is hosted inside a WindowManager overlay
 * and putting Compose there means wiring lifecycle, saved-state and view-model owners by
 * hand — fiddly plumbing in exactly the place that cannot be tested from here.
 */
class FaceView(context: Context) : View(context) {

    enum class State { IDLE, LISTENING, THINKING, SPEAKING }

    var state: State = State.IDLE
        set(value) {
            val was = field
            field = value
            if (was != value) invalidate()
        }

    /** 0..1. Mic level while listening, word boundaries while speaking. */
    var mouthOpen: Float = 0f
        set(value) {
            field = value.coerceIn(0f, 1f)
            if (state == State.SPEAKING || state == State.LISTENING) invalidate()
        }

    var eyelid: Float = 1f
        set(value) {
            field = value.coerceIn(0f, 1f)
            invalidate()
        }

    /** Shared: generation is a one-off O(n²) pass, and the cloud is identical every time. */
    private val cloud = sharedCloud()

    /** Three brightness bands. More would be imperceptible; fewer looks flat. */
    private val bandLines = arrayOfNulls<FloatArray>(BANDS)
    private val bandPoints = arrayOfNulls<FloatArray>(BANDS)

    /** The parts that light up while speaking, kept separate so they can be drawn twice. */
    private var litLines: FloatArray? = null
    private var litPoints: FloatArray? = null

    private val linePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeCap = Paint.Cap.ROUND
    }
    private val dotPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeCap = Paint.Cap.ROUND
    }
    private val fill = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL }

    private var scale = 1f

    /**
     * Blinking, on a randomised 3-7 second interval, suppressed while speaking.
     *
     * Randomised because a metronome blink reads as wrong long before anyone can say why —
     * real blinking is irregular, and a perfectly regular one makes a face look like a
     * machine imitating one.
     */
    private val blink = object : Runnable {
        override fun run() {
            if (state != State.SPEAKING) animateBlink()
            postDelayed(this, 3000L + (Math.random() * 4000).toLong())
        }
    }

    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        postDelayed(blink, 2000L)
    }

    override fun onDetachedFromWindow() {
        removeCallbacks(blink)
        super.onDetachedFromWindow()
    }

    private fun animateBlink() {
        val closing = ValueAnimator.ofFloat(1f, 0f).setDuration(70)
        val opening = ValueAnimator.ofFloat(0f, 1f).setDuration(110)
        closing.addUpdateListener { eyelid = it.animatedValue as Float }
        opening.addUpdateListener { eyelid = it.animatedValue as Float }
        closing.addListener(object : AnimatorListenerAdapter() {
            override fun onAnimationEnd(animation: Animator) = opening.start()
        })
        closing.start()
    }

    override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
        super.onSizeChanged(w, h, oldw, oldh)
        scale = minOf(w / HeadCloud.VIEW_WIDTH, h / HeadCloud.VIEW_HEIGHT)
        flatten()
    }

    /**
     * Flatten the cloud into batched arrays, once.
     *
     * `drawLines` takes points in fours (x1,y1,x2,y2) and `drawPoints` in twos, so each
     * band becomes one contiguous array and one draw call.
     */
    private fun flatten() {
        val lineBands = Array(BANDS) { ArrayList<Float>() }
        val pointBands = Array(BANDS) { ArrayList<Float>() }
        val lit = ArrayList<Float>()
        val litDots = ArrayList<Float>()

        for (edge in cloud.edges) {
            val a = cloud.points.getOrNull(edge.a) ?: continue
            val b = cloud.points.getOrNull(edge.b) ?: continue
            val target = if (isLit(a.region) || isLit(b.region)) lit else lineBands[band(edge.weight)]
            target.add(a.x * scale)
            target.add(a.y * scale)
            target.add(b.x * scale)
            target.add(b.y * scale)
        }

        for (point in cloud.points) {
            val target = if (isLit(point.region)) litDots else pointBands[band(point.weight)]
            target.add(point.x * scale)
            target.add(point.y * scale)
        }

        for (i in 0 until BANDS) {
            bandLines[i] = lineBands[i].toFloatArray()
            bandPoints[i] = pointBands[i].toFloatArray()
        }
        litLines = lit.toFloatArray()
        litPoints = litDots.toFloatArray()
    }

    /** Lips and jaw — the parts that actually move when you talk. */
    private fun isLit(region: HeadCloud.Region): Boolean =
        region == HeadCloud.Region.LIP || region == HeadCloud.Region.JAW

    private fun band(weight: Float): Int =
        (weight * BANDS).toInt().coerceIn(0, BANDS - 1)

    private fun accent(): Int =
        if (state == State.LISTENING) Color.parseColor("#5BF2C0") else Color.parseColor("#26D9FF")

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        if (scale <= 0f) return

        val colour = accent()
        val speaking = state == State.SPEAKING

        linePaint.color = colour
        dotPaint.color = colour

        for (i in 0 until BANDS) {
            val brightness = (i + 1f) / BANDS

            bandLines[i]?.takeIf { it.isNotEmpty() }?.let { lines ->
                linePaint.strokeWidth = 0.17f * scale
                linePaint.alpha = ((brightness * 0.62f + 0.14f) * 255).toInt().coerceIn(0, 255)
                canvas.drawLines(lines, linePaint)
            }

            bandPoints[i]?.takeIf { it.isNotEmpty() }?.let { dots ->
                // drawPoints renders each point at strokeWidth across, so size varies by band.
                dotPaint.strokeWidth = (0.56f + brightness * 1.24f) * scale
                dotPaint.alpha = ((0.34f + brightness * 0.66f) * 255).toInt().coerceIn(0, 255)
                canvas.drawPoints(dots, dotPaint)
            }
        }

        drawLitRegions(canvas, speaking)
        drawEyes(canvas, colour)
    }

    /**
     * The mouth and jaw, brightened while speaking.
     *
     * Drawn as a wide faint halo under a bright core rather than simply switching to white —
     * switching colour blew the mouth out into a solid blob instead of making it glow.
     */
    private fun drawLitRegions(canvas: Canvas, speaking: Boolean) {
        val litColour = if (speaking) Color.parseColor("#8CEEFF") else accent()
        // Mouth movement rides on top of the speaking state, so a mid-word frame is brighter
        // than a between-words one and the glow pulses with the voice.
        val intensity = if (speaking) 0.55f + mouthOpen * 0.45f else 0f

        litPoints?.takeIf { it.isNotEmpty() }?.let { dots ->
            if (intensity > 0f) {
                dotPaint.color = litColour
                dotPaint.strokeWidth = 4.2f * scale
                dotPaint.alpha = (0.13f * intensity * 255).toInt().coerceIn(0, 255)
                canvas.drawPoints(dots, dotPaint)
            }
            dotPaint.color = litColour
            dotPaint.strokeWidth = (1.1f + intensity * 0.7f) * scale
            dotPaint.alpha = ((0.55f + intensity * 0.45f) * 255).toInt().coerceIn(0, 255)
            canvas.drawPoints(dots, dotPaint)
        }

        litLines?.takeIf { it.isNotEmpty() }?.let { lines ->
            linePaint.color = litColour
            linePaint.strokeWidth = (0.17f + intensity * 0.2f) * scale
            linePaint.alpha = ((0.45f + intensity * 0.5f) * 255).toInt().coerceIn(0, 255)
            canvas.drawLines(lines, linePaint)
        }
    }

    /** A bright core with two haloes. Flat shapes read as sunglasses. */
    private fun drawEyes(canvas: Canvas, colour: Int) {
        val openness = if (state == State.THINKING) eyelid * 0.5f else eyelid

        for (x in floatArrayOf(HeadCloud.EYE_LEFT_X, HeadCloud.EYE_RIGHT_X)) {
            eyeLayer(canvas, x, colour, 9f, 5.5f, 0.18f, openness)
            eyeLayer(canvas, x, colour, 5f, 3.2f, 0.5f, openness)
            eyeLayer(canvas, x, Color.parseColor("#CFF4FF"), 2.6f, 1.9f, 0.98f, openness)
        }
    }

    private fun eyeLayer(
        canvas: Canvas,
        x: Float,
        colour: Int,
        rx: Float,
        ry: Float,
        alpha: Float,
        openness: Float,
    ) {
        fill.color = colour
        fill.alpha = (alpha * 255).toInt().coerceIn(0, 255)
        val cx = x * scale
        val cy = HeadCloud.EYE_Y * scale
        val halfW = rx * scale
        // Blinking squashes vertically, which is what an eyelid does. A fading eye just
        // looks like a bulb being dimmed.
        val halfH = ry * scale * maxOf(0.04f, openness)
        canvas.drawOval(cx - halfW, cy - halfH, cx + halfW, cy + halfH, fill)
        fill.alpha = 255
    }

    private companion object {
        const val BANDS = 3

        /**
         * Built once for the process. `connect()` compares every point against every other,
         * which is fine as a one-off but not something to repay each time the overlay is
         * summoned — and the generator is seeded, so every instance would be identical anyway.
         */
        private val CLOUD: HeadCloud.Result by lazy { HeadCloud.generate() }

        fun sharedCloud(): HeadCloud.Result = CLOUD
    }
}
