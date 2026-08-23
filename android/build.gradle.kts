plugins {
    id("com.android.application") version "8.7.3" apply false
    id("org.jetbrains.kotlin.android") version "2.0.21" apply false
    // From Kotlin 2.0 the Compose compiler ships with Kotlin itself and is applied as a
    // plugin rather than pinned as a separate artifact, so its version tracks Kotlin's
    // exactly. Gradle refuses to configure a Compose module without it.
    id("org.jetbrains.kotlin.plugin.compose") version "2.0.21" apply false
}
