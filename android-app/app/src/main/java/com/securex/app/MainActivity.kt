package com.securex.app

import android.Manifest
import android.app.AlertDialog
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.view.View
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.lifecycle.lifecycleScope
import androidx.recyclerview.widget.LinearLayoutManager
import com.securex.app.data.ScanHistoryStore
import com.securex.app.databinding.ActivityMainBinding
import com.securex.app.network.AnalysisResult
import com.securex.app.network.ApiClient
import com.securex.app.ui.HistoryAdapter
import kotlinx.coroutines.launch

class MainActivity : AppCompatActivity() {

    private lateinit var binding: ActivityMainBinding
    private lateinit var adapter: HistoryAdapter

    // Per Android's ActivityResultContracts docs, this launcher MUST be
    // registered unconditionally before STARTED (i.e. as a field, not lazily
    // inside a click handler) or it will throw at runtime.
    private val notificationPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        if (!granted) {
            Toast.makeText(
                this,
                R.string.post_notifications_denied,
                Toast.LENGTH_LONG
            ).show()
        }
        // Whether granted or not, proceed to the notification-listener step —
        // POST_NOTIFICATIONS only controls whether SecureX's OWN alert
        // notifications can be shown; it's independent of whether the
        // listener itself can read incoming notifications.
        launchNotificationListenerSettings()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityMainBinding.inflate(layoutInflater)
        setContentView(binding.root)

        adapter = HistoryAdapter(emptyList()) { item -> showHistoryDetail(item) }
        binding.recyclerHistory.layoutManager = LinearLayoutManager(this)
        binding.recyclerHistory.adapter = adapter
        // The RecyclerView is only ever a handful of short cards - nested
        // scrolling inside the outer layout is fine, but disabling nested
        // scroll on the RecyclerView itself avoids janky double-scroll on
        // some devices when the list is short enough to not need its own
        // independent scroll region.
        binding.recyclerHistory.isNestedScrollingEnabled = false

        // --- User Mode: notification-access permission (with explanation first) ---
        binding.buttonEnableUserMode.setOnClickListener {
            if (isNotificationAccessGranted()) {
                // Already on - clicking again means "manage", go straight there.
                launchNotificationListenerSettings()
            } else {
                showOnboardingExplanationDialog()
            }
        }

        // --- Developer Mode: opens the Developer Portal in the browser ---
        binding.buttonDeveloperMode.setOnClickListener {
            val url = ApiClient.getDevPortalUrl(this)
            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
        }

        binding.buttonSettings.setOnClickListener {
            startActivity(Intent(this, SettingsActivity::class.java))
        }

        binding.buttonTestBackend.setOnClickListener {
            testBackendConnection()
        }

