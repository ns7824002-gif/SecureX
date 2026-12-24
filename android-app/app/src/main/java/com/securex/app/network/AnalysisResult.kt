package com.securex.app.network

import org.json.JSONArray
import org.json.JSONObject

/**
 * Kotlin mirror of the JSON your backend's POST /api/notification/analyze
 * returns (see backend/src/services/riskScorer.js -> computeFinalResult).
 * Keeping this in one place means only ONE spot needs to change if the
 * backend's response shape ever changes.
 */
data class AnalysisResult(
    val isSuspicious: Boolean,
    val threatType: String,
    val riskScore: Int,
    val severity: String,
    val reason: String,
    val recommendedAction: String,
    val engine: String,
    val matchedRules: List<String> = emptyList(),
    val analyzedApp: String,
    val analyzedAt: String,
    // Kept locally, not from the backend: the raw text we sent, so history
    // entries are self-contained and readable later.
    val sourceText: String
) {
    companion object {
        fun fromJson(json: JSONObject, sourceText: String, appName: String): AnalysisResult {
            val rulesArray = json.optJSONArray("matchedRules")
            val rules = mutableListOf<String>()
            if (rulesArray != null) {
                for (i in 0 until rulesArray.length()) {
                    rules.add(rulesArray.optString(i))
                }
            }
            return AnalysisResult(
                isSuspicious = json.optBoolean("isSuspicious", false),
                threatType = json.optString("threatType", "None"),
                riskScore = json.optInt("riskScore", 0),
                severity = json.optString("severity", "Low"),
                reason = json.optString("reason", ""),
                recommendedAction = json.optString("recommendedAction", ""),
                engine = json.optString("engine", "unknown"),
                matchedRules = rules,
                analyzedApp = json.optString("analyzedApp", appName),
                analyzedAt = json.optString("analyzedAt", ""),
                sourceText = sourceText
            )
        }
    }

    fun toJson(): JSONObject = JSONObject().apply {
        put("isSuspicious", isSuspicious)
        put("threatType", threatType)
        put("riskScore", riskScore)
        put("severity", severity)
        put("reason", reason)
        put("recommendedAction", recommendedAction)
        put("engine", engine)
        put("matchedRules", JSONArray(matchedRules))
        put("analyzedApp", analyzedApp)
        put("analyzedAt", analyzedAt)
        put("sourceText", sourceText)
    }
}
