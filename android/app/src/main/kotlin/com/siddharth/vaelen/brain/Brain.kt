package com.siddharth.vaelen.brain

import com.siddharth.vaelen.core.Journal
import java.io.BufferedReader
import java.io.InputStreamReader
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Talks to Gemini, and streams the answer back a piece at a time.
 *
 * Plain `HttpURLConnection` rather than a HTTP library, and `org.json` rather than a JSON
 * one. Both are already in Android, and every dependency added here is another thing that
 * can fail to resolve in the one place that compiles this code at all.
 *
 * Streaming is not a flourish. The reply is spoken, and speech cannot start until there is a
 * finished sentence to speak — so the difference between streaming and waiting is the
 * difference between answering in half a second and answering in five.
 */
class Brain(
    private val apiKeyProvider: () -> String,
    private val historyLimit: Int = 20,
) {

    interface Listener {
        fun onDelta(text: String)
        fun onDone(full: String)
        fun onFailure(failure: GeminiWire.Failure, spoken: String)

        /** The model wants a tool run. Whether it may is decided above this seam. */
        fun onCall(call: GeminiWire.Call) {}
    }

    private val history = mutableListOf<GeminiWire.Turn>()
    private val worker = Executors.newSingleThreadExecutor()
    private val cancelled = AtomicBoolean(false)

    fun clear() {
        synchronized(history) { history.clear() }
    }

    fun cancel() {
        cancelled.set(true)
    }

    fun shutdown() {
        cancel()
        worker.shutdownNow()
    }

    /**
     * Ask, and stream the reply.
     *
     * The listener is called on the worker thread — the caller is responsible for hopping
     * back to the main thread, because it is the caller that knows whether it is touching a
     * View or just a log.
     */
    fun ask(prompt: String, listener: Listener) {
        cancelled.set(false)
        worker.execute {
            val key = apiKeyProvider().trim()
            if (key.isEmpty()) {
                listener.onFailure(
                    GeminiWire.Failure.AUTH,
                    "I don't have an API key yet. Add one in settings.",
                )
                return@execute
            }

            val turns = synchronized(history) {
                history.add(GeminiWire.Turn(fromUser = true, text = prompt))
                trim()
                history.toList()
            }

            val system = SystemPrompt.build()
            val body = GeminiWire.requestBody(system, turns)

            Journal.record("brain", "asking, key ${key.length} chars, ${turns.size} turns")

            var lastFailure = GeminiWire.Failure.UNKNOWN
            for (model in GeminiWire.MODELS) {
                when (val result = stream(model, key, body, listener)) {
                    is Result.Answered -> {
                        synchronized(history) {
                            if (result.text.isNotEmpty()) {
                                history.add(GeminiWire.Turn(fromUser = false, text = result.text))
                            }
                            trim()
                        }
                        listener.onDone(result.text)
                        return@execute
                    }
                    is Result.Failed -> {
                        lastFailure = result.failure
                        // Only fall through while nothing has been emitted. Once a token is
                        // out it has been spoken aloud, and starting again on another model
                        // would replay the answer from the beginning.
                        if (!GeminiWire.retryable(result.failure) || result.emitted) break
                    }
                    Result.Cancelled -> return@execute
                }
            }

            // The failed question does not belong in the history: leaving it there means the
            // next turn re-sends a question that was never answered.
            synchronized(history) { history.removeLastOrNull() }
            listener.onFailure(lastFailure, GeminiWire.spokenMessage(lastFailure))
        }
    }

    private sealed interface Result {
        data class Answered(val text: String) : Result
        data class Failed(val failure: GeminiWire.Failure, val emitted: Boolean) : Result
        data object Cancelled : Result
    }

    private fun stream(
        model: String,
        key: String,
        body: String,
        listener: Listener,
    ): Result {
        var connection: HttpURLConnection? = null
        var emitted = false

        return try {
            connection = (URL(GeminiWire.endpoint(model)).openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                doOutput = true
                connectTimeout = 15_000
                readTimeout = 60_000
                setRequestProperty("Content-Type", "application/json")
                setRequestProperty("x-goog-api-key", key)
                setRequestProperty("Accept", "text/event-stream")
            }

            connection.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }

            val status = connection.responseCode
            if (status !in 200..299) {
                val error = connection.errorStream?.let { stream ->
                    BufferedReader(InputStreamReader(stream)).use { it.readText() }
                } ?: ""
                val failure = GeminiWire.classify(status, error)
                // The body carries the real reason — "API key not valid", "quota exceeded" —
                // and without it every non-200 looks the same from the phone.
                Journal.record("http", "$model → $status $failure: ${Journal.brief(error, 90)}")
                return Result.Failed(failure, emitted = false)
            }
            Journal.record("http", "$model → $status, streaming")

            val answer = StringBuilder()
            var acted = false
            BufferedReader(InputStreamReader(connection.inputStream, Charsets.UTF_8)).use { reader ->
                while (true) {
                    if (cancelled.get()) return Result.Cancelled
                    val line = reader.readLine() ?: break

                    // A chunk can carry a tool call, text, or both. Checking only one of them
                    // would drop half of a reply that does something *and* says something.
                    GeminiWire.callFrom(line)?.let { call ->
                        acted = true
                        emitted = true
                        Journal.record("tool", "model asked for ${call.name}")
                        listener.onCall(call)
                    }

                    val delta = GeminiWire.textFrom(line) ?: continue
                    emitted = true
                    answer.append(delta)
                    listener.onDelta(delta)
                }
            }

            val text = answer.toString().trim()
            when {
                // A turn that only acted is complete. Demanding words as well would turn
                // "open WhatsApp" — which needs no commentary — into a failure.
                acted -> Result.Answered(text)

                text.isEmpty() -> {
                    // A 200 that said nothing and did nothing. Usually a safety block, and
                    // silence is the worst possible way to convey that.
                    Journal.record("http", "$model returned 200 with no text")
                    Result.Failed(GeminiWire.Failure.UNKNOWN, emitted = false)
                }

                else -> Result.Answered(text)
            }
        } catch (e: Exception) {
            // Swallowing this was how a TLS or DNS failure became an unexplained silence.
            Journal.record("http", "$model threw ${e.javaClass.simpleName}: ${Journal.brief(e.message ?: "", 70)}")
            Result.Failed(GeminiWire.Failure.NETWORK, emitted)
        } finally {
            connection?.disconnect()
        }
    }

    /** Caller must hold the lock. Keeps the tail, which is the part that has the context. */
    private fun trim() {
        while (history.size > historyLimit) history.removeAt(0)
    }
}
