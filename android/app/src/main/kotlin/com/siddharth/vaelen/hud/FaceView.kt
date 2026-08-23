package com.siddharth.vaelen.hud

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.view.View
import kotlin.math.max
import kotlin.math.min

/**
 * The holographic face, drawn straight onto a Canvas.
 *
 * A plain `View` rather than Compose, deliberately. This is hosted inside a WindowManager
 * overlay, and putting Compose in an overlay window requires wiring up lifecycle, saved
 * state and view-model owners by hand — fiddly plumbing in exactly the place that cannot be
 * tested from here. A custom View has none of that.
 */
class FaceView(context: Context) : View(context) {

    enum class State { IDLE, LISTENING, THINKING, SPEAKING }

    var state: State = State.IDLE
        set(value) {
            field = value
            invalidate()
        }

    /** 0..1. Driven by mic level while listening, by word boundaries while speaking. */
    var mouthOpen: Float = 0f
        set(value) {
            field = value.coerceIn(0f, 1f)
            invalidate()
        }

    /** 1 = eyes open, 0 = shut. */
    var eyelid: Float = 1f
        set(value) {
            field = value.coerceIn(0f, 1f)
            invalidate()
        }

    private val mesh = Mesh.generate()

    private val stroke = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeCap = Paint.Cap.ROUND
    }
    private val fill = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.FILL
    }

    private var scale = 1f
    private val paths = HashMap<String, Path>()

    /**
     * Blinking, on a randomised 3-7 second interval.
     *
     * Randomised because a metronome blink is one of those details that reads as wrong long
     * before anyone can say why — real blinking is irregular, and a perfectly regular one
     * makes the face look like a machine imitating a face. Suppressed while speaking, so two
     * unrelated animations don't run over each other.
     */
    private val blink = object : Runnable {
        override fun run() {
            if (state != State.SPEAKING) animateBlink()
            postDelayed(this, 3000L + (Math.random() * 4000L).toLong())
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

    /** Closes fast and opens slower, which is what an eyelid actually does. */
    private fun animateBlink() {
        val closing = android.animation.ValueAnimator.ofFloat(1f, 0f).setDuration(70)
        val opening = android.animation.ValueAnimator.ofFloat(0f, 1f).setDuration(110)
        closing.addUpdateListener { eyelid = it.animatedValue as Float }
        opening.addUpdateListener { eyelid = it.animatedValue as Float }
        closing.addListener(object : android.animation.AnimatorListenerAdapter() {
            override fun onAnimationEnd(animation: android.animation.Animator) {
                opening.start()
            }
        })
        closing.start()
    }

    override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
        super.onSizeChanged(w, h, oldw, oldh)
        // Fit the 200x260 design space into whatever we were given, preserving aspect.
        scale = min(w / Geometry.VIEW_WIDTH, h / Geometry.VIEW_HEIGHT)
        // Cached because parsing on every frame would allocate inside onDraw.
        paths.clear()
    }

    private fun path(data: String): Path =
        paths.getOrPut(data) { SvgPath.toPath(data, scale) }

    private fun accent(): Int = when (state) {
        State.LISTENING -> Color.parseColor("#8BF0B0")
        else -> Color.parseColor("#7FD6FF")
    }

    /**
     * Stacks one stroke three times — wide and faint underneath, thin and bright on top.
     * Android's renderer has no cheap blur, and without this the face is flat line art
     * rather than something glowing.
     */
    private fun glow(canvas: Canvas, p: Path, colour: Int, width: Float, alpha: Float = 1f) {
        stroke.color = colour
        stroke.strokeWidth = width * 5f * scale
        stroke.alpha = (0.06f * alpha * 255).toInt().coerceIn(0, 255)
        canvas.drawPath(p, stroke)

        stroke.strokeWidth = width * 2.4f * scale
        stroke.alpha = (0.16f * alpha * 255).toInt().coerceIn(0, 255)
        canvas.drawPath(p, stroke)

        stroke.strokeWidth = max(1f, width * scale)
        stroke.alpha = (0.95f * alpha * 255).toInt().coerceIn(0, 255)
        canvas.drawPath(p, stroke)
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        if (scale <= 0f) return

        val colour = accent()

        // Base rings — the platform the head floats above.
        stroke.color = colour
        Geometry.BASE_RINGS.forEachIndexed { index, (rx, ry) ->
            stroke.strokeWidth = (if (index == Geometry.BASE_RINGS.lastIndex) 1.6f else 1f) * scale
            stroke.alpha = ((0.35f + index * 0.16f) * 255).toInt().coerceIn(0, 255)
            canvas.drawOval(
                (Geometry.BASE_CX - rx) * scale,
                (Geometry.BASE_CY - ry) * scale,
                (Geometry.BASE_CX + rx) * scale,
                (Geometry.BASE_CY + ry) * scale,
                stroke,
            )
        }

        for (data in Geometry.BODY) glow(canvas, path(data), colour, 0.9f, 0.7f)

        // A faint wash inside the silhouette so the head reads as a volume, not an outline.
        fill.color = Color.argb(30, 30, 90, 130)
        canvas.drawPath(path(Geometry.HEAD), fill)
        glow(canvas, path(Geometry.HEAD), colour, 1.2f)

        drawMesh(canvas, colour)

        for (data in Geometry.EARS) glow(canvas, path(data), colour, 0.85f, 0.75f)
        for (data in Geometry.BROWS) glow(canvas, path(data), colour, 0.8f, 0.6f)
        for (data in Geometry.NOSE) glow(canvas, path(data), colour, 0.8f, 0.65f)

        drawMouth(canvas, colour)
        drawEyes(canvas, colour)
    }

    private fun drawMesh(canvas: Canvas, colour: Int) {
        stroke.color = colour
        stroke.strokeWidth = 0.3f * scale

        for (edge in mesh.edges) {
            val a = mesh.points.getOrNull(edge.a) ?: continue
            val b = mesh.points.getOrNull(edge.b) ?: continue
            val strength = ((a.weight + b.weight) / 2f) * 0.34f + 0.06f
            stroke.alpha = (strength * 255).toInt().coerceIn(0, 255)
            canvas.drawLine(a.x * scale, a.y * scale, b.x * scale, b.y * scale, stroke)
        }

        fill.color = colour
        for (point in mesh.points) {
            fill.alpha = ((0.25f + point.weight * 0.5f) * 255).toInt().coerceIn(0, 255)
            canvas.drawCircle(
                point.x * scale,
                point.y * scale,
                (0.35f + point.weight * 0.75f) * scale,
                fill,
            )
        }
        fill.alpha = 255
    }

    private fun drawMouth(canvas: Canvas, colour: Int) {
        glow(canvas, path(Geometry.UPPER_LIP), colour, 0.9f, 0.85f)

        // The dark interior. A dropped lower lip on its own is a downturned mouth — a
        // frown, not speech.
        fill.color = Color.parseColor("#050A12")
        fill.alpha = ((0.55f + mouthOpen * 0.4f) * 255).toInt().coerceIn(0, 255)
        val gape = (0.6f + mouthOpen * 5f) * scale
        val halfWidth = (11f - mouthOpen * 1.5f) * scale
        val mouthY = (Geometry.MOUTH_Y + mouthOpen * 3f) * scale
        canvas.drawOval(
            Geometry.MOUTH_CX * scale - halfWidth,
            mouthY - gape,
            Geometry.MOUTH_CX * scale + halfWidth,
            mouthY + gape,
            fill,
        )
        fill.alpha = 255

        canvas.save()
        canvas.translate(0f, mouthOpen * 9f * scale)
        glow(canvas, path(Geometry.LOWER_LIP), colour, 0.9f, 0.85f)
        canvas.restore()
    }

    /** Three stacked ellipses: a bright core with two haloes. Flat bars read as sunglasses. */
    private fun drawEyes(canvas: Canvas, colour: Int) {
        val openness = if (state == State.THINKING) eyelid * 0.5f else eyelid

        for (x in listOf(Geometry.EYE_LEFT_X, Geometry.EYE_RIGHT_X)) {
            drawEyeLayer(canvas, x, colour, 2.6f, 0.10f, openness)
            drawEyeLayer(canvas, x, colour, 1.5f, 0.22f, openness)
            drawEyeLayer(canvas, x, Color.parseColor("#DFF4FF"), 1f, 0.95f, openness)
        }
    }

    private fun drawEyeLayer(
        canvas: Canvas,
        x: Float,
        colour: Int,
        spread: Float,
        alpha: Float,
        openness: Float,
    ) {
        fill.color = colour
        fill.alpha = (alpha * 255).toInt().coerceIn(0, 255)
        val rx = Geometry.EYE_RX * spread * scale
        // Blinking squashes vertically, which is what an eyelid does; a fading eye just
        // looks like a bulb being dimmed.
        val ry = Geometry.EYE_RY * spread * scale * max(0.04f, openness)
        val cy = Geometry.EYE_Y * scale
        canvas.drawOval(x * scale - rx, cy - ry, x * scale + rx, cy + ry, fill)
        fill.alpha = 255
    }
}
