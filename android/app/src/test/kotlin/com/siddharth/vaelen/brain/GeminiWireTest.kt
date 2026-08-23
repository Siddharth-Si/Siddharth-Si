package com.siddharth.vaelen.brain

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Wire parsing is where the silent failures live. A delta read from the wrong key does not
 * throw — the assistant simply never says anything, with nothing anywhere to explain why.
 */
class GeminiWireTest {

    @Test
    fun `pulls the text delta out of a streamed chunk`() {
        val line = """data: {"candidates":[{"content":{"parts":[{"text":"Hello"}]}}]}"""
        assertEquals("Hello", GeminiWire.textFrom(line))
    }

    @Test
    fun `joins several parts in one chunk`() {
        val line =
            """data: {"candidates":[{"content":{"parts":[{"text":"Hel"},{"text":"lo"}]}}]}"""
        assertEquals("Hello", GeminiWire.textFrom(line))
    }

    @Test
    fun `ignores the lines a stream is padded with`() {
        // Keep-alives, blanks and the terminator all arrive on a healthy stream. Throwing on
        // any of them would kill a reply that was arriving perfectly well.
        assertNull(GeminiWire.textFrom(""))
        assertNull(GeminiWire.textFrom("\n"))
        assertNull(GeminiWire.textFrom(": keep-alive"))
        assertNull(GeminiWire.textFrom("data: [DONE]"))
        assertNull(GeminiWire.textFrom("event: message"))
    }

    @Test
    fun `survives a chunk carrying only a finish reason`() {
        val line = """data: {"candidates":[{"finishReason":"STOP","index":0}]}"""
        assertNull(GeminiWire.textFrom(line))
    }

    @Test
    fun `survives malformed json rather than killing the reply`() {
        // One bad chunk should cost one chunk, not the whole answer.
        assertNull(GeminiWire.textFrom("data: {not json"))
        assertNull(GeminiWire.textFrom("""data: {"candidates":"unexpected"}"""))
    }

    @Test
    fun `keeps whitespace inside a delta`() {
        // Trimming deltas would run every word of the reply together.
        val line = """data: {"candidates":[{"content":{"parts":[{"text":" at four."}]}}]}"""
        assertEquals(" at four.", GeminiWire.textFrom(line))
    }

    @Test
    fun `builds a request with the roles Gemini expects`() {
        val body = GeminiWire.requestBody(
            system = "You are Vaelen.",
            history = listOf(
                GeminiWire.Turn(fromUser = true, text = "Hello"),
                GeminiWire.Turn(fromUser = false, text = "Hi."),
                GeminiWire.Turn(fromUser = true, text = "What time?"),
            ),
        )

        val json = JSONObject(body)
        val contents = json.getJSONArray("contents")
        assertEquals(3, contents.length())
        // "assistant" is the wrong word here — Gemini calls it "model", and getting it wrong
        // is a 400 that reads like a malformed request.
        assertEquals("user", contents.getJSONObject(0).getString("role"))
        assertEquals("model", contents.getJSONObject(1).getString("role"))
        assertEquals(
            "You are Vaelen.",
            json.getJSONObject("systemInstruction").getJSONArray("parts")
                .getJSONObject(0).getString("text"),
        )
    }

    @Test
    fun `caps the reply length, because every token is speech to sit through`() {
        val body = JSONObject(GeminiWire.requestBody("s", emptyList()))
        val limit = body.getJSONObject("generationConfig").getInt("maxOutputTokens")
        assertTrue("reply cap is too high: $limit", limit in 1..800)
    }

    @Test
    fun `escapes text that would otherwise break the request`() {
        val body = GeminiWire.requestBody("sys", listOf(GeminiWire.Turn(true, "He said \"hi\"")))
        val parsed = JSONObject(body).getJSONArray("contents").getJSONObject(0)
        assertEquals(
            "He said \"hi\"",
            parsed.getJSONArray("parts").getJSONObject(0).getString("text"),
        )
    }

    @Test
    fun `asks the right endpoint for a streamed reply`() {
        val url = GeminiWire.endpoint("gemini-flash-latest")
        assertTrue(url.contains("streamGenerateContent"))
        // Without alt=sse the response is a JSON array, not a stream, and nothing is spoken
        // until the model has finished writing.
        assertTrue(url.contains("alt=sse"))
    }

    @Test
    fun `classifies a busy model as overloaded, not as a network failure`() {
        // Telling someone their network is down while their wifi works sends them off
        // debugging entirely the wrong thing.
        assertEquals(GeminiWire.Failure.OVERLOADED, GeminiWire.classify(503, "unavailable"))
    }

    @Test
    fun `classifies a bad key as auth`() {
        assertEquals(GeminiWire.Failure.AUTH, GeminiWire.classify(401, ""))
        assertEquals(GeminiWire.Failure.AUTH, GeminiWire.classify(403, ""))
        assertEquals(
            GeminiWire.Failure.AUTH,
            GeminiWire.classify(400, """{"error":{"message":"API key not valid"}}"""),
        )
    }

    @Test
    fun `separates a per-minute limit from a spent daily quota`() {
        // One clears in seconds; the other does not clear today, and retrying for hours is
        // worse than calmly saying so.
        assertEquals(GeminiWire.Failure.RATE_LIMIT, GeminiWire.classify(429, "too many requests"))
        assertEquals(
            GeminiWire.Failure.QUOTA,
            GeminiWire.classify(429, "Quota exceeded: requests per day"),
        )
    }

    @Test
    fun `treats a plain 400 as our own bug`() {
        assertEquals(GeminiWire.Failure.BAD_REQUEST, GeminiWire.classify(400, "invalid argument"))
    }

    @Test
    fun `only retries failures another model could survive`() {
        // Auth and bad-request fail identically everywhere; falling through the chain would
        // burn the whole quota before reporting the real problem.
        assertTrue(GeminiWire.retryable(GeminiWire.Failure.OVERLOADED))
        assertTrue(GeminiWire.retryable(GeminiWire.Failure.NETWORK))
        assertTrue(GeminiWire.retryable(GeminiWire.Failure.RATE_LIMIT))
        assertFalse(GeminiWire.retryable(GeminiWire.Failure.AUTH))
        assertFalse(GeminiWire.retryable(GeminiWire.Failure.BAD_REQUEST))
        assertFalse(GeminiWire.retryable(GeminiWire.Failure.QUOTA))
    }

    @Test
    fun `puts the better model first and a survivor behind it`() {
        assertTrue(GeminiWire.MODELS.size >= 2)
        assertEquals("gemini-flash-latest", GeminiWire.MODELS.first())
    }

    @Test
    fun `has something sayable for every failure`() {
        // These are read aloud. An error code spoken by a voice is worse than useless, and a
        // missing case would be silence.
        for (failure in GeminiWire.Failure.entries) {
            val spoken = GeminiWire.spokenMessage(failure)
            assertTrue("empty message for $failure", spoken.isNotBlank())
            assertFalse("$failure reads like a stack trace", spoken.contains("Exception"))
        }
    }
}