        binding.buttonClearHistory.setOnClickListener {
            confirmAndClearHistory()
        }
    }

    override fun onResume() {
        super.onResume()
        refreshPermissionStatus()
        refreshHistory()
    }

    private fun refreshPermissionStatus() {
        val enabled = isNotificationAccessGranted()
        binding.textUserModeStatus.text = getString(
            if (enabled) R.string.user_mode_active else R.string.user_mode_inactive
        )
        binding.buttonEnableUserMode.text = getString(
            if (enabled) R.string.manage_notification_access else R.string.enable_user_mode
        )

        // Surface the POST_NOTIFICATIONS gap too, since a user could grant
        // listener access but still never SEE an alert if this is denied
        // (API 33+ only - the permission doesn't exist before that).
        val alertsBlocked = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(
                this, Manifest.permission.POST_NOTIFICATIONS
            ) != PackageManager.PERMISSION_GRANTED

        binding.textAlertsBlockedWarning.visibility =
            if (enabled && alertsBlocked) View.VISIBLE else View.GONE
    }

    private fun refreshHistory() {
        val history = ScanHistoryStore.getAll(this)
        adapter.updateItems(history)
        val isEmpty = history.isEmpty()
        binding.textEmptyHistory.visibility = if (isEmpty) View.VISIBLE else View.GONE
        binding.buttonClearHistory.visibility = if (isEmpty) View.GONE else View.VISIBLE
    }

    /**
     * Explains WHAT SecureX is about to ask for and WHY before sending the
     * user to the system notification-listener settings screen. Previously
     * this jumped straight to Settings with no in-app context at all.
     */
    private fun showOnboardingExplanationDialog() {
        AlertDialog.Builder(this)
            .setTitle(R.string.onboarding_dialog_title)
            .setMessage(R.string.onboarding_dialog_message)
            .setPositiveButton(R.string.onboarding_dialog_continue) { _, _ ->
                requestPostNotificationsIfNeededThenOpenSettings()
            }
            .setNegativeButton(R.string.onboarding_dialog_cancel, null)
            .show()
    }

    private fun requestPostNotificationsIfNeededThenOpenSettings() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(
                this, Manifest.permission.POST_NOTIFICATIONS
            ) != PackageManager.PERMISSION_GRANTED
        ) {
            notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
        } else {
            launchNotificationListenerSettings()
        }
    }

    /**
     * There is no runtime permission dialog for notification-LISTENER access
     * (Android intentionally requires the user to flip it on manually in
     * Settings, since it's a very sensitive capability). This intent takes
     * them straight to the right screen instead of making them hunt for it.
     * (This is separate from POST_NOTIFICATIONS, handled above.)
     */
    private fun launchNotificationListenerSettings() {
        startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
    }

    private fun isNotificationAccessGranted(): Boolean {
        val enabledListeners = Settings.Secure.getString(
            contentResolver, "enabled_notification_listeners"
        ) ?: return false
        return enabledListeners.contains(packageName)
    }

    private fun testBackendConnection() {
        binding.textConnectionStatus.text = getString(R.string.testing_connection)
        lifecycleScope.launch {
            val result = ApiClient.checkHealth(this@MainActivity)
            binding.textConnectionStatus.text = result.fold(
                onSuccess = { getString(R.string.connection_ok) },
                onFailure = { getString(R.string.connection_failed, it.message ?: "unknown error") }
            )
        }
    }

    private fun confirmAndClearHistory() {
        AlertDialog.Builder(this)
            .setTitle(R.string.clear_history_confirm_title)
            .setMessage(R.string.clear_history_confirm_message)
            .setPositiveButton(R.string.clear_history_confirm_button) { _, _ ->
                ScanHistoryStore.clear(this)
                refreshHistory()
                Toast.makeText(this, R.string.clear_history_done, Toast.LENGTH_SHORT).show()
            }
            .setNegativeButton(R.string.onboarding_dialog_cancel, null)
            .show()
    }

    /**
     * Full-detail view for a single history entry. The list row only has
     * room for a summary; this shows every field the backend returned,
     * including recommendedAction, the analysis engine, and the timestamp -
     * all of which were previously captured in the data model but never
     * shown anywhere in the UI.
     */
    private fun showHistoryDetail(item: AnalysisResult) {
        val engineLabel = when (item.engine) {
            "gemini+rules" -> getString(R.string.engine_label_gemini)
            "rules-only" -> getString(R.string.engine_label_rules_only)
            else -> item.engine
        }
        val message = getString(
            R.string.history_detail_body,
            item.analyzedApp,
            item.severity,
            item.riskScore,
            item.threatType,
            item.reason,
            item.recommendedAction,
            engineLabel,
            formatTimestamp(item.analyzedAt),
            item.sourceText
        )
        AlertDialog.Builder(this)
            .setTitle(R.string.history_detail_title)
            .setMessage(message)
            .setPositiveButton(R.string.history_detail_close, null)
            .show()
    }

    private fun formatTimestamp(isoString: String): String {
        return try {
            val instant = java.time.Instant.parse(isoString)
            val formatter = java.time.format.DateTimeFormatter
                .ofPattern("MMM d, HH:mm")
                .withZone(java.time.ZoneId.systemDefault())
            formatter.format(instant)
        } catch (e: Exception) {
            isoString // fall back to raw value rather than crash on unexpected format
        }
    }
}
