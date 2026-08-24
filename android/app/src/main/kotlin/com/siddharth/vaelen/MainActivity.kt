package com.siddharth.vaelen

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings as AndroidSettings
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import android.speech.SpeechRecognizer
import com.siddharth.vaelen.core.Capabilities
import com.siddharth.vaelen.core.Journal
import com.siddharth.vaelen.core.Settings
import com.siddharth.vaelen.overlay.OverlayService

private val BG = Color(0xFF0B0E13)
private val SURFACE = Color(0xFF161A21)
private val TEXT = Color(0xFFE8EBF0)
private val DIM = Color(0xFF9AA4B2)
private val ACCENT = Color(0xFF7FD6FF)
private val WARN = Color(0xFFF2B37A)

/**
 * Blank means the phone's own locale, which is the right default. The rest are here because
 * the device locale is often not the accent someone actually speaks.
 */
private val LANGUAGES = listOf(
    "" to "Phone default",
    "en-IN" to "English (India)",
    "en-GB" to "English (UK)",
    "en-US" to "English (US)",
    "hi-IN" to "हिन्दी",
)

/**
 * The control surface.
 *
 * This screen exists before any of the capabilities it governs, because an assistant that
 * can see your screen, hear your room and act on your phone is only acceptable if every one
 * of those is separately visible and separately switchable. Nothing in the app acts without
 * checking these first.
 */
class MainActivity : ComponentActivity() {

