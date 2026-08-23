package com.siddharth.vaelen.voice

import android.content.Context
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import java.util.Locale

/**
 * Speaking, using Android's own text-to-speech.
 *
 * Free and offline-capable, which is the point — no paid speech API anywhere in this app.
 *
 * Two details carry most of the quality. Sentences are queued rather than spoken in one
 * block, so the first one starts playing while the model is still writing the third. And
 * word boundaries are reported back, so the face's mouth moves in time with actual speech
 * rather than flapping on a timer — a mouth on a loop reads as fake within seconds.
 */
class Mouth(
    context: Context,
    private val onSpeakingChanged: (Boolean) -> Unit,
    private val onWord: () -> Unit,
) {

    private var engine: TextToSpeech? = null
    private var ready = false

    /** Said before the engine finished starting up. Spoken as soon as it can be. */
    private val pending = mutableListOf<String>()
    private var counter = 0

    init {
        engine = TextToSpeech(context.applicationContext) { status ->
            ready = status == TextToSpeech.SUCCESS
            if (!ready) return@TextToSpeech

            engine?.language = Locale.UK
            engine?.setSpeechRate(1.02f)
            engine?.setOnUtteranceProgressListener(progress)

            val queued = synchronized(pending) { pending.toList().also { pending.clear() } }
            queued.forEach { say(it) }
        }
    }

    /**
     * Queue a sentence. Never interrupts what is already playing — the queue is what lets a
     * reply be spoken as it is written instead of after it is finished.
     */
    fun say(text: String) {
        val line = text.trim()
        if (line.isEmpty()) return

        if (!ready) {
            synchronized(pending) { pending.add(line) }
            return
        }

        counter += 1
        engine?.speak(line, TextToSpeech.QUEUE_ADD, null, "vaelen-$counter")
    }

    fun stop() {
        synchronized(pending) { pending.clear() }
        runCatching { engine?.stop() }
        onSpeakingChanged(false)
    }

    fun shutdown() {
        runCatching { engine?.stop() }
        runCatching { engine?.shutdown() }
        engine = null
        ready = false
    }

    private val progress = object : UtteranceProgressListener() {
        override fun onStart(utteranceId: String?) {
            onSpeakingChanged(true)
        }

        override fun onDone(utteranceId: String?) {
            // Only the tail of the queue means the reply is over. Reporting "finished" after
            // every sentence would drop the face out of speaking mid-answer.
            if (engine?.isSpeaking != true) onSpeakingChanged(false)
        }

        // Abstract on the base class, so it must be overridden even though the two-argument
        // form below supersedes it.
        override fun onError(utteranceId: String?) {
            if (engine?.isSpeaking != true) onSpeakingChanged(false)
        }

        override fun onError(utteranceId: String?, errorCode: Int) {
            if (engine?.isSpeaking != true) onSpeakingChanged(false)
        }

        /**
         * Word boundaries. This is what drives the lips — the same signal a paid streaming
         * voice would give, available here for nothing.
         */
        override fun onRangeStart(utteranceId: String?, start: Int, end: Int, frame: Int) {
            onWord()
        }
    }
}
