package com.securex.app

import android.os.Bundle
import android.provider.Settings
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import androidx.lifecycle.lifecycleScope
import com.securex.app.databinding.ActivitySettingsBinding
import com.securex.app.network.ApiClient
import kotlinx.coroutines.launch
import java.net.MalformedURLException
import java.net.URL

/**
 * Lets you point the app at a different backend without rebuilding the app —
 * useful once you move off the emulator's 10.0.2.2 alias onto a real phone,
 * where you'll need your PC's LAN IP or a deployed URL (e.g. Render/Railway).
 */
class SettingsActivity : AppCompatActivity() {

    private lateinit var binding: ActivitySettingsBinding

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivitySettingsBinding.inflate(layoutInflater)
        setContentView(binding.root)

        binding.editBackendUrl.setText(ApiClient.getBackendUrl(this))
        binding.editDevPortalUrl.setText(ApiClient.getDevPortalUrl(this))

        refreshNotificationAccessStatus()

        binding.buttonTestConnection.setOnClickListener {
            testConnectionWithCurrentFieldValue()
        }

        binding.buttonSave.setOnClickListener {
            saveIfValid()
        }
    }

    override fun onResume() {
        super.onResume()
        // The user may have just come back from the system notification-access
        // screen (reachable from Home), so refresh in case it changed.
        refreshNotificationAccessStatus()
    }

    private fun refreshNotificationAccessStatus() {
        val enabledListeners = Settings.Secure.getString(
            contentResolver, "enabled_notification_listeners"
        ) ?: ""
        val enabled = enabledListeners.contains(packageName)
        binding.textNotificationAccessStatus.text = getString(
            if (enabled) R.string.user_mode_active else R.string.user_mode_inactive
        )
    }

    /**
     * Validates both URL fields before saving. Previously this screen
     * accepted literally any string (including empty or non-URL text) and
     * only failed later, silently, the next time a network call was made.
     */
    private fun saveIfValid() {
        val backendUrl = binding.editBackendUrl.text.toString().trim()
        val devPortalUrl = binding.editDevPortalUrl.text.toString().trim()

        val backendError = validateUrl(backendUrl)
        val devPortalError = validateUrl(devPortalUrl)

        binding.editBackendUrl.error = backendError
        binding.editDevPortalUrl.error = devPortalError

        if (backendError != null || devPortalError != null) {
            return // leave the field-level errors visible, don't save or close
        }

        ApiClient.setBackendUrl(this, backendUrl)
        ApiClient.setDevPortalUrl(this, devPortalUrl)
        Toast.makeText(this, R.string.settings_saved, Toast.LENGTH_SHORT).show()
        finish()
    }

    /** Returns a user-facing error string, or null if the URL is acceptable. */
    private fun validateUrl(value: String): String? {
        if (value.isBlank()) return getString(R.string.settings_url_empty_error)
        return try {
            val url = URL(value)
            if (url.protocol != "http" && url.protocol != "https") {
                getString(R.string.settings_url_invalid_error)
            } else if (url.host.isNullOrBlank()) {
                getString(R.string.settings_url_invalid_error)
            } else {
                null
            }
        } catch (e: MalformedURLException) {
            getString(R.string.settings_url_invalid_error)
        }
    }

    /**
     * Tests connectivity using whatever is CURRENTLY TYPED in the backend URL
     * field, not the last-saved value — so the user gets feedback before
     * committing to Save. Temporarily writes the typed value so ApiClient
     * (which always reads from persisted prefs) picks it up, then restores
     * the previous persisted value if the user cancels out without saving.
     */
    private fun testConnectionWithCurrentFieldValue() {
        val typedUrl = binding.editBackendUrl.text.toString().trim()
        val error = validateUrl(typedUrl)
        if (error != null) {
            binding.editBackendUrl.error = error
            return
        }

        val previouslySaved = ApiClient.getBackendUrl(this)
        ApiClient.setBackendUrl(this, typedUrl)

        binding.textConnectionTestResult.text = getString(R.string.testing_connection)
        lifecycleScope.launch {
            val result = ApiClient.checkHealth(this@SettingsActivity)
            binding.textConnectionTestResult.text = result.fold(
                onSuccess = { getString(R.string.connection_ok) },
                onFailure = { getString(R.string.connection_failed, it.message ?: "unknown error") }
            )
            // Don't leave an untested/unsaved URL silently persisted - only
            // Save should actually commit it. Restore prior value here.
            ApiClient.setBackendUrl(this@SettingsActivity, previouslySaved)
        }
    }
}
