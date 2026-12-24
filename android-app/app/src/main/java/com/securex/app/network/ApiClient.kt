package com.securex.app.network

import android.content.Context
import android.content.SharedPreferences
import androidx.core.content.edit
import com.securex.app.BuildConfig
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.io.IOException
import java.util.concurrent.TimeUnit

/**
 * The ONLY class in the app that knows how to talk to the SecureX backend.
 * Notice there is no Gemini key anywhere in this file, or anywhere else in
 * the app — the phone only ever calls YOUR server's /api/... endpoints, and
 * your server is the one holding the Gemini key. That's the whole point of
 * the shared-backend design in the project README.
 */
object ApiClient {

    private const val PREFS_NAME = "securex_prefs"
    private const val KEY_BACKEND_URL = "backend_base_url"
    private const val KEY_DEV_PORTAL_URL = "dev_portal_url"

    private val client = OkHttpClient.Builder()
        .connectTimeout(10, TimeUnit.SECONDS)
        .readTimeout(20, TimeUnit.SECONDS) // Gemini calls can take a few seconds
        .build()

    private val jsonMediaType = "application/json; charset=utf-8".toMediaType()

    private fun prefs(context: Context): SharedPreferences =
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    /** Where the backend lives. Defaults to BuildConfig value, overridable in Settings. */
    fun getBackendUrl(context: Context): String =
        prefs(context).getString(KEY_BACKEND_URL, BuildConfig.DEFAULT_BACKEND_URL)
            ?: BuildConfig.DEFAULT_BACKEND_URL

    fun setBackendUrl(context: Context, url: String) {
        prefs(context).edit { putString(KEY_BACKEND_URL, url.trimEnd('/')) }
    }

    fun getDevPortalUrl(context: Context): String =
        prefs(context).getString(KEY_DEV_PORTAL_URL, BuildConfig.DEFAULT_DEV_PORTAL_URL)
            ?: BuildConfig.DEFAULT_DEV_PORTAL_URL

    fun setDevPortalUrl(context: Context, url: String) {
        prefs(context).edit { putString(KEY_DEV_PORTAL_URL, url.trimEnd('/')) }
    }

    /**
     * Calls POST /api/notification/analyze on the backend.
     * Runs on Dispatchers.IO so it never blocks the UI thread; callers
     * (from a Service or an Activity) just `await` this suspend function.
     */
    suspend fun analyzeNotification(
        context: Context,
        text: String,
        appName: String
    ): Result<AnalysisResult> = withContext(Dispatchers.IO) {
        try {
            val body = JSONObject().apply {
                put("text", text)
                put("appName", appName)
            }.toString().toRequestBody(jsonMediaType)

            val request = Request.Builder()
                .url("${getBackendUrl(context)}/api/notification/analyze")
                .post(body)
                .build()

            client.newCall(request).execute().use { response ->
                val responseBody = response.body?.string().orEmpty()
                if (!response.isSuccessful) {
                    return@withContext Result.failure(
                        IOException("Backend returned HTTP ${response.code}: $responseBody")
                    )
                }
                val json = JSONObject(responseBody)
                Result.success(AnalysisResult.fromJson(json, text, appName))
            }
        } catch (e: Exception) {
            Result.failure(e)
        }
    }

    /** Calls GET /health — used by the Settings screen's "Test connection" button. */
    suspend fun checkHealth(context: Context): Result<String> = withContext(Dispatchers.IO) {
        try {
            val request = Request.Builder()
                .url("${getBackendUrl(context)}/health")
                .get()
                .build()
            client.newCall(request).execute().use { response ->
                val responseBody = response.body?.string().orEmpty()
                if (!response.isSuccessful) {
                    Result.failure(IOException("HTTP ${response.code}"))
                } else {
                    Result.success(responseBody)
                }
            }
        } catch (e: Exception) {
            Result.failure(e)
        }
    }
}
