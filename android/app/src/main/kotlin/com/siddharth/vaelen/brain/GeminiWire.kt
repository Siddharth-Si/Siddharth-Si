package com.siddharth.vaelen.brain

import org.json.JSONArray
import org.json.JSONObject

/**
 * The shape of what goes to Gemini and what comes back.
 *
 * Kept apart from the code that opens a socket so that all of it can be tested. Wire parsing
 * is where the silent bugs live — a delta extracted from the wrong key means the assistant
 * simply never says anything, with no error anywhere to explain why — and none of it needs a
 * network to exercise.
 */
object GeminiWire {

    const val HOST = "https://generativelanguage.googleapis.com/v1beta/models"

    /**
     * Flash first because it is the better model, lite behind it because it stays up when
     * flash does not. This is not theoretical: during earlier testing flash returned 503
     * while lite answered normally on the same key in the same second.
     */
    val MODELS = listOf("gemini-flash-latest", "gemini-flash-lite-latest")

    fun endpoint(model: String): String = "$HOST/$model:streamGenerateContent?alt=sse"

    /** One turn of the conversation. */
    data class Turn(val fromUser: Boolean, val text: String)

    enum class Failure { AUTH, RATE_LIMIT, QUOTA, NETWORK, OVERLOADED, BAD_REQUEST, UNKNOWN }

    /**
     * Whether trying again could plausibly work.
     *
     * Auth and bad-request are excluded deliberately: they fail identically on every model,
     * so falling through the chain would burn the whole quota before reporting the real
     * problem.
     */
    fun retryable(failure: Failure): Boolean = when (failure) {
        Failure.RATE_LIMIT, Failure.NETWORK, Failure.OVERLOADED -> true
        Failure.AUTH, Failure.QUOTA, Failure.BAD_REQUEST, Failure.UNKNOWN -> false
    }

    /** A tool the model asked us to run. */
    data class Call(val name: String, val arguments: Map<String, String>)

    const val OPEN_APP = "open_app"

    /**
     * What Vaelen can actually do, declared to the model.
     *
     * Until this existed the model had no way to act, so "open WhatsApp" could only ever be
     * answered with an apology. A declaration is not a promise the action is allowed — the
     * capability switches decide that at the point of use — but the model has to know the
     * door exists before it can try it.
     */
    private fun toolDeclarations(): JSONArray = JSONArray().put(
        JSONObject().put(
            "functionDeclarations",
            JSONArray().put(
                JSONObject()
                    .put("name", OPEN_APP)
                    .put(
                        "description",
                        "Open an app installed on the phone. Use whenever the user asks to " +
                            "open, launch, start or go to an app by name.",
                    )
                    .put(
                        "parameters",
                        JSONObject()
                            .put("type", "OBJECT")
                            .put(
                                "properties",
                                JSONObject().put(
                                    "app",
                                    JSONObject()
                                        .put("type", "STRING")
                                        .put(
                                            "description",
                                            "The app's name as the user said it, e.g. WhatsApp.",
                                        ),
                                ),
                            )
                            .put("required", JSONArray().put("app")),
                    ),
            ),
        ),
    )

    fun requestBody(system: String, history: List<Turn>): String {
        val contents = JSONArray()
        for (turn in history) {
            contents.put(
                JSONObject()
                    .put("role", if (turn.fromUser) "user" else "model")
                    .put("parts", JSONArray().put(JSONObject().put("text", turn.text))),
            )
        }

        return JSONObject()
            .put(
                "systemInstruction",
                JSONObject().put("parts", JSONArray().put(JSONObject().put("text", system))),
            )
            .put("contents", contents)
            .put("tools", toolDeclarations())
            .put(
                "generationConfig",
                JSONObject()
                    .put("temperature", 0.7)
                    // Short on purpose. Every token here becomes speech someone has to sit
                    // through, and nobody can skim a voice.
                    .put("maxOutputTokens", 400),
            )
            .toString()
    }

