package com.siddharth.vaelen.assistant

import android.content.Context
import android.os.Handler
import android.os.Looper
import com.siddharth.vaelen.brain.Brain
import com.siddharth.vaelen.brain.GeminiWire
import com.siddharth.vaelen.brain.SentenceSplitter
import com.siddharth.vaelen.core.Capabilities
import com.siddharth.vaelen.core.Journal
import com.siddharth.vaelen.core.Settings
import com.siddharth.vaelen.hud.FaceView
import com.siddharth.vaelen.tools.AppIndex
import com.siddharth.vaelen.voice.Ears
import com.siddharth.vaelen.voice.Mouth
import com.siddharth.vaelen.voice.VoiceLevel

/**
 * The loop: listen, think, speak.
 *
 * Everything it touches is somebody else's job — the recogniser, the model, the speech
 * engine, the face — and this is the only place that knows the order they go in.
 *
 * Every callback lands back on the main thread before it reaches the face. `Brain` answers on
 * a worker thread, and touching a View from there is the kind of bug that works fine until
 * the one time it doesn't.
 *
 * **The thing this gets wrong most easily is deciding when the exchange is over.** An earlier
 * version settled as soon as the model stopped writing while the face was still THINKING —
 * which is exactly the state it is in when text-to-speech has been handed sentences but has
 * not started reading them yet. Settling collapsed the window, which stopped the
 * conversation, which cleared the speech queue: the reply arrived in full and was thrown away
 * a moment before it could be spoken. It listened, and then said nothing. Now the reply is
 * over only when the model has finished *and* the mouth has nothing left to say.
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

    /** The reply as it arrives, so the caption shows it building rather than appearing. */
    private val reply = StringBuilder()

    /** The model has stopped writing. Not the same as the reply being finished. */
    private var replyComplete = false

    /** Anything at all was handed to the speech engine this turn. */
    private var handedToMouth = false

    private val brain = Brain(apiKeyProvider = { settings.apiKey })

    private val apps = AppIndex(context.applicationContext, capabilities)

    private val mouth = Mouth(
        context = context,
        onSpeakingChanged = { speaking -> main.post { speakingChanged(speaking) } },
        onWord = { main.post { pulse() } },
    )

    private val ears = Ears(
        context = context,
        language = { settings.recognitionLanguage },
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
     * around three times a second while speaking, and allocating an animator for each of them
     * is churn in exactly the window where the phone is busiest.
     */
    private val tick = object : Runnable {
        override fun run() {
            val now = System.currentTimeMillis()
            val delta = if (lastTick == 0L) 16L else (now - lastTick).coerceIn(1L, 100L)
            lastTick = now

            face.mouthOpen = VoiceLevel.smooth(face.mouthOpen, targetMouth, delta)

            // Speaking decays towards silence between words; listening holds whatever the
            // microphone last reported, because that is already a live signal.
            if (face.state == FaceView.State.SPEAKING) targetMouth *= 0.82f

            if (animating) main.postDelayed(this, 16)
        }
    }

    fun begin() {
        replyComplete = false
        handedToMouth = false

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

        Journal.record("turn", "listening")
        onTranscript("Listening…")
        face.state = FaceView.State.LISTENING
        startTicking()
        ears.start()
    }

    /**
     * Start with something already said.
     *
     * "Vaelen, open WhatsApp" arrives as one sentence, and the words after the name are the
     * whole request. Listening again from scratch would make you say it twice, which is
     * exactly the friction that stops people using an assistant at all.
     */
    fun beginWith(spoken: String) {
        replyComplete = false
        handedToMouth = false

        if (!ready()) return

        startTicking()
        heard(spoken)
    }

    /** The checks begin() runs, so both entry points refuse for the same reasons. */
    private fun ready(): Boolean {
        if (!capabilities.masterEnabled) {
            trouble("Vaelen is switched off in settings.")
            return false
        }
        if (!settings.hasApiKey) {
            trouble("No API key yet. Add one in settings — the Brain section.")
            return false
        }
        return true
    }

    fun stop() {
        Journal.record("turn", "stopped")
        ears.stop()
        mouth.stop()
        brain.cancel()
        splitter.reset()
        replyComplete = false
        handedToMouth = false
        quiet()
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
        Journal.record("heard", Journal.brief(text))
        onTranscript("“$text”\n\nThinking…")
        face.state = FaceView.State.THINKING
        targetMouth = 0f
        splitter.reset()
        replyComplete = false
        handedToMouth = false
        synchronized(reply) { reply.setLength(0) }

        brain.ask(
            text,
            object : Brain.Listener {
                override fun onDelta(delta: String) {
                    // Split on the worker thread — pure string work, and doing it here keeps
                    // the main thread free while tokens are pouring in.
                    val sentences = splitter.push(delta)
                    val soFar = synchronized(reply) { reply.append(delta).toString() }
                    main.post {
                        onTranscript(soFar)
                        sentences.forEach { line -> speak(line) }
                    }
                }

                override fun onDone(full: String) {
                    val tail = splitter.flush()
                    Journal.record("reply", "complete, ${full.length} chars")
                    main.post {
                        onTranscript(full)
                        tail?.let { line -> speak(line) }
                        replyComplete = true
                        // Only finish now if there is nothing left to say. If the mouth has
                        // work queued, its own completion ends the turn — settling here is
                        // what used to throw the whole reply away.
                        if (!handedToMouth || !mouth.busy) settle()
                    }
                }

                override fun onFailure(failure: GeminiWire.Failure, spoken: String) {
                    Journal.record("reply", "failed: $failure")
                    main.post { trouble(spoken) }
                }

                override fun onCall(call: GeminiWire.Call) {
                    main.post { run(call) }
                }
            },
        )
    }

    /**
     * Runs a tool the model asked for.
     *
     * Opening an app is not gated behind "ask before acting". That switch is for things that
     * send, spend, delete or change a setting; launching an app you just asked for out loud
     * by name has already been confirmed — by you saying it. Asking again would make the
     * assistant slower than doing it yourself, which defeats the point.
     *
     * Whether it may open apps *at all* is a different question, and that is still the
     * capability switch's call, checked inside AppIndex.
     */
    private fun run(call: GeminiWire.Call) {
        when (call.name) {
            GeminiWire.OPEN_APP -> {
                val name = call.arguments["app"].orEmpty()
                if (name.isBlank()) {
                    trouble("I didn't catch which app you meant.")
                    return
                }
                val outcome = apps.open(name)
                val message = apps.spokenResult(outcome)
                onTranscript(message)
                speak(message)
            }

            else -> {
                Journal.record("tool", "unknown tool ${call.name}")
                trouble("I don't know how to do that yet.")
            }
        }
    }

    private fun speak(sentence: String) {
        if (!capabilities.speechEnabled) return
        handedToMouth = true
        mouth.say(sentence)
    }

    private fun trouble(message: String) {
        Journal.record("trouble", Journal.brief(message))
        onTranscript(message)
        replyComplete = true
        if (capabilities.speechEnabled) {
            handedToMouth = true
            mouth.say(message)
        } else {
            settle()
        }
    }

    private fun speakingChanged(speaking: Boolean) {
        if (speaking) {
            face.state = FaceView.State.SPEAKING
            startTicking()
            return
        }
        // The mouth has run dry. That only ends the turn if the model has also finished —
        // otherwise it is just the gap before the next sentence arrives.
        if (replyComplete) settle()
    }

    private fun pulse() {
        targetMouth = 1f
    }

    /** Ends the turn and tells whoever owns the window. */
    private fun settle() {
        quiet()
        onIdle()
    }

    /** Puts the face back to rest without reporting it, so stop() cannot loop. */
    private fun quiet() {
        targetMouth = 0f
        face.mouthOpen = 0f
        face.state = FaceView.State.IDLE
        stopTicking()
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
