package com.siddharth.vaelen.tools

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

private val PHONE = listOf(
    AppMatch.App("WhatsApp", "com.whatsapp"),
    AppMatch.App("WhatsApp Business", "com.whatsapp.w4b"),
    AppMatch.App("YouTube", "com.google.android.youtube"),
    AppMatch.App("Settings", "com.android.settings"),
    AppMatch.App("Gmail", "com.google.android.gm"),
    AppMatch.App("Google Maps", "com.google.android.apps.maps"),
    AppMatch.App("Phone", "com.android.dialer"),
)

/**
 * Everything here is a way "open WhatsApp" can quietly fail. The recogniser writes what it
 * heard, not what is installed, and opening the wrong app is worse than opening none.
 */
class AppMatchTest {

    @Test
    fun `matches the app you actually meant`() {
        assertEquals("com.whatsapp", AppMatch.best("whatsapp", PHONE)?.app?.packageName)
    }

    @Test
    fun `prefers the plain app over the business one`() {
        // The single most annoying way this goes wrong: "WhatsApp Business" also contains
        // "whatsapp", and outranking the real one would open the wrong app every time.
        assertEquals("com.whatsapp", AppMatch.best("whatsapp", PHONE)?.app?.packageName)
        assertEquals("com.whatsapp", AppMatch.best("open whatsapp", PHONE)?.app?.packageName)
    }

    @Test
    fun `still finds the business one when it is asked for`() {
        assertEquals(
            "com.whatsapp.w4b",
            AppMatch.best("whatsapp business", PHONE)?.app?.packageName,
        )
    }

    @Test
    fun `copes with how the recogniser writes it`() {
        // None of these is the installed label, and all of them are the same request.
        for (spoken in listOf("Whats App", "whats app", "what's app", "WHATSAPP")) {
            assertEquals(
                "failed on \"$spoken\"",
                "com.whatsapp",
                AppMatch.best(spoken, PHONE)?.app?.packageName,
            )
        }
    }

    @Test
    fun `strips the words people say around an app name`() {
        assertEquals("whatsapp", AppMatch.cleanQuery("open WhatsApp"))
        assertEquals("whatsapp", AppMatch.cleanQuery("open my WhatsApp"))
        assertEquals("whatsapp", AppMatch.cleanQuery("launch the whatsapp app"))
        assertEquals("youtube", AppMatch.cleanQuery("go to YouTube please"))
    }

    @Test
    fun `matches through the framing words end to end`() {
        val query = AppMatch.cleanQuery("open up my WhatsApp for me")
        assertEquals("com.whatsapp", AppMatch.best(query, PHONE)?.app?.packageName)
    }

    @Test
    fun `finds an app named inside a longer phrase`() {
        assertEquals(
            "com.google.android.apps.maps",
            AppMatch.best("maps", PHONE)?.app?.packageName,
        )
    }

    @Test
    fun `refuses to guess when nothing is close`() {
        // Opening a random app because nothing matched is far worse than saying so.
        assertNull(AppMatch.best("spotify", PHONE))
        assertNull(AppMatch.best("zxcvbnm", PHONE))
    }

    @Test
    fun `ignores an empty request rather than opening something arbitrary`() {
        assertNull(AppMatch.best("", PHONE))
        assertEquals(0, AppMatch.score("", "WhatsApp"))
        assertEquals(0, AppMatch.score("whatsapp", ""))
    }

    @Test
    fun `scores an exact match above every other kind`() {
        val exact = AppMatch.score("youtube", "YouTube")
        val prefix = AppMatch.score("what", "WhatsApp")
        val contains = AppMatch.score("maps", "Google Maps")
        assertEquals(100, exact)
        assertTrue("prefix $prefix should be below exact", prefix < exact)
        assertTrue("contains $contains should be below prefix", contains < prefix)
    }

    @Test
    fun `normalises away everything a microphone cannot hear`() {
        assertEquals("whatsapp", AppMatch.normalise("What's App!"))
        assertEquals("googlemaps", AppMatch.normalise("Google Maps"))
    }

    @Test
    fun `handles an empty phone without crashing`() {
        assertNull(AppMatch.best("whatsapp", emptyList()))
    }
}
