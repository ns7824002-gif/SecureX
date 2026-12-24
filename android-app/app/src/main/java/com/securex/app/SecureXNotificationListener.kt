package com.securex.app

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.graphics.Color
import android.os.Build
import android.service.notification.StatusBarNotification
import android.service.notification.NotificationListenerService
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import com.securex.app.data.ScanHistoryStore
import com.securex.app.network.ApiClient
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import java.security.MessageDigest

/**
 * This is the heart of User Mode.
 *
 * Android calls onNotificationPosted() automatically, for EVERY notification
 * posted on the phone, but ONLY after the user has manually granted
 * "Notification access" to SecureX in system Settings (we can't ask for this
 * via a normal permission popup — see MainActivity for how we send the user
 * to the right Settings screen).
 *
 * For each incoming notification we:
 *  1. Filter out noise (our own notifications, ones with no text, ongoing
 *     notifications like music players or download progress).
 *  2. Skip it if we've already analyzed this exact content recently (dedup -
 *     see recentlyAnalyzed below). Many apps repost/update the same
 *     notification object (e.g. adding an action button after first post),
 *     which would otherwise re-trigger a full analysis + duplicate alert.
 *  3. Pull out the title + text.
 *  4. Send it to the backend for analysis (rules + Gemini).
 *  5. If the backend says it's risky, post OUR OWN heads-up alert so the user
 *     sees a clear warning, and save the result to local history.
 */
class SecureXNotificationListener : NotificationListenerService() {

    // A service-scoped coroutine scope. SupervisorJob means one failed
    // analysis doesn't cancel the others.
    private val serviceScope = CoroutineScope(SupervisorJob() + Dispatchers.Main)

    /**
     * Dedup cache: maps a content hash (package + normalized text) to the
     * timestamp it was last analyzed. If the SAME notification content comes
     * in again within DEDUP_WINDOW_MS, we skip it instead of re-analyzing
     * and potentially re-alerting on something the user already saw.
     *
     * This is intentionally an in-memory map, not persisted: it only needs
     * to survive as long as the service process does, and resetting on
     * service restart is fine (worst case: one extra re-analysis after the
     * OS recycles the service, which is rare and harmless).
     */
    private val recentlyAnalyzed = LinkedHashMap<String, Long>()

    companion object {
        private const val ALERT_CHANNEL_ID = "securex_alerts"
        private const val RISK_THRESHOLD = 30 // matches backend's isSuspicious cutoff
        private const val DEDUP_WINDOW_MS = 10 * 60 * 1000L // 10 minutes
        private const val DEDUP_CACHE_MAX_ENTRIES = 300
    }

    override fun onCreate() {
        super.onCreate()
        createAlertChannelIfNeeded()
    }

    override fun onNotificationPosted(sbn: StatusBarNotification) {
        // Don't analyze our own alerts, or we'd loop forever.
        if (sbn.packageName == packageName) return

        val extras = sbn.notification.extras
        val title = extras.getCharSequence(android.app.Notification.EXTRA_TITLE)?.toString().orEmpty()
        val text = extras.getCharSequence(android.app.Notification.EXTRA_TEXT)?.toString().orEmpty()
        val bigText = extras.getCharSequence(android.app.Notification.EXTRA_BIG_TEXT)?.toString().orEmpty()

        val combined = listOf(title, text, bigText).filter { it.isNotBlank() }.joinToString(" — ")

        // Skip empty, ongoing (e.g. music/download progress), or trivially short notifications.
        if (combined.isBlank() || combined.length < 8) return
        if (sbn.notification.flags and android.app.Notification.FLAG_ONGOING_EVENT != 0) return

        val dedupKey = contentHash(sbn.packageName, combined)
        if (isDuplicate(dedupKey)) return
        rememberAnalyzed(dedupKey)

        val appLabel = appLabelFor(sbn.packageName)

        serviceScope.launch {
            val result = ApiClient.analyzeNotification(applicationContext, combined, appLabel)
            result.onSuccess { analysis ->
                ScanHistoryStore.add(applicationContext, analysis)
                if (analysis.riskScore >= RISK_THRESHOLD) {
                    postAlert(analysis.severity, analysis.threatType, analysis.reason, appLabel)
                }
            }
            // On failure (e.g. backend unreachable) we deliberately do nothing
            // visible — a silent miss is better UX than an error popup for
            // every single ordinary notification. Errors are still logged
            // by ApiClient/Logcat for debugging.
        }
    }

    /**
     * SHA-256 hash of package name + normalized text, so we can dedup on
     * CONTENT rather than on Android's notification key (which changes even
     * when the visible text hasn't, e.g. when an app just adds/removes an
     * action button on an otherwise-identical notification).
     */
    private fun contentHash(packageName: String, text: String): String {
        val normalized = "$packageName|${text.trim().lowercase()}"
        val digest = MessageDigest.getInstance("SHA-256").digest(normalized.toByteArray())
        return digest.joinToString("") { "%02x".format(it) }
    }

    private fun isDuplicate(key: String): Boolean {
        val lastSeen = recentlyAnalyzed[key] ?: return false
        return System.currentTimeMillis() - lastSeen < DEDUP_WINDOW_MS
    }

    private fun rememberAnalyzed(key: String) {
        recentlyAnalyzed[key] = System.currentTimeMillis()
        // Simple bound so this can't grow unbounded across a long-running
        // service process - drop the oldest entry once we're over the cap.
        if (recentlyAnalyzed.size > DEDUP_CACHE_MAX_ENTRIES) {
            val oldestKey = recentlyAnalyzed.entries.minByOrNull { it.value }?.key
            if (oldestKey != null) recentlyAnalyzed.remove(oldestKey)
        }
    }

    private fun appLabelFor(packageName: String): String {
        return try {
            val pm = applicationContext.packageManager
            val appInfo = pm.getApplicationInfo(packageName, 0)
            pm.getApplicationLabel(appInfo).toString()
        } catch (e: Exception) {
            packageName
        }
    }

    private fun createAlertChannelIfNeeded() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                ALERT_CHANNEL_ID,
                getString(R.string.alert_channel_name),
                NotificationManager.IMPORTANCE_HIGH
            ).apply {
                description = getString(R.string.alert_channel_description)
                enableLights(true)
                lightColor = Color.RED
            }
            val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            manager.createNotificationChannel(channel)
        }
    }

    private fun postAlert(severity: String, threatType: String, reason: String, sourceApp: String) {
        // Guard the actual post call too (not just rely on the manifest
        // permission): on API 33+, POST_NOTIFICATIONS can be denied even
        // though notification-LISTENER access is separately granted, and
        // NotificationManagerCompat.notify() would otherwise throw or
        // silently no-op depending on OS version. Checking explicitly keeps
        // this predictable and crash-safe either way.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val granted = androidx.core.content.ContextCompat.checkSelfPermission(
                applicationContext, android.Manifest.permission.POST_NOTIFICATIONS
            ) == android.content.pm.PackageManager.PERMISSION_GRANTED
            if (!granted) return
        }

        val notification = NotificationCompat.Builder(applicationContext, ALERT_CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_dialog_alert)
            .setContentTitle(getString(R.string.alert_title, severity, threatType))
            .setContentText(getString(R.string.alert_body, sourceApp, reason))
            .setStyle(NotificationCompat.BigTextStyle().bigText(getString(R.string.alert_body, sourceApp, reason)))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .build()

        NotificationManagerCompat.from(applicationContext)
            .notify(System.currentTimeMillis().toInt(), notification)
    }
}
