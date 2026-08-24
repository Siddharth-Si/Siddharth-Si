package com.siddharth.vaelen.overlay

import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.graphics.PixelFormat
import android.graphics.drawable.Icon
import android.os.Build
import android.os.IBinder
import android.provider.Settings as AndroidSettings
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.ViewConfiguration
import android.view.WindowManager
import android.widget.FrameLayout
import android.widget.TextView
import com.siddharth.vaelen.MainActivity
import com.siddharth.vaelen.R
import com.siddharth.vaelen.assistant.Conversation
import com.siddharth.vaelen.core.Capabilities
import com.siddharth.vaelen.core.Settings
import com.siddharth.vaelen.hud.FaceView
import com.siddharth.vaelen.voice.Sentry
import com.siddharth.vaelen.voice.WakeWord

/**
 * Keeps the HUD alive on top of whatever app is in front.
 *
 * A foreground service rather than an Activity, because an Activity is destroyed the moment
 * another app comes forward — which is precisely when the overlay needs to still exist. The
 * notification is not decoration: Android requires one, and for something that can listen
 * and draw over your screen, an always-visible reminder that it is running is the right
 * default anyway.
 *
 * Two states: a small draggable bubble, and the expanded face. Tapping the bubble summons it.
 */
class OverlayService : Service() {

    private lateinit var windowManager: WindowManager
    private lateinit var capabilities: Capabilities
    private lateinit var settings: Settings

    private var root: FrameLayout? = null
    private var faceView: FaceView? = null
    private var caption: TextView? = null
    private var conversation: Conversation? = null
    private var sentry: Sentry? = null
    private var params: WindowManager.LayoutParams? = null
    private var expanded = false

