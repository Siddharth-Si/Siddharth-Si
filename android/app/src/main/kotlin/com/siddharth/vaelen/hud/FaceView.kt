package com.siddharth.vaelen.hud

import android.animation.Animator
import android.animation.AnimatorListenerAdapter
import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RadialGradient
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.Shader
import android.view.View
import android.view.animation.LinearInterpolator
import com.siddharth.vaelen.R

/**
 * The holographic head.
 *
 * This is the reference image itself, not a drawing of it. Two attempts at drawing one were
 * rejected on sight, and the reason is not really fixable: the reference is a rendered scan
 * with thousands of finely varied particles, and code that reproduces it convincingly is a
 * much harder problem than it looks. The image is already correct, so the work that remains
 * is making it usable as an overlay and making it react.
 *
 * Making it usable meant keying out the black. Dropped in as shot it would paint an opaque
 * rectangle over whatever app you were using, which is the one thing a heads-up display must
 * never do; `scripts/key-face.ts` turns brightness into opacity so only the light survives.
 *
 * Making it react is the glow. The photograph's mouth cannot open, so the lips are lit
 * rather than moved — brightening on the voice, which is what was asked for and which reads
 * better anyway than a photo warped into a gape.
 *
 * Everything here was tuned against `scripts/preview-hud.ts`, which composites the same
 * layers over mock light and dark app screens. That is how the scrim was found to be
 * necessary at all: over a white app the face had almost vanished.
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

    /** 1 is wide open, 0 is fully closed. Driven by the blink animation. */
    var eyelid: Float = 1f
        set(value) {
            field = value.coerceIn(0f, 1f)
            invalidate()
        }

    private val face: Bitmap? = runCatching {
        BitmapFactory.decodeResource(resources, R.drawable.face_hologram)
    }.getOrNull()

    private var fit = FaceGeometry.Fit(0f, 0f, 0f)
    private val source = Rect()
    private val destination = RectF()

    private val bitmapPaint = Paint(Paint.FILTER_BITMAP_FLAG or Paint.ANTI_ALIAS_FLAG)
    private val scrimPaint = Paint(Paint.ANTI_ALIAS_FLAG)
    private val glowPaint = Paint(Paint.ANTI_ALIAS_FLAG)

    /**
     * Shaders are built once per size rather than per frame. A RadialGradient allocates, and
     * allocating three of them sixty times a second while the model is streaming is exactly
     * the kind of thing that turns a smooth face into a stuttering one.
     */
    private var scrimShader: RadialGradient? = null
    private var leftEyeShader: RadialGradient? = null
    private var rightEyeShader: RadialGradient? = null
    private var mouthShader: RadialGradient? = null

    /** Slow scale, so the head is never perfectly still. Stillness reads as a screenshot. */
    private var breath = 1f

    private val breathing = ValueAnimator.ofFloat(0f, 1f).apply {
        setDuration(4200L)
        repeatCount = ValueAnimator.INFINITE
        repeatMode = ValueAnimator.REVERSE
        interpolator = LinearInterpolator()
        addUpdateListener {
            breath = 1f + (it.animatedValue as Float) * 0.018f
            invalidate()
        }
    }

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
        breathing.start()
    }

    override fun onDetachedFromWindow() {
        removeCallbacks(blink)
        breathing.cancel()
        super.onDetachedFromWindow()
    }

    private fun animateBlink() {
        val closing = ValueAnimator.ofFloat(1f, 0f).setDuration(70)
        val opening = ValueAnimator.ofFloat(0f, 1f).setDuration(110)
        closing.addUpdateListener { eyelid = it.animatedValue as Float }
        opening.addUpdateListener { eyelid = it.animatedValue as Float }
        closing.addListener(object : AnimatorListenerAdapter() {
            override fun onAnimationEnd(animation: Animator) {
                opening.start()
            }
        })
        closing.start()
    }

    override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
        super.onSizeChanged(w, h, oldw, oldh)
        fit = FaceGeometry.fit(w.toFloat(), h.toFloat())
        buildShaders()
    }

    private fun buildShaders() {
        if (fit.size <= 0f) return

        scrimShader = RadialGradient(
            fit.left + fit.size / 2f,
            FaceGeometry.y(fit, FaceGeometry.SCRIM_Y),
            FaceGeometry.scale(fit, FaceGeometry.SCRIM_RADIUS),
            intArrayOf(
                Color.argb(158, 4, 9, 16),
                Color.argb(117, 4, 9, 16),
                Color.argb(41, 4, 9, 16),
                Color.argb(0, 4, 9, 16),
            ),
            floatArrayOf(0f, 0.42f, 0.66f, 1f),
            Shader.TileMode.CLAMP,
        )

        leftEyeShader = eyeShader(FaceGeometry.LEFT_EYE_X, FaceGeometry.LEFT_EYE_Y)
        rightEyeShader = eyeShader(FaceGeometry.RIGHT_EYE_X, FaceGeometry.RIGHT_EYE_Y)

        // Built as a circle and squashed by the canvas at draw time, so the lip line can open
        // with the voice without a new gradient being allocated every frame.
        mouthShader = RadialGradient(
            FaceGeometry.x(fit, FaceGeometry.MOUTH_X),
            FaceGeometry.y(fit, FaceGeometry.MOUTH_Y),
            FaceGeometry.scale(fit, FaceGeometry.MOUTH_RADIUS),
            intArrayOf(
                Color.argb(242, 214, 250, 255),
                Color.argb(140, 38, 217, 255),
                Color.argb(0, 38, 217, 255),
            ),
            floatArrayOf(0f, 0.38f, 1f),
            Shader.TileMode.CLAMP,
        )
    }

    private fun eyeShader(fx: Float, fy: Float): RadialGradient = RadialGradient(
        FaceGeometry.x(fit, fx),
        FaceGeometry.y(fit, fy),
        FaceGeometry.scale(fit, FaceGeometry.EYE_RADIUS),
        intArrayOf(
            Color.argb(217, 190, 245, 255),
            Color.argb(115, 38, 217, 255),
            Color.argb(0, 38, 217, 255),
        ),
        floatArrayOf(0f, 0.35f, 1f),
        Shader.TileMode.CLAMP,
    )

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        val bitmap = face ?: return
        if (fit.size <= 0f) return

        val centreX = fit.left + fit.size / 2f
        val centreY = fit.top + fit.size / 2f

        canvas.save()
        canvas.scale(breath, breath, centreX, centreY)

        scrimShader?.let { shader ->
            scrimPaint.shader = shader
            canvas.drawCircle(
                centreX,
                FaceGeometry.y(fit, FaceGeometry.SCRIM_Y),
                FaceGeometry.scale(fit, FaceGeometry.SCRIM_RADIUS),
                scrimPaint,
            )
        }

        source.set(0, 0, bitmap.width, bitmap.height)
        destination.set(fit.left, fit.top, fit.left + fit.size, fit.top + fit.size)
        bitmapPaint.alpha = 240
        canvas.drawBitmap(bitmap, source, destination, bitmapPaint)

        drawEyes(canvas)
        drawMouth(canvas)

        canvas.restore()
    }

    private fun drawEyes(canvas: Canvas) {
        val brightness = FaceGeometry.eyeGlow(state == State.THINKING)
        // A blink squashes the bloom vertically rather than fading it, because a lid coming
        // down is a change in shape and a dimming bulb is not.
        val openness = eyelid.coerceAtLeast(0.02f)

        drawEye(canvas, leftEyeShader, FaceGeometry.LEFT_EYE_X, FaceGeometry.LEFT_EYE_Y, brightness, openness)
        drawEye(canvas, rightEyeShader, FaceGeometry.RIGHT_EYE_X, FaceGeometry.RIGHT_EYE_Y, brightness, openness)
    }

    private fun drawEye(
        canvas: Canvas,
        shader: RadialGradient?,
        fx: Float,
        fy: Float,
        brightness: Float,
        openness: Float,
    ) {
        val gradient = shader ?: return
        val cx = FaceGeometry.x(fit, fx)
        val cy = FaceGeometry.y(fit, fy)
        val radius = FaceGeometry.scale(fit, FaceGeometry.EYE_RADIUS)

        glowPaint.shader = gradient
        glowPaint.alpha = (brightness * 255).toInt().coerceIn(0, 255)

        canvas.save()
        canvas.scale(1f, openness, cx, cy)
        canvas.drawCircle(cx, cy, radius, glowPaint)
        canvas.restore()
    }

    private fun drawMouth(canvas: Canvas) {
        val gradient = mouthShader ?: return
        val intensity = FaceGeometry.mouthGlow(state == State.SPEAKING, mouthOpen)
        if (intensity <= 0f) return

        val cx = FaceGeometry.x(fit, FaceGeometry.MOUTH_X)
        val cy = FaceGeometry.y(fit, FaceGeometry.MOUTH_Y)
        val radius = FaceGeometry.scale(fit, FaceGeometry.MOUTH_RADIUS)

        glowPaint.shader = gradient
        glowPaint.alpha = (intensity * 255).toInt().coerceIn(0, 255)

        canvas.save()
        canvas.scale(1f, FaceGeometry.mouthSquash(mouthOpen), cx, cy)
        canvas.drawCircle(cx, cy, radius, glowPaint)
        canvas.restore()
    }
}
