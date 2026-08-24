package com.siddharth.vaelen.tools

import android.content.Context
import android.content.Intent
import com.siddharth.vaelen.core.Capabilities
import com.siddharth.vaelen.core.Journal

/**
 * The apps on this phone, and opening one.
 *
 * Only apps with a launcher icon are listed. That is both what a person means by "an app" and
 * what Android will actually let us see without the all-packages permission, which is a heavy
 * thing to ask for and unnecessary here.
 *
 * The blocked list applies before anything else. Banking, payment and password apps are
 * excluded whatever the capability switches say — that promise is only worth anything if it
 * is enforced at the point of use rather than in a comment.
 */
class AppIndex(private val context: Context, private val capabilities: Capabilities) {

    sealed interface Outcome {
        data class Opened(val label: String) : Outcome
        data class NotFound(val query: String) : Outcome
        data class Blocked(val label: String) : Outcome
        data object NotAllowed : Outcome
    }

    /** Cached: enumerating packages is slow enough to be felt mid-sentence. */
    private var cache: List<AppMatch.App>? = null

    fun installed(): List<AppMatch.App> {
        cache?.let { return it }

        val launcher = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
        val manager = context.packageManager
        val found = runCatching {
            manager.queryIntentActivities(launcher, 0).mapNotNull { resolved ->
                val activity = resolved.activityInfo ?: return@mapNotNull null
                val label = resolved.loadLabel(manager).toString().trim()
                if (label.isEmpty()) null else AppMatch.App(label, activity.packageName)
            }
        }.getOrDefault(emptyList())
            .distinctBy { it.packageName }

        cache = found
        return found
    }

    /** Call when apps may have been installed or removed. */
    fun invalidate() {
        cache = null
    }

    fun open(spokenName: String): Outcome {
        if (!capabilities.masterEnabled || !capabilities.deviceActions) {
            Journal.record("tool", "open app refused: device actions are off")
            return Outcome.NotAllowed
        }

        val query = AppMatch.cleanQuery(spokenName)
        val hit = AppMatch.best(query, installed())
            ?: run {
                Journal.record("tool", "no app matched \"$query\"")
                return Outcome.NotFound(query)
            }

        // Checked on both the package and the visible name: a banking app can be called
        // anything, and its package usually gives it away when its label does not.
        if (capabilities.isBlocked(hit.app.packageName) || capabilities.isBlocked(hit.app.label)) {
            Journal.record("tool", "blocked: ${hit.app.label}")
            return Outcome.Blocked(hit.app.label)
        }

        val intent = context.packageManager.getLaunchIntentForPackage(hit.app.packageName)
            ?: return Outcome.NotFound(query)

        // NEW_TASK because this is launched from a Service, which has no task of its own to
        // put the activity into.
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)

        return runCatching {
            context.startActivity(intent)
            Journal.record("tool", "opened ${hit.app.label}")
            Outcome.Opened(hit.app.label) as Outcome
        }.getOrElse {
            Journal.record("tool", "failed to open ${hit.app.label}")
            Outcome.NotFound(query)
        }
    }

    /** What Vaelen says out loud about what just happened. */
    fun spokenResult(outcome: Outcome): String = when (outcome) {
        is Outcome.Opened -> "Opening ${outcome.label}."
        is Outcome.NotFound -> "I couldn't find an app called ${outcome.query} on your phone."
        is Outcome.Blocked ->
            "I don't open ${outcome.label} — banking and password apps are off limits to me."
        Outcome.NotAllowed ->
            "I'm not allowed to open apps yet. Turn on Act on my phone in settings."
    }
}