    private val permissions =
        registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) {
            // Whatever was granted takes effect on the next resume, which is about to
            // happen anyway — the screen re-reads the real state rather than this result.
        }

    /**
     * Bumped on every resume so the screen re-reads permissions it does not own.
     *
     * "Display over other apps" is granted in Android's own Settings, not in a dialog, so
     * the user leaves the app to turn it on and comes back. Without this the screen would
     * still be showing the "please allow this" prompt it was composed with, and granting
     * the permission would look like it had done nothing.
     */
    private var resumeTick by mutableStateOf(0)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val capabilities = Capabilities(this)
        val settings = Settings(this)
        setContent { SettingsScreen(capabilities, settings) }
    }

    override fun onResume() {
        super.onResume()
        resumeTick++

        // Picks up the grant made in Settings a moment ago: the switch is already on, the
        // permission has just arrived, so start what the switch asked for.
        val capabilities = Capabilities(this)
        if (capabilities.masterEnabled && capabilities.overlayEnabled &&
            OverlayService.canDrawOverlays(this)
        ) {
            OverlayService.start(this)
        }
    }

    /** Android 13+ hides a foreground service's notification unless this is granted. */
    private fun requestNotificationPermission() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            permissions.launch(arrayOf(Manifest.permission.POST_NOTIFICATIONS))
        }
    }

    private fun requestMicrophonePermission() {
        permissions.launch(arrayOf(Manifest.permission.RECORD_AUDIO))
    }

    @Composable
    private fun SettingsScreen(capabilities: Capabilities, settings: Settings) {
        var master by remember { mutableStateOf(capabilities.masterEnabled) }
        var overlay by remember { mutableStateOf(capabilities.overlayEnabled) }
        var mic by remember { mutableStateOf(capabilities.micEnabled) }
        var speech by remember { mutableStateOf(capabilities.speechEnabled) }
        var appAwareness by remember { mutableStateOf(capabilities.appAwareness) }
        var screenReading by remember { mutableStateOf(capabilities.screenReading) }
        var sendScreen by remember { mutableStateOf(capabilities.sendScreenToModel) }
        var deviceActions by remember { mutableStateOf(capabilities.deviceActions) }
        var confirm by remember { mutableStateOf(capabilities.confirmBeforeActing) }

        var apiKey by remember { mutableStateOf(settings.apiKey) }
        var wake by remember { mutableStateOf(settings.wakeWordEnabled) }
        var language by remember { mutableStateOf(settings.recognitionLanguage) }

        // Reading resumeTick here is what subscribes the screen to it.
        val canDrawOverlay = remember(resumeTick) { OverlayService.canDrawOverlays(this@MainActivity) }

        Column(
            modifier = Modifier
                .fillMaxSize()
                .background(BG)
                .verticalScroll(rememberScrollState())
                .padding(20.dp),
        ) {
            Spacer(Modifier.height(28.dp))
            Text("VAELEN", color = TEXT, fontSize = 22.sp, fontWeight = FontWeight.Bold, letterSpacing = 4.sp)
            Spacer(Modifier.height(6.dp))
            Text(
                "Everything it may touch, and nothing it may touch without you saying so.",
                color = DIM,
                fontSize = 13.sp,
            )

            Spacer(Modifier.height(24.dp))

            Toggle("Vaelen enabled", "The single switch that stops everything.", master) {
                master = it
                capabilities.masterEnabled = it
                if (!it) OverlayService.stop(this@MainActivity)
            }

            SectionTitle("Presence")

            Toggle(
                "Float over other apps",
                "Shows a bubble you can tap from inside any app.",
                overlay,
            ) {
                overlay = it
                capabilities.overlayEnabled = it
                if (it) {
                    requestNotificationPermission()
                    if (canDrawOverlay) {
                        OverlayService.start(this@MainActivity)
                    } else {
                        requestOverlayPermission()
                    }
                } else {
                    OverlayService.stop(this@MainActivity)
                }
            }

            if (overlay && !canDrawOverlay) {
                PermissionPrompt("Android needs you to allow this by hand.") {
                    requestOverlayPermission()
                }
            }

            SectionTitle("Voice")

            Toggle("Listen", "Use the microphone.", mic) {
                mic = it
                capabilities.micEnabled = it
                if (it) requestMicrophonePermission()
            }
            Toggle(
                "Wake on my voice",
                "Listen all the time and answer to \"Vaelen\", instead of waiting for a tap. " +
                    "This keeps the microphone open, which uses noticeably more battery and " +
                    "shows the microphone indicator constantly.",
                wake,
                warn = true,
            ) {
                wake = it
                settings.wakeWordEnabled = it
                if (it) requestMicrophonePermission()
                OverlayService.refresh(this@MainActivity)
            }

            Spacer(Modifier.height(10.dp))
            Text("What I hear you in", color = DIM, fontSize = 12.sp)
            Spacer(Modifier.height(6.dp))
            // No language was ever set before, so the recogniser used its own default —
            // usually US English. Against Indian English that mishears constantly, and it is
            // the single biggest thing anyone can change about accuracy.
            Row(modifier = Modifier.fillMaxWidth()) {
                for ((tag, name) in LANGUAGES) {
                    val selected = language == tag
                    Text(
                        name,
                        color = if (selected) BG else TEXT,
                        fontSize = 12.sp,
                        modifier = Modifier
                            .padding(end = 6.dp)
                            .background(if (selected) ACCENT else SURFACE)
                            .clickable {
                                language = tag
                                settings.recognitionLanguage = tag
                            }
                            .padding(horizontal = 10.dp, vertical = 7.dp),
                    )
                }
            }

            Toggle("Speak", "Read replies aloud.", speech) {
                speech = it
                capabilities.speechEnabled = it
            }

            SectionTitle("Awareness")

            Toggle(
                "Know which app I'm in",
                "The app's name only — not what's inside it.",
                appAwareness,
            ) {
                appAwareness = it
                capabilities.appAwareness = it
            }

            Toggle(
                "Read what's on screen",
                "Lets it answer about what you're looking at. This is the one that can see a message, a balance or a one-time code.",
                screenReading,
            ) {
                screenReading = it
                capabilities.screenReading = it
                // Sending is meaningless without reading, and leaving it set would be a
                // switch that silently turns itself back on later.
                if (!it) {
                    sendScreen = false
                    capabilities.sendScreenToModel = false
                }
            }

            if (screenReading) {
                Toggle(
                    "Send screen text to the AI",
                    "Off means the screen never leaves your phone. On the free tier, Google's terms allow training on whatever it receives — including this.",
                    sendScreen,
                    warn = true,
                ) {
                    sendScreen = it
                    capabilities.sendScreenToModel = it
                }
            }

            SectionTitle("Actions")

            Toggle(
                "Act on my phone",
                "Open apps, tap, scroll and type on your behalf.",
                deviceActions,
            ) {
                deviceActions = it
                capabilities.deviceActions = it
            }

            Toggle(
                "Ask before acting",
                "Confirm anything that sends, spends, deletes or changes a setting.",
                confirm,
            ) {
                confirm = it
                capabilities.confirmBeforeActing = it
            }

            SectionTitle("Ready?")

            // Everything in the chain, stated plainly. Built after "it's not responding",
            // which was impossible to diagnose from the outside because every failure looked
            // identical: a silent face.
            val checks = remember(resumeTick, apiKey, mic, overlay) {
                listOf(
                    "Can draw over apps" to canDrawOverlay,
                    "Microphone permission" to (
                        checkSelfPermission(Manifest.permission.RECORD_AUDIO) ==
                            PackageManager.PERMISSION_GRANTED
                        ),
                    "Speech recogniser on this phone" to
                        SpeechRecognizer.isRecognitionAvailable(this@MainActivity),
                    "API key saved" to apiKey.isNotBlank(),
                    "Listen switched on" to mic,
                    "Float over other apps switched on" to overlay,
                )
            }
            for ((label, ok) in checks) {
                Text(
                    (if (ok) "✓  " else "✗  ") + label,
                    color = if (ok) ACCENT else WARN,
                    fontSize = 13.sp,
                )
                Spacer(Modifier.height(4.dp))
            }

            SectionTitle("Brain")

            Text(
                if (apiKey.isBlank()) {
                    "Vaelen can't answer without a Gemini API key. Get a free one at aistudio.google.com and paste it here."
                } else {
                    "Key saved. It stays on this phone and is only ever sent to Google's API."
                },
                color = if (apiKey.isBlank()) WARN else DIM,
                fontSize = 12.sp,
            )
            Spacer(Modifier.height(8.dp))
            OutlinedTextField(
                value = apiKey,
                onValueChange = {
                    // Pasted keys routinely arrive with a trailing newline, which produces a
                    // 400 that reads like a bad key rather than a stray character.
                    apiKey = it.trim()
                    settings.apiKey = apiKey
                },
                label = { Text("Gemini API key") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
                colors = OutlinedTextFieldDefaults.colors(
                    focusedTextColor = TEXT,
                    unfocusedTextColor = TEXT,
                    focusedBorderColor = ACCENT,
                    unfocusedBorderColor = DIM,
                    focusedLabelColor = ACCENT,
                    unfocusedLabelColor = DIM,
                    cursorColor = ACCENT,
                ),
            )

            SectionTitle("What just happened")

            // Read on resume, so the way to use it is: try it, come back here, look.
            val log = remember(resumeTick) { Journal.lines() }
            if (log.isEmpty()) {
                Text(
                    "Nothing yet. Summon Vaelen, say something, then come back here — every step it took will be listed.",
                    color = DIM,
                    fontSize = 12.sp,
                )
            } else {
                Text(
                    "Newest at the bottom. Screenshot this if something isn't working.",
                    color = DIM,
                    fontSize = 11.sp,
                )
                Spacer(Modifier.height(8.dp))
                Column(modifier = Modifier.fillMaxWidth().background(SURFACE).padding(12.dp)) {
                    for (line in log) {
                        Text(line, color = TEXT, fontSize = 11.sp, fontFamily = FontFamily.Monospace)
                    }
                }
                Spacer(Modifier.height(8.dp))
                Button(
                    onClick = { Journal.clear(); resumeTick++ },
                    colors = ButtonDefaults.buttonColors(containerColor = SURFACE, contentColor = DIM),
                ) {
                    Text("Clear log")
                }
            }

            Spacer(Modifier.height(24.dp))
            Text(
                "Always blind to: banking, payment and password apps — whatever the switches above say.",
                color = DIM,
                fontSize = 12.sp,
            )
            Spacer(Modifier.height(40.dp))
        }
    }

    @Composable
    private fun SectionTitle(text: String) {
        Spacer(Modifier.height(22.dp))
        Text(text.uppercase(), color = ACCENT, fontSize = 11.sp, letterSpacing = 2.sp, fontWeight = FontWeight.Bold)
        Spacer(Modifier.height(8.dp))
    }

    @Composable
    private fun Toggle(
        title: String,
        subtitle: String,
        checked: Boolean,
        warn: Boolean = false,
        onChange: (Boolean) -> Unit,
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(vertical = 6.dp)
                .background(SURFACE)
                .padding(14.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Column(modifier = Modifier.fillMaxWidth(0.78f)) {
                Text(title, color = if (warn) WARN else TEXT, fontSize = 15.sp, fontWeight = FontWeight.Medium)
                Spacer(Modifier.height(3.dp))
                Text(subtitle, color = DIM, fontSize = 12.sp)
            }
            Switch(
                checked = checked,
                onCheckedChange = onChange,
                colors = SwitchDefaults.colors(
                    checkedThumbColor = BG,
                    checkedTrackColor = if (warn) WARN else ACCENT,
                ),
            )
        }
    }

    @Composable
    private fun PermissionPrompt(message: String, onClick: () -> Unit) {
        Spacer(Modifier.height(8.dp))
        Text(message, color = WARN, fontSize = 12.sp)
        Spacer(Modifier.height(6.dp))
        Button(
            onClick = onClick,
            colors = ButtonDefaults.buttonColors(containerColor = ACCENT, contentColor = BG),
        ) {
            Text("Open Android settings")
        }
    }

    /**
     * "Display over other apps" cannot be granted from an in-app dialog — Android only
     * lets the user turn it on in Settings, which is why this opens Settings rather than
     * prompting.
     */
    private fun requestOverlayPermission() {
        startActivity(
            Intent(
                AndroidSettings.ACTION_MANAGE_OVERLAY_PERMISSION,
                Uri.parse("package:$packageName"),
            ),
        )
    }
}
