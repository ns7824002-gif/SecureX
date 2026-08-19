// Combines rule-engine results + Gemini's AI judgment into the single response
// shape the Android app (and Developer Portal) both consume.

function severityFromScore(score) {
  if (score >= 80) return 'Critical';
  if (score >= 55) return 'High';
  if (score >= 30) return 'Medium';
  if (score > 0) return 'Low';
  return 'Low';
}

/**
 * @param {{matches: Array, ruleScore: number}} ruleResult
 * @param {object|null} geminiResult - parsed Gemini JSON, or null if unavailable
 */
function computeFinalResult(ruleResult, geminiResult) {
  const ruleThreatTypes = [...new Set(ruleResult.matches.map((m) => m.threatType))];
  const ruleReasons = ruleResult.matches.map((m) => m.reason);

  // No Gemini available (no key yet, or the call failed) -> rules-only result
  if (!geminiResult) {
    const score = ruleResult.ruleScore;
    return {
      isSuspicious: score >= 30,
      threatType: ruleThreatTypes[0] || 'None',
      riskScore: score,
      severity: severityFromScore(score),
      reason:
        ruleReasons.length > 0
          ? ruleReasons.join(' ')
          : 'No known suspicious patterns detected by rule-based checks.',
      recommendedAction:
        score >= 30
          ? 'Do not click links or share codes. Verify through the official app or website directly.'
          : 'No immediate action needed, but stay cautious with unexpected messages.',
      engine: 'rules-only', // useful for debugging / transparency; shown in Developer Mode
      matchedRules: ruleResult.matches.map((m) => m.id),
    };
  }

  // Blend: weighted average, AI given more weight since it understands context/language better
  const blendedScore = Math.round(
    ruleResult.ruleScore * 0.35 + (geminiResult.aiRiskScore || 0) * 0.65
  );
  const finalScore = Math.max(0, Math.min(100, blendedScore));

  return {
    isSuspicious: geminiResult.isSuspicious || finalScore >= 30,
    threatType: geminiResult.threatType && geminiResult.threatType !== 'None'
      ? geminiResult.threatType
      : ruleThreatTypes[0] || 'None',
    riskScore: finalScore,
    severity: geminiResult.severity || severityFromScore(finalScore),
    reason: geminiResult.reason || ruleReasons.join(' ') || 'No clear indicators found.',
    recommendedAction:
      geminiResult.recommendedAction ||
      (finalScore >= 30
        ? 'Avoid clicking links or sharing personal info. Verify independently.'
        : 'No immediate action needed.'),
    engine: 'gemini+rules',
    matchedRules: ruleResult.matches.map((m) => m.id),
  };
}

module.exports = { computeFinalResult, severityFromScore };
