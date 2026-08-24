package com.siddharth.vaelen.core

import android.content.Context

/**
 * Configuration, as opposed to permission.
 *
 * Separate from `Capabilities` on purpose: that file answers "what is Vaelen allowed to
 * touch", and mixing an API key into it would blur a class whose whole value is being a
 * clear, auditable list of powers.
 *
 * The key lives in the app's private preferences and is never committed, logged or sent
 * anywhere but Google's own endpoint.
 */
class Settings(context: Context) {

    private val prefs =
        context.applicationContext.getSharedPreferences("vaelen.settings", Context.MODE_PRIVATE)

    /** Gemini API key, pasted in by hand. Empty until then, and nothing works without it. */
    var apiKey: String
        get() = prefs.getString(KEY_API, "").orEmpty()
        set(value) = prefs.edit().putString(KEY_API, value.trim()).apply()

    val hasApiKey: Boolean
        get() = apiKey.isNotEmpty()

    /**
     * Which language the recogniser should expect, as a BCP-47 tag.
     *
     * Empty means "use the phone's own locale". This was the accuracy bug: no language was
     * ever set, so the recogniser fell back to its default — usually US English — and Indian
     * English against a US model mishears constantly. It is a setting rather than a constant
     * because the right answer is personal and the wrong one is very noticeable.
     */
    var recognitionLanguage: String
        get() = prefs.getString(KEY_LANGUAGE, "").orEmpty()
        set(value) = prefs.edit().putString(KEY_LANGUAGE, value.trim()).apply()

    /** Listen continuously for the wake word instead of waiting for a tap. */
    var wakeWordEnabled: Boolean
        get() = prefs.getBoolean(KEY_WAKE, false)
        set(value) = prefs.edit().putBoolean(KEY_WAKE, value).apply()

    /** Where the bubble was last left, so it stays put between sessions. */
    var bubbleX: Int
        get() = prefs.getInt(KEY_BUBBLE_X, -1)
        set(value) = prefs.edit().putInt(KEY_BUBBLE_X, value).apply()

    var bubbleY: Int
        get() = prefs.getInt(KEY_BUBBLE_Y, -1)
        set(value) = prefs.edit().putInt(KEY_BUBBLE_Y, value).apply()

    /**
     * The screen the position was saved against.
     *
     * Without this, a position saved in landscape strands the bubble off the edge of a
     * portrait screen, where it cannot be tapped or dragged back.
     */
    var bubbleScreenWidth: Int
        get() = prefs.getInt(KEY_BUBBLE_W, 0)
        set(value) = prefs.edit().putInt(KEY_BUBBLE_W, value).apply()

    var bubbleScreenHeight: Int
        get() = prefs.getInt(KEY_BUBBLE_H, 0)
        set(value) = prefs.edit().putInt(KEY_BUBBLE_H, value).apply()

    fun saveBubble(x: Int, y: Int, screenWidth: Int, screenHeight: Int) {
        prefs.edit()
            .putInt(KEY_BUBBLE_X, x)
            .putInt(KEY_BUBBLE_Y, y)
            .putInt(KEY_BUBBLE_W, screenWidth)
            .putInt(KEY_BUBBLE_H, screenHeight)
            .apply()
    }

    val hasSavedBubble: Boolean
        get() = bubbleX >= 0 && bubbleY >= 0

    private companion object {
        const val KEY_API = "apiKey"
        const val KEY_LANGUAGE = "recognitionLanguage"
        const val KEY_WAKE = "wakeWord"
        const val KEY_BUBBLE_X = "bubbleX"
        const val KEY_BUBBLE_Y = "bubbleY"
        const val KEY_BUBBLE_W = "bubbleScreenWidth"
        const val KEY_BUBBLE_H = "bubbleScreenHeight"
    }
}
