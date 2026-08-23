package com.siddharth.vaelen.assistant

import android.content.Context
import android.os.Handler
import android.os.Looper
import com.siddharth.vaelen.brain.Brain
import com.siddharth.vaelen.brain.GeminiWire
import com.siddharth.vaelen.brain.SentenceSplitter
import com.siddharth.vaelen.core.Capabilities
import com.siddharth.vaelen.core.Settings
import com.siddharth.vaelen.hud.FaceView
import com.siddharth.vaelen.voice.Ears
import com.siddharth.vaelen.voice.Mouth
import com.siddharth.vaelen.voice.VoiceLevel

/**
 * The loop: listen, think, speak.
 *
 * Everything it touches is somebody else's job — the recogniser, the model, the speech
 * engine, the face — and this is the only place that knows the order they go in. Keeping it
 * out of `OverlayService` leaves that file about windows, which is quite enough for one
 * class.
 *
 * Every callback lands back on the main thread before it reaches the face. `Brain` answers
 * on a worker thread, and touching a View from there is the kind of bug that works fine
 * until the one time it doesn't.
 */
class Conversation(
    context: Context,
    private val face: FaceView,
    private val capabilities: Capabilities,
    private val settings: Settings,
    private val onTranscript: (String) -> Unit = {},
    private val onIdle: () -> Unit = {},
) {

    private val main = Handler(Looper.getMainLooper())
    private val splitter = SentenceSplitter()

    /** The reply as it arrives, so the caption can show it building rather than appearing. */
    private val reply = StringBuilder()

    private val brain = Brain(apiKeyProvider = { settings.apiKey })

    private val mouth = Mouth(
        context = context,
        onSpeakingChanged = { speaking -> main.post { speakingChanged(speaking) } },
        onWord = { main.post { pulse() } },
    )

    private val ears = Ears(
        context = context,
        onLevel = { level -> main.post { heardLevel(level) } },
        onHeard = { text -> main.post { heard(text) } },
        onPartial = { text -> main.post { onTranscript(text) } },
        onTrouble = { message -> main.post { trouble(message) } },
        onFinished = { main.post { settle() } },
    )

    /** What the mouth is aiming at, before smoothing. */
    private var targetMouth = 0f
    private var lastTick = 0L
    private var animating = false

    /**
     * One repeating tick drives the mouth rather than an animator per word. Words arrive
     * around three times a second while speaking, and allocating an animator for each of
     * them is churn in exactly the window where the phone is busiest.
     */
    private val tick = object : Runnable {
        override fun run() {
            val now = System.currentTimeMillis()
            val delta = if (lastTick == 0L) 16L else (now - lastTick).coerceIn(1L, 100L)
            lastTick = now

            val current = VoiceLevel.smooth(face.mouthOpen, targetMouth, delta)
            face.mouthOpen = current

            // Speaking decays towards silence between words; listening holds whatever the
            // microphone last reported, because that is already a live signal.
            if (face.state == FaceView.State.SPEAKING) targetMouth *= 0.82f

            if (animating) main.postDelayed(this, 16)
        }
    }

    fun begin() {
        if (!capabilities.masterEnabled) {
            trouble("Vaelen is switched off in settings.")
            return
        }

        if (!settings.hasApiKey) {
            trouble("No API key yet. Add one in settings — the Brain section.")
            return
        }

        if (!capabilities.micEnabled) {
            trouble("My microphone is switched off. Turn on Listen in settings.")
            return
        }

        if (!ears.available()) {
            trouble("This phone has no speech recogniser available.")
            return
        }

        onTranscript("Listening…")
        face.state = FaceView.State.LISTENING
        startTicking()
        ears.start()
    }

    fun stop() {
        ears.stop()
        mouth.stop()
        brain.cancel()
        splitter.reset()
        settle()
    }

    fun destroy() {
        stopTicking()
        ears.destroy()
        mouth.shutdown()
        brain.shutdown()
    }

    private fun heardLevel(level: Float) {
        if (face.state == FaceView.State.LISTENING) targetMouth = level
    }

    private fun heard(text: String) {
        onTranscript("\u201c$text\u201d\n\nThinking…")
        face.state = FaceView.State.THINKING
        targetMouth = 0f
        splitter.reset()
        synchronized(reply) { reply.setLength(0) }

        brain.ask(
            text,
            object : Brain.Listener {
                override fun onDelta(delta: String) {
                    // Split on the worker thread — it is pure string work, and doing it here
                    // keeps the main thread free while tokens are pouring in.
                    val sentences = splitter.push(delta)
                    val soFar = synchronized(reply) { reply.append(delta).toString() }
                    main.post {
                        onTranscript(soFar)
                        sentences.forEach { line -> speak(line) }
                    }
                }

                override fun onDone(full: String) {
                    val tail = splitter.flush()
                    main.post {
                        onTranscript(full)
                        tail?.let { line -> speak(line) }
                        // Nothing spoken at all means TTS will never report finishing, and
                        // the face would sit in THINKING forever.
                        if (face.state == FaceView.State.THINKING) settle()
                    }
                }

                override fun onFailure(failure: GeminiWire.Failure, spoken: String) {
                    main.post { trouble(spoken) }
                }
            },
        )
    }

    private fun speak(sentence: String) {
        if (capabilities.speechEnabled) {
            mouth.say(sentence)
        } else if (face.state == FaceView.State.THINKING) {
            // Speech is switched off, so there is nothing to wait for.
            settle()
        }
    }

    private fun trouble(message: String) {
        onTranscript(message)
        if (capabilities.speechEnabled) mouth.say(message) else settle()
    }

    private fun speakingChanged(speaking: Boolean) {
        if (speaking) {
            face.state = FaceView.State.SPEAKING
            startTicking()
        } else {
            settle()
        }
    }

    private fun pulse() {
        targetMouth = 1f
    }

    private fun settle() {
        targetMouth = 0f
        face.mouthOpen = 0f
        face.state = FaceView.State.IDLE
        stopTicking()
        onIdle()
    }

    private fun startTicking() {
        if (animating) return
        animating = true
        lastTick = 0L
        main.post(tick)
    }

    private fun stopTicking() {
        animating = false
        main.removeCallbacks(tick)
    }
}
