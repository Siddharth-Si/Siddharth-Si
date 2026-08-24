package com.siddharth.vaelen.voice

import android.content.Context
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import com.siddharth.vaelen.core.Journal
import java.util.Locale
import java.util.concurrent.atomic.AtomicInteger

/**
 * Speaking, using Android's own text-to-speech.
 *
 * Free and offline-capable, which is the point — no paid speech API anywhere in this app.
 *
 * Sentences are queued rather than spoken in one block, so the first plays while the model is
 * still writing the third. Word boundaries are reported back, so the face's mouth moves in
 * time with actual speech rather than flapping on a timer.
 *
 * **Why it counts outstanding utterances.** TextToSpeech reports `onDone` once per utterance,
 * and `isSpeaking` is briefly false between two queued ones. Treating that as "finished
 * speaking" ended the reply after its first sentence — and worse, the caller took it as a cue
 * to tear the whole exchange down. So the count is the truth about whether anything is still
 * waiting to be said, and it is the count, not the engine's momentary state, that decides.
 */
class Mouth(
    context: Context,
    private val onSpeakingChanged: (Boolean) -> Unit,
    private val onWord: () -> Unit,
) {

    private var engine: TextToSpeech? = null

    @Volatile
    private var ready = false

    /** Said before the engine finished starting up. Spoken as soon as it can be. */
    private val pending = mutableListOf<String>()

    /** Handed over but not yet finished. Zero means genuinely done talking. */
    private val outstanding = AtomicInteger(0)
    private var counter = 0

    /** True once the engine has started, whether or not it worked. */
    val started: Boolean
        get() = ready

    val busy: Boolean
        get() = outstanding.get() > 0

    init {
        engine = TextToSpeech(context.applicationContext) { status ->
            ready = status == TextToSpeech.SUCCESS
            Journal.record("tts", if (ready) "engine ready" else "engine failed to start ($status)")
            if (!ready) {
                // Nothing will ever be spoken, so release anything waiting rather than
                // leaving the caller waiting for a completion that cannot come.
                val abandoned = synchronized(pending) { pending.size.also { pending.clear() } }
                if (abandoned > 0) outstanding.addAndGet(-abandoned)
                if (!busy) onSpeakingChanged(false)
                return@TextToSpeech
            }

            engine?.language = Locale.UK
            engine?.setSpeechRate(1.02f)
            engine?.setOnUtteranceProgressListener(progress)

            val queued = synchronized(pending) { pending.toList().also { pending.clear() } }
            queued.forEach { enqueue(it) }
        }
    }

    /**
     * Queue a sentence. Never interrupts what is already playing — the queue is what lets a
     * reply be spoken as it is written instead of after it is finished.
     */
    fun say(text: String) {
        val line = text.trim()
        if (line.isEmpty()) return

        outstanding.incrementAndGet()

        if (!ready) {
            synchronized(pending) { pending.add(line) }
            return
        }
        enqueue(line)
    }

    /** Actually hands a line to the engine. The count is already taken by [say]. */
    private fun enqueue(line: String) {
        counter += 1
        val result = engine?.speak(line, TextToSpeech.QUEUE_ADD, null, "vaelen-$counter")
        if (result != TextToSpeech.SUCCESS) {
            Journal.record("tts", "speak refused: ${Journal.brief(line, 30)}")
            finishOne()
        }
    }

    fun stop() {
        synchronized(pending) { pending.clear() }
        outstanding.set(0)
        runCatching { engine?.stop() }
        onSpeakingChanged(false)
    }

    fun shutdown() {
        runCatching { engine?.stop() }
        runCatching { engine?.shutdown() }
        engine = null
        ready = false
        outstanding.set(0)
    }

    private fun finishOne() {
        if (outstanding.decrementAndGet() <= 0) {
            outstanding.set(0)
            onSpeakingChanged(false)
        }
    }

    private val progress = object : UtteranceProgressListener() {
        override fun onStart(utteranceId: String?) {
            onSpeakingChanged(true)
        }

        override fun onDone(utteranceId: String?) {
            finishOne()
        }

        // Abstract on the base class, so it must be overridden even though the two-argument
        // form below supersedes it.
        override fun onError(utteranceId: String?) {
            Journal.record("tts", "utterance error")
            finishOne()
        }

        override fun onError(utteranceId: String?, errorCode: Int) {
            Journal.record("tts", "utterance error ($errorCode)")
            finishOne()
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