    /**
     * The text delta carried by one SSE line, or null if the line carries none.
     *
     * Tolerant by design. A stream contains keep-alives, blank lines, a terminating
     * `[DONE]`, and chunks whose only content is a finish reason — throwing on any of those
     * would kill a reply that was arriving perfectly well.
     */
    fun textFrom(line: String): String? {
        val trimmed = line.trim()
        if (!trimmed.startsWith("data:")) return null

        val payload = trimmed.removePrefix("data:").trim()
        if (payload.isEmpty() || payload == "[DONE]") return null

        return runCatching {
            val candidates = JSONObject(payload).optJSONArray("candidates") ?: return null
            val parts = candidates.optJSONObject(0)
                ?.optJSONObject("content")
                ?.optJSONArray("parts")
                ?: return null

            val text = StringBuilder()
            for (i in 0 until parts.length()) {
                parts.optJSONObject(i)?.optString("text")?.let { text.append(it) }
            }
            text.toString().ifEmpty { null }
        }.getOrNull()
    }

    /**
     * The tool call carried by one SSE line, if any.
     *
     * A chunk can carry text, a function call, or neither, so this is deliberately separate
     * from textFrom rather than folded into it — a reply that both says something and does
     * something must not lose either half.
     */
    fun callFrom(line: String): Call? {
        val trimmed = line.trim()
        if (!trimmed.startsWith("data:")) return null

        val payload = trimmed.removePrefix("data:").trim()
        if (payload.isEmpty() || payload == "[DONE]") return null

        return runCatching {
            val parts = JSONObject(payload).optJSONArray("candidates")
                ?.optJSONObject(0)
                ?.optJSONObject("content")
                ?.optJSONArray("parts")
                ?: return null

            for (i in 0 until parts.length()) {
                val call = parts.optJSONObject(i)?.optJSONObject("functionCall") ?: continue
                val name = call.optString("name").orEmpty()
                if (name.isEmpty()) continue

                val args = mutableMapOf<String, String>()
                call.optJSONObject("args")?.let { json ->
                    for (key in json.keys()) {
                        args[key] = json.optString(key).orEmpty()
                    }
                }
                return Call(name, args)
            }
            null
        }.getOrNull()
    }

    /**
     * Why a request failed, from the status code and whatever the body says.
     *
     * 503 gets its own kind rather than folding into a network error, because the connection
     * is perfectly fine — telling someone their network is down while their wifi works sends
     * them off debugging entirely the wrong thing.
     */
    fun classify(status: Int, body: String): Failure {
        val lower = body.lowercase()
        return when {
            status == 400 -> if (lower.contains("api key")) Failure.AUTH else Failure.BAD_REQUEST
            status == 401 || status == 403 -> Failure.AUTH
            // A per-minute limit clears in a moment; a daily quota does not, and calmly
            // saying "that's today's budget" beats retrying for hours.
            status == 429 ->
                if (lower.contains("per day") || lower.contains("daily") || lower.contains("quota_limit_value")) {
                    Failure.QUOTA
                } else {
                    Failure.RATE_LIMIT
                }
            status == 503 -> Failure.OVERLOADED
            status in 500..599 -> Failure.OVERLOADED
            else -> Failure.UNKNOWN
        }
    }

    /**
     * What Vaelen says out loud when it cannot answer.
     *
     * Spoken, so it has to be a sentence rather than an error code, and it has to say what
     * to do next — "something went wrong" read aloud is worse than useless.
     */
    fun spokenMessage(failure: Failure): String = when (failure) {
        Failure.AUTH -> "My API key isn't working. Check it in settings."
        Failure.RATE_LIMIT -> "I'm being rate limited. Give me a few seconds."
        Failure.QUOTA -> "That's today's free quota used up. It resets tomorrow."
        Failure.NETWORK -> "I can't reach the network right now."
        Failure.OVERLOADED -> "The model's busy right now. Try me again in a moment."
        Failure.BAD_REQUEST -> "Something's wrong with how I asked that. That one's my fault."
        Failure.UNKNOWN -> "Something went wrong and I'm not sure what."
    }
}