    /** Where the bubble sits while collapsed. Kept across an expand so it returns home. */
    private var bubble = BubblePosition.Point(0, 0)
    private var touchSlop = BubblePosition.DEFAULT_SLOP

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        windowManager = getSystemService(Context.WINDOW_SERVICE) as WindowManager
        capabilities = Capabilities(this)
        settings = Settings(this)
        touchSlop = ViewConfiguration.get(this).scaledTouchSlop
        enterForeground()
    }

    /**
     * Android 14 requires a foreground service to declare what it is for, and rejects a
     * `microphone` service outright when RECORD_AUDIO has not been granted — which is the
     * normal case here, because listening is its own switch the user may never turn on.
     *
     * So the type is chosen at runtime from what is actually true right now. Declaring
     * `microphone` unconditionally would crash the service the first time the overlay was
     * switched on, which is the very first thing anyone would do.
     */
    private fun enterForeground() {
        val notification = buildNotification()
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
            startForeground(NOTIFICATION_ID, notification)
            return
        }

        val type = if (canUseMicrophone()) {
            ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
        } else {
            ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
        }
        startForeground(NOTIFICATION_ID, notification, type)
    }

    private fun canUseMicrophone(): Boolean =
        capabilities.micEnabled &&
            checkSelfPermission(android.Manifest.permission.RECORD_AUDIO) ==
            PackageManager.PERMISSION_GRANTED

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP -> {
                stopSelf()
                return START_NOT_STICKY
            }
            ACTION_SUMMON -> {
                showOverlay()
                expand()
                return START_STICKY
            }
            ACTION_REFRESH -> {
                showOverlay()
                enterForeground()
                startSentryIfWanted()
                return START_STICKY
            }
        }

        // Refuse to draw if either the user's own switch or the system permission is off.
        // Checking both matters: the OS permission can be revoked in Settings at any time,
        // and adding a view without it throws.
        if (!capabilities.masterEnabled || !capabilities.overlayEnabled || !canDrawOverlays(this)) {
            stopSelf()
            return START_NOT_STICKY
        }

        showOverlay()
        return START_STICKY
    }

    @SuppressLint("ClickableViewAccessibility")
    private fun showOverlay() {
        if (root != null) return

        val container = FrameLayout(this)
        // Transparency is baked into the face itself — the bitmap draws at alpha 240 over a
        // soft scrim, both tuned against a render composited over real app screens.
        val face = FaceView(this)
        container.addView(
            face,
            FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT,
            ),
        )

        // Speech was the only output this had, so anything that failed before speech worked
        // produced silence and no explanation — including the ordinary case of not having
        // pasted an API key yet. The caption is what makes it possible to tell "it is
        // thinking" from "it is broken", and it doubles as a way to read a reply with the
        // voice switched off.
        val text = TextView(this).apply {
            setTextColor(0xFFDCF6FF.toInt())
            setShadowLayer(6f, 0f, 0f, 0xCC000000.toInt())
            textSize = 14f
            maxLines = 5
            setPadding(dp(18), dp(6), dp(18), dp(14))
            gravity = Gravity.CENTER_HORIZONTAL
            visibility = View.GONE
        }
        container.addView(
            text,
            FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.WRAP_CONTENT,
                Gravity.BOTTOM,
            ),
        )

        bubble = startingPosition()
        val layout = collapsedParams(bubble)
        container.setOnTouchListener(DragHandler())

        windowManager.addView(container, layout)
        root = container
        faceView = face
        caption = text
        params = layout
        conversation = Conversation(
            context = this,
            face = face,
            capabilities = capabilities,
            settings = settings,
            onTranscript = { line -> showCaption(line) },
            onIdle = { if (expanded) collapse() },
        )
        startSentryIfWanted()
    }

    /**
     * Continuous listening for the name, when it is switched on.
     *
     * Only ever runs with the microphone switch on and the permission granted — an always-on
     * microphone is the most invasive thing this app does, so it needs every gate the
     * one-shot path needs, and its own switch on top.
     */
    private fun startSentryIfWanted() {
        val wanted = capabilities.masterEnabled &&
            settings.wakeWordEnabled &&
            canUseMicrophone()

        if (!wanted) {
            sentry?.stop()
            return
        }

        val existing = sentry
        if (existing != null) {
            existing.start()
            return
        }

        sentry = Sentry(
            context = this,
            language = { settings.recognitionLanguage },
            onWake = { remainder -> wake(remainder) },
        ).also { it.start() }
    }

    /** Woken by name rather than by a tap. */
    private fun wake(remainder: String) {
        val layout = params ?: return
        val container = root ?: return

        if (!expanded) {
            expanded = true
            applyExpanded(layout)
            runCatching { windowManager.updateViewLayout(container, layout) }
            caption?.visibility = View.VISIBLE
        }
        enterForeground()

        // "Vaelen, open WhatsApp" arrives whole. Making someone repeat the request because
        // the assistant only registered its own name is precisely the friction worth removing.
        if (WakeWord.isCommand(remainder)) {
            conversation?.beginWith(remainder)
        } else {
            conversation?.begin()
        }
    }

    private fun showCaption(line: String) {
        val view = caption ?: return
        view.text = line
        view.visibility = if (expanded && line.isNotBlank()) View.VISIBLE else View.GONE
    }

    /**
     * Drag to move, tap to summon.
     *
     * Telling the two apart is the whole job: a bubble that opens whenever you try to move
     * it is worse than one that cannot move at all. A press only becomes a drag once the
     * finger passes the system's own touch slop, so a tap with a slightly shaky thumb still
     * counts as a tap.
     */
    private inner class DragHandler : View.OnTouchListener {
        private var startX = 0
        private var startY = 0
        private var touchX = 0f
        private var touchY = 0f
        private var dragging = false

        override fun onTouch(view: View, event: MotionEvent): Boolean {
            val layout = params ?: return false

            return when (event.action) {
                MotionEvent.ACTION_DOWN -> {
                    startX = layout.x
                    startY = layout.y
                    touchX = event.rawX
                    touchY = event.rawY
                    dragging = false
                    true
                }

                MotionEvent.ACTION_MOVE -> {
                    // While expanded the window fills the width; dragging it is meaningless.
                    if (expanded) return true

                    val dx = (event.rawX - touchX).toInt()
                    val dy = (event.rawY - touchY).toInt()
                    if (!dragging && !BubblePosition.isTap(dx, dy, touchSlop)) dragging = true

                    if (dragging) {
                        val next = BubblePosition.clamp(
                            BubblePosition.Point(startX + dx, startY + dy),
                            layout.width,
                            layout.height,
                            screenWidth(),
                            screenHeight(),
                        )
                        if (BubblePosition.moved(BubblePosition.Point(layout.x, layout.y), next)) {
                            layout.x = next.x
                            layout.y = next.y
                            runCatching { windowManager.updateViewLayout(view, layout) }
                        }
                    }
                    true
                }

                MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                    val dx = (event.rawX - touchX).toInt()
                    val dy = (event.rawY - touchY).toInt()
                    val tapped = !dragging && BubblePosition.isTap(dx, dy, touchSlop)

                    if (expanded) {
                        if (tapped) collapse()
                    } else if (tapped) {
                        view.performClick()
                        expand()
                    } else {
                        settleBubble(view, layout)
                    }
                    true
                }

                else -> false
            }
        }
    }

    /** Slides to the nearer edge and remembers where it was left. */
    private fun settleBubble(view: View, layout: WindowManager.LayoutParams) {
        val snapped = BubblePosition.snapToEdge(
            BubblePosition.Point(layout.x, layout.y),
            layout.width,
            layout.height,
            screenWidth(),
            screenHeight(),
        )
        layout.x = snapped.x
        layout.y = snapped.y
        bubble = snapped
        runCatching { windowManager.updateViewLayout(view, layout) }
        settings.saveBubble(snapped.x, snapped.y, screenWidth(), screenHeight())
    }

    private fun startingPosition(): BubblePosition.Point {
        val width = dp(BUBBLE_DP_WIDTH)
        val height = dp(BUBBLE_DP_HEIGHT)
        if (!settings.hasSavedBubble) {
            return BubblePosition.default(width, height, screenWidth(), screenHeight())
        }
        return BubblePosition.rescale(
            BubblePosition.Point(settings.bubbleX, settings.bubbleY),
            settings.bubbleScreenWidth,
            settings.bubbleScreenHeight,
            width,
            height,
            screenWidth(),
            screenHeight(),
        )
    }

    private fun expand() {
        val container = root ?: return
        val layout = params ?: return
        if (expanded) return
        expanded = true

        applyExpanded(layout)
        runCatching { windowManager.updateViewLayout(container, layout) }
        caption?.visibility = View.VISIBLE
        // Two recognisers competing for one microphone is a reliable way to get nothing from
        // either, so the sentry stands down for the duration of the exchange.
        sentry?.stop()

        // Re-enter the foreground with the type that is true *now*. The service usually
        // starts before Listen has ever been switched on, so it entered as specialUse — and
        // on Android 14+ a service of that type is refused the microphone outright. Without
        // this, granting the permission later never took effect and the recogniser simply
        // never heard anything.
        enterForeground()
        conversation?.begin()
    }

    private fun collapse() {
        val container = root ?: return
        val layout = params ?: return
        if (!expanded) return
        expanded = false

        conversation?.stop()
        faceView?.state = FaceView.State.IDLE
        caption?.visibility = View.GONE
        startSentryIfWanted()
        applyCollapsed(layout, bubble)
        runCatching { windowManager.updateViewLayout(container, layout) }
    }

    /**
     * Dormant: a small bubble wherever it was left.
     *
     * NOT_FOCUSABLE keeps the keyboard and touch focus with the app underneath, so the
     * bubble never steals input from whatever you were doing. Gravity is TOP|START because
     * dragging needs x and y to mean the same thing at both ends of the screen.
     */
    private fun collapsedParams(at: BubblePosition.Point): WindowManager.LayoutParams =
        WindowManager.LayoutParams(
            dp(BUBBLE_DP_WIDTH),
            dp(BUBBLE_DP_HEIGHT),
            overlayType(),
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,
            PixelFormat.TRANSLUCENT,
        ).apply {
            gravity = Gravity.TOP or Gravity.START
            x = at.x
            y = at.y
        }

    private fun applyCollapsed(layout: WindowManager.LayoutParams, at: BubblePosition.Point) {
        layout.width = dp(BUBBLE_DP_WIDTH)
        layout.height = dp(BUBBLE_DP_HEIGHT)
        layout.gravity = Gravity.TOP or Gravity.START
        layout.x = at.x
        layout.y = at.y
    }

    /**
     * Summoned: large, centred, and still not focusable — you should be able to keep
     * scrolling the app underneath while Vaelen is talking.
     */
    private fun applyExpanded(layout: WindowManager.LayoutParams) {
        layout.width = WindowManager.LayoutParams.MATCH_PARENT
        layout.height = dp(FACE_DP)
        layout.gravity = Gravity.CENTER
        layout.x = 0
        layout.y = 0
    }

    private fun overlayType(): Int =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
        } else {
            @Suppress("DEPRECATION")
            WindowManager.LayoutParams.TYPE_PHONE
        }

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()

    private fun screenWidth(): Int = resources.displayMetrics.widthPixels

    private fun screenHeight(): Int = resources.displayMetrics.heightPixels

    private fun buildNotification(): Notification {
        val manager = getSystemService(NotificationManager::class.java)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            manager.createNotificationChannel(
                NotificationChannel(
                    CHANNEL_ID,
                    "Vaelen",
                    NotificationManager.IMPORTANCE_LOW,
                ).apply { description = "Keeps the assistant available over other apps." },
            )
        }

        val open = PendingIntent.getActivity(
            this,
            0,
            Intent(this, MainActivity::class.java),
            PendingIntent.FLAG_IMMUTABLE,
        )

        val stop = PendingIntent.getService(
            this,
            1,
            Intent(this, OverlayService::class.java).setAction(ACTION_STOP),
            PendingIntent.FLAG_IMMUTABLE,
        )

        val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Notification.Builder(this, CHANNEL_ID)
        } else {
            @Suppress("DEPRECATION")
            Notification.Builder(this)
        }

        return builder
            .setContentTitle("Vaelen is available")
            .setContentText("Tap the bubble to summon it.")
            .setSmallIcon(R.drawable.ic_launcher)
            .setContentIntent(open)
            .addAction(
                Notification.Action.Builder(
                    Icon.createWithResource(this, R.drawable.ic_launcher),
                    "Stop",
                    stop,
                ).build(),
            )
            .setOngoing(true)
            .build()
    }

    override fun onDestroy() {
        sentry?.destroy()
        sentry = null
        conversation?.destroy()
        conversation = null
        root?.let { view ->
            // Guarded: removing a view that was never attached, or was already removed by
            // the system, throws and would crash the service on the way out.
            runCatching { windowManager.removeView(view) }
        }
        root = null
        faceView = null
        caption = null
        params = null
        super.onDestroy()
    }

    companion object {
        private const val CHANNEL_ID = "vaelen.overlay"
        private const val NOTIFICATION_ID = 1
        private const val BUBBLE_DP_WIDTH = 74
        private const val BUBBLE_DP_HEIGHT = 88
        private const val FACE_DP = 340

        const val ACTION_STOP = "com.siddharth.vaelen.STOP_OVERLAY"
        const val ACTION_SUMMON = "com.siddharth.vaelen.SUMMON"

        /** Re-read the switches. Toggling wake-word must not need a reinstall. */
        const val ACTION_REFRESH = "com.siddharth.vaelen.REFRESH"

        fun canDrawOverlays(context: Context): Boolean =
            Build.VERSION.SDK_INT < Build.VERSION_CODES.M || AndroidSettings.canDrawOverlays(context)

        fun start(context: Context) {
            val intent = Intent(context, OverlayService::class.java)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(intent)
            } else {
                context.startService(intent)
            }
        }

        fun refresh(context: Context) {
            runCatching {
                context.startService(
                    Intent(context, OverlayService::class.java).setAction(ACTION_REFRESH),
                )
            }
        }

        fun stop(context: Context) {
            context.startService(
                Intent(context, OverlayService::class.java).setAction(ACTION_STOP),
            )
        }
    }
}
