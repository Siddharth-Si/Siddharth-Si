package com.siddharth.vaelen.voice

import android.content.Context
import android.os.Handler
import android.os.Looper
import com.siddharth.vaelen.core.Journal

/**
 * Listening all the time, for one word.
 *
 * There is no free wake-word engine that runs on an Android phone — Porcupine's free licence
 * is x86 only, and the ONNX alternatives need model files and native work that cannot be
 * verified from here. So this uses the recogniser that is already on the phone: it listens,
 * reads the partial results, and when it sees the name it hands over.
 *
 * That is a real trade and worth being plain about. It keeps the microphone open, which costs
 * battery and shows the system's microphone indicator continuously. It is off by default and
 * says so where you turn it on.
 *
 * **Restarting is the whole difficulty.** Android's recogniser is built for one utterance at
 * a time: it stops on silence, on error, and on its own timeout. Left alone it dies within a
 * minute and never listens again. So every ending restarts it, with a backoff — restarting
 * instantly after ERROR_RECOGNIZER_BUSY produces a tight loop that burns the battery flat
 * without ever hearing anything.
 */
class Sentry(
    context: Context,
    private val language: () -> String,
    private val onWake: (String) -> Unit,
) {

    private val main = Handler(Looper.getMainLooper())
    private var running = false
    private var consecutiveFailures = 0

    private val ears = Ears(
        context = context,
        language = language,
        onLevel = { },
        onHeard = { text -> consider(text, final = true) },
        onPartial = { text -> consider(text, final = false) },
        onTrouble = { restartLater() },
        onFinished = { restartLater() },
    )

    val listening: Boolean
        get() = running

    fun start() {
        if (running) return
        if (!ears.available()) {
            Journal.record("wake", "no recogniser available")
            return
        }
        running = true
        consecutiveFailures = 0
        Journal.record("wake", "listening for the name")
        listen()
    }

    fun stop() {
        if (!running) return
        running = false
        main.removeCallbacksAndMessages(null)
        ears.stop()
        Journal.record("wake", "stopped")
    }

    fun destroy() {
        stop()
        ears.destroy()
    }

    private fun listen() {
        if (!running) return
        ears.start()
    }

    /**
     * Partial results matter more than final ones here. Waiting for the recogniser to decide
     * a sentence is over adds a second or more before the face appears, and the name is
     * usually the first word — it is known long before the sentence ends.
     */
    private fun consider(text: String, final: Boolean) {
        if (!running) return

        val remainder = WakeWord.detect(text) ?: run {
            if (final) restartLater()
            return
        }

        consecutiveFailures = 0
        Journal.record("wake", "heard the name" + if (remainder.isBlank()) "" else ": $remainder")

        // Hand over before restarting anything. Two recognisers competing for one microphone
        // is a reliable way to get nothing from either.
        running = false
        main.removeCallbacksAndMessages(null)
        ears.stop()
        main.post { onWake(remainder) }
    }

    private fun restartLater() {
        if (!running) return
        consecutiveFailures += 1

        // Backs off after repeated failures, which is what stops a phone with a wedged
        // recogniser spinning at full tilt until the battery is gone.
        val delay = when {
            consecutiveFailures < 4 -> 350L
            consecutiveFailures < 10 -> 1500L
            else -> 5000L
        }

        main.removeCallbacksAndMessages(null)
        main.postDelayed({ listen() }, delay)
    }
}
