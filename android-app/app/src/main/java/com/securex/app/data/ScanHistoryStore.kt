package com.securex.app.data

import android.content.Context
import androidx.core.content.edit
import com.securex.app.network.AnalysisResult
import org.json.JSONArray

/**
 * Very small local "database": stores the last N analyzed messages as a JSON
 * array in SharedPreferences, so the history survives app restarts.
 *
 * We deliberately DON'T use a full Room database for a college MVP — this is
 * enough for a scrollable history list, and it's easy to read top-to-bottom.
 * If you need more than a few hundred entries or querying/filtering later,
 * that's the natural place to swap in Room without touching any other file,
 * since everything else only talks to ScanHistoryStore.
 */
object ScanHistoryStore {

    private const val PREFS_NAME = "securex_history"
    private const val KEY_ITEMS = "items"
    private const val MAX_ITEMS = 200

    fun getAll(context: Context): List<AnalysisResult> {
        val raw = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .getString(KEY_ITEMS, "[]") ?: "[]"
        val array = JSONArray(raw)
        val list = mutableListOf<AnalysisResult>()
        for (i in 0 until array.length()) {
            val obj = array.getJSONObject(i)
            val rulesArray = obj.optJSONArray("matchedRules")
            val rules = mutableListOf<String>()
            if (rulesArray != null) {
                for (j in 0 until rulesArray.length()) {
                    rules.add(rulesArray.optString(j))
                }
            }
            list.add(
                AnalysisResult(
                    isSuspicious = obj.optBoolean("isSuspicious"),
                    threatType = obj.optString("threatType"),
                    riskScore = obj.optInt("riskScore"),
                    severity = obj.optString("severity"),
                    reason = obj.optString("reason"),
                    recommendedAction = obj.optString("recommendedAction"),
                    engine = obj.optString("engine"),
                    matchedRules = rules, // absent/malformed in older stored entries -> empty list, safe default
                    analyzedApp = obj.optString("analyzedApp"),
                    analyzedAt = obj.optString("analyzedAt"),
                    sourceText = obj.optString("sourceText")
                )
            )
        }
        // Newest first
        return list.reversed()
    }

    fun add(context: Context, result: AnalysisResult) {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val raw = prefs.getString(KEY_ITEMS, "[]") ?: "[]"
        val array = JSONArray(raw)
        array.put(result.toJson())

        // Trim oldest entries if we've grown past MAX_ITEMS
        val trimmed = if (array.length() > MAX_ITEMS) {
            JSONArray().apply {
                for (i in (array.length() - MAX_ITEMS) until array.length()) {
                    put(array.getJSONObject(i))
                }
            }
        } else array

        prefs.edit { putString(KEY_ITEMS, trimmed.toString()) }
    }

    fun clear(context: Context) {
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit { clear() }
    }
}
