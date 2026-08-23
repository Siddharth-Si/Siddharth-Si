package com.siddharth.vaelen.core

import android.content.Context
import android.content.SharedPreferences

/**
 * Everything Vaelen is allowed to do, and nothing it is allowed to do without being asked.
 *
 * This is the control surface. An assistant that can see your screen, hear your room and
 * act on your phone is only acceptable if you can see exactly what it may touch and switch
 * any of it off in one tap. So every capability is a separate flag, every flag defaults to
 * the cautious answer, and no code anywhere may act without checking the relevant one first.
 *
 * Defaults are deliberately timid. A capability you never noticed granting is a capability
 * you never agreed to.
 */
class Capabilities(context: Context) {

    private val prefs: SharedPreferences =
        context.applicationContext.getSharedPreferences("vaelen.capabilities", Context.MODE_PRIVATE)

    /** Draw the HUD on top of other apps. Off until you turn it on. */
    var overlayEnabled: Boolean
        get() = prefs.getBoolean(KEY_OVERLAY, false)
        set(value) = prefs.edit().putBoolean(KEY_OVERLAY, value).apply()

    /** Use the microphone at all. */
    var micEnabled: Boolean
        get() = prefs.getBoolean(KEY_MIC, false)
        set(value) = prefs.edit().putBoolean(KEY_MIC, value).apply()

    /** Speak replies aloud. */
    var speechEnabled: Boolean
        get() = prefs.getBoolean(KEY_SPEECH, true)
        set(value) = prefs.edit().putBoolean(KEY_SPEECH, value).apply()

    /**
     * Know *which* app is in front — the package name and label, nothing more.
     *
     * Cheap and low-risk on its own: "you're in WhatsApp" is a world away from "here is
     * what your WhatsApp says".
     */
    var appAwareness: Boolean
        get() = prefs.getBoolean(KEY_APP_AWARENESS, false)
        set(value) = prefs.edit().putBoolean(KEY_APP_AWARENESS, value).apply()

    /**
     * Read the *text* on screen.
     *
     * Separate from `appAwareness` on purpose, and off by default, because this is the one
     * that can capture a message, a balance or a one-time code.
     */
    var screenReading: Boolean
        get() = prefs.getBoolean(KEY_SCREEN_READING, false)
        set(value) = prefs.edit().putBoolean(KEY_SCREEN_READING, value).apply()

    /**
     * Send screen text to the model.
     *
     * Gated *separately again* from reading it. Vaelen may be allowed to read your screen
     * to act on it locally without that text ever leaving the phone — which matters on a
     * free tier whose terms permit training on what it receives. Turning this on is the
     * moment your screen contents become someone else's training data.
     */
    var sendScreenToModel: Boolean
        get() = prefs.getBoolean(KEY_SEND_SCREEN, false)
        set(value) = prefs.edit().putBoolean(KEY_SEND_SCREEN, value).apply()

    /** Tap, scroll and type inside other apps. */
    var deviceActions: Boolean
        get() = prefs.getBoolean(KEY_DEVICE_ACTIONS, false)
        set(value) = prefs.edit().putBoolean(KEY_DEVICE_ACTIONS, value).apply()

    /** Ask before anything that sends, spends, deletes or changes a setting. */
    var confirmBeforeActing: Boolean
        get() = prefs.getBoolean(KEY_CONFIRM, true)
        set(value) = prefs.edit().putBoolean(KEY_CONFIRM, value).apply()

    /**
     * Apps Vaelen is blind to entirely — it will not read them, and will not report being
     * in them, regardless of every switch above.
     *
     * Seeded with the categories most people would regret leaking. It is a starting point,
     * not a guarantee: the list is editable and only covers what is actually on it.
     */
    var blockedApps: Set<String>
        get() = prefs.getStringSet(KEY_BLOCKED, DEFAULT_BLOCKED) ?: DEFAULT_BLOCKED
        set(value) = prefs.edit().putStringSet(KEY_BLOCKED, value).apply()

    fun isBlocked(packageName: String): Boolean =
        blockedApps.any { packageName.contains(it, ignoreCase = true) }

    /** The single switch that stops everything, without uninstalling or reconfiguring. */
    var masterEnabled: Boolean
        get() = prefs.getBoolean(KEY_MASTER, true)
        set(value) = prefs.edit().putBoolean(KEY_MASTER, value).apply()

    fun registerListener(listener: SharedPreferences.OnSharedPreferenceChangeListener) {
        prefs.registerOnSharedPreferenceChangeListener(listener)
    }

    fun unregisterListener(listener: SharedPreferences.OnSharedPreferenceChangeListener) {
        prefs.unregisterOnSharedPreferenceChangeListener(listener)
    }

    companion object {
        private const val KEY_OVERLAY = "overlay"
        private const val KEY_MIC = "mic"
        private const val KEY_SPEECH = "speech"
        private const val KEY_APP_AWARENESS = "appAwareness"
        private const val KEY_SCREEN_READING = "screenReading"
        private const val KEY_SEND_SCREEN = "sendScreenToModel"
        private const val KEY_DEVICE_ACTIONS = "deviceActions"
        private const val KEY_CONFIRM = "confirmBeforeActing"
        private const val KEY_BLOCKED = "blockedApps"
        private const val KEY_MASTER = "master"

        val DEFAULT_BLOCKED: Set<String> = setOf(
            "bank",
            "upi",
            "wallet",
            "paytm",
            "phonepe",
            "gpay",
            "password",
            "authenticator",
            "keepass",
            "bitwarden",
        )
    }
}
