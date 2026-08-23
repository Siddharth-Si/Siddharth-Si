package com.siddharth.vaelen.overlay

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
import android.provider.Settings
import android.view.Gravity
import android.view.WindowManager
import android.widget.FrameLayout
import com.siddharth.vaelen.MainActivity
import com.siddharth.vaelen.R
import com.siddharth.vaelen.core.Capabilities
import com.siddharth.vaelen.hud.FaceView

/**
 * Keeps the HUD alive on top of whatever app is in front.
 *
 * A foreground service rather than an Activity, because an Activity is destroyed the moment
 * another app comes forward — which is precisely when the overlay needs to still exist. The
 * notification is not optional decoration: Android requires a visible one for any foreground
 * service, and for something that can listen and draw over your screen, an always-visible
 * reminder that it is running is the right default anyway.
 *
 * Two states: a small dormant bubble, and the expanded face. Tapping the bubble summons it.
 */
class OverlayService : Service() {

    private lateinit var windowManager: WindowManager
    private lateinit var capabilities: Capabilities

    private var root: FrameLayout? = null
    private var faceView: FaceView? = null
    private var expanded = false

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        windowManager = getSystemService(Context.WINDOW_SERVICE) as WindowManager
        capabilities = Capabilities(this)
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
                faceView?.state = FaceView.State.LISTENING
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

    private fun showOverlay() {
        if (root != null) return

        val container = FrameLayout(this)
        // Transparency is baked into the face itself — the bitmap draws at alpha 240 over a
        // soft scrim, both tuned against a render composited over real app screens. Fading
        // the View as well would stack a second, unverified reduction on top of that.
        val face = FaceView(this)
        container.addView(
            face,
            FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT,
            ),
        )
        container.setOnClickListener { if (expanded) collapse() else expand() }

        windowManager.addView(container, collapsedParams())
        root = container
        faceView = face
    }

    private fun expand() {
        val container = root ?: return
        expanded = true
        windowManager.updateViewLayout(container, expandedParams())
    }

    private fun collapse() {
        val container = root ?: return
        expanded = false
        faceView?.state = FaceView.State.IDLE
        windowManager.updateViewLayout(container, collapsedParams())
    }

    /**
     * Dormant: a small bubble in the corner.
     *
     * NOT_FOCUSABLE keeps the keyboard and touch focus with the app underneath, so the
     * bubble never steals input from whatever you were doing.
     */
    private fun collapsedParams(): WindowManager.LayoutParams =
        WindowManager.LayoutParams(
            dp(74),
            dp(96),
            overlayType(),
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,
            PixelFormat.TRANSLUCENT,
        ).apply {
            gravity = Gravity.END or Gravity.CENTER_VERTICAL
            x = dp(8)
        }

    /**
     * Summoned: large, centred, and still not focusable — you should be able to keep
     * scrolling the app underneath while Vaelen is talking.
     */
    private fun expandedParams(): WindowManager.LayoutParams =
        WindowManager.LayoutParams(
            WindowManager.LayoutParams.MATCH_PARENT,
            WindowManager.LayoutParams.WRAP_CONTENT,
            overlayType(),
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,
            PixelFormat.TRANSLUCENT,
        ).apply {
            gravity = Gravity.CENTER
            height = dp(340)
        }

    private fun overlayType(): Int =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
        } else {
            @Suppress("DEPRECATION")
            WindowManager.LayoutParams.TYPE_PHONE
        }

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()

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
        root?.let { view ->
            // Guarded: removing a view that was never attached, or was already removed by
            // the system, throws and would crash the service on the way out.
            runCatching { windowManager.removeView(view) }
        }
        root = null
        faceView = null
        super.onDestroy()
    }

    companion object {
        private const val CHANNEL_ID = "vaelen.overlay"
        private const val NOTIFICATION_ID = 1

        const val ACTION_STOP = "com.siddharth.vaelen.STOP_OVERLAY"
        const val ACTION_SUMMON = "com.siddharth.vaelen.SUMMON"

        fun canDrawOverlays(context: Context): Boolean =
            Build.VERSION.SDK_INT < Build.VERSION_CODES.M || Settings.canDrawOverlays(context)

        fun start(context: Context) {
            val intent = Intent(context, OverlayService::class.java)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(intent)
            } else {
                context.startService(intent)
            }
        }

        fun stop(context: Context) {
            context.startService(
                Intent(context, OverlayService::class.java).setAction(ACTION_STOP),
            )
        }
    }
}
