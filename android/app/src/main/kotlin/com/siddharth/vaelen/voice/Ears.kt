package com.siddharth.vaelen.voice

import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import java.util.Locale
import com.siddharth.vaelen.core.Journal

/**
 * Listening, using Android's own recogniser.
 *
 * On-device and free, which is the whole reason it is here: the alternative is a paid
 * speech API, and this assistant is meant to cost nothing to run.
 *
 * Must be created and driven from the main thread — SpeechRecognizer is not thread-safe and
 * fails in confusing, silent ways if it is not.
 */
class Ears(
    private val context: Context,
    /** BCP-47 tag, or blank for the phone's own locale. */
    private val language: () -> String = { "" },
    private val onLevel: (Float) -> Unit,
    private val onHeard: (String) -> Unit,
    private val onPartial: (String) -> Unit,
    private val onTrouble: (String) -> Unit,
    private val onFinished: () -> Unit,
) {

    private var recognizer: SpeechRecognizer? = null
    var listening: Boolean = false
        private set

    fun available(): Boolean = SpeechRecognizer.isRecognitionAvailable(context)

    fun start() {
        if (listening) return
        if (!available()) {
            onTrouble("This phone has no speech recogniser available.")
            return
        }

        val engine = recognizer ?: SpeechRecognizer.createSpeechRecognizer(context).also {
            it.setRecognitionListener(callbacks)
            recognizer = it
        }

        listening = true
        runCatching { engine.startListening(intent()) }
            .onFailure {
                listening = false
                onTrouble("I couldn't start listening.")
            }
    }

    fun stop() {
        if (!listening) return
        listening = false
        runCatching { recognizer?.stopListening() }
    }

    fun destroy() {
        listening = false
        runCatching { recognizer?.destroy() }
        recognizer = null
    }

    private fun intent(): Intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
        putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
        putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
        putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, context.packageName)

        // The accuracy bug. No language was ever set, so the recogniser used its own default
        // — usually US English — and Indian English against a US model mishears constantly.
        val tag = language().ifBlank { Locale.getDefault().toLanguageTag() }
        putExtra(RecognizerIntent.EXTRA_LANGUAGE, tag)
        putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, tag)
        putExtra(RecognizerIntent.EXTRA_ONLY_RETURN_LANGUAGE_PREFERENCE, false)

        // The on-device model is smaller and markedly worse. Prefer the network one; Android
        // still falls back to offline by itself when there is no connection.
        putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, false)

        // Several alternatives rather than one, so a near-miss can be reconsidered instead of
        // being the only thing on offer.
        putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 5)

        // Stop it cutting people off mid-sentence. These are hints and not every engine
        // honours them, but where they are honoured they are the difference between a whole
        // request and half of one.
        putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 1400L)
        putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 1400L)
        putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_MINIMUM_LENGTH_MILLIS, 1200L)

        // An invented name stands no chance against a general language model — it heard
        // "Hi Vaelen" as "high villain". Biasing costs nothing and needs no permission.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            putExtra(
                RecognizerIntent.EXTRA_BIASING_STRINGS,
                arrayOf("Vaelen", "Siddharth", "WhatsApp", "YouTube", "Gmail"),
            )
        }
    }

    private val callbacks = object : RecognitionListener {
        override fun onReadyForSpeech(params: Bundle?) = Unit
        override fun onBeginningOfSpeech() = Unit
        override fun onBufferReceived(buffer: ByteArray?) = Unit
        override fun onEvent(eventType: Int, params: Bundle?) = Unit

        override fun onRmsChanged(rmsdB: Float) {
            onLevel(VoiceLevel.normalise(rmsdB))
        }

        override fun onEndOfSpeech() {
            listening = false
        }

        override fun onPartialResults(partialResults: Bundle?) {
            first(partialResults)?.let(onPartial)
        }

        override fun onResults(results: Bundle?) {
            listening = false
            val heard = first(results)
            Journal.record("ears", if (heard.isNullOrBlank()) "no words" else "heard ${Journal.brief(heard, 40)}")
            if (heard.isNullOrBlank()) onFinished() else onHeard(heard)
        }

        override fun onError(error: Int) {
            listening = false
            Journal.record("ears", "error $error")
            when (error) {
                // Saying nothing is not an error worth announcing — it is just silence, and
                // an assistant that complains every time you change your mind is exhausting.
                SpeechRecognizer.ERROR_NO_MATCH,
                SpeechRecognizer.ERROR_SPEECH_TIMEOUT,
                -> onFinished()

                SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS ->
                    onTrouble("I don't have microphone permission.")

                SpeechRecognizer.ERROR_NETWORK,
                SpeechRecognizer.ERROR_NETWORK_TIMEOUT,
                -> onTrouble("I couldn't reach the speech service.")

                SpeechRecognizer.ERROR_RECOGNIZER_BUSY -> onFinished()

                else -> onTrouble("I didn't catch that.")
            }
        }

        private fun first(bundle: Bundle?): String? =
            bundle?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()
    }
}
