/**
 * Combines rule-engine results + Gemini's AI judgment + contact context
 * into the single response shape the Android app (and Developer Portal) both consume.
 */

function severityFromScore(score) {
  if (score >= 80) return 'Critical';
  if (score >= 55) return 'High';
  if (score >= 30) return 'Medium';
  if (score > 0) return 'Low';
  return 'Low';
}

function computeFinalResult(ruleResult, geminiResult, context = {}) {
  const { isKnownContact = false, mode = 'hybrid' } = context;

  const safeRuleResult = ruleResult || { matches: [], ruleScore: 0 };
  const ruleThreatTypes = [...new Set(safeRuleResult.matches.map((m) => m.threatType))];
  const ruleReasons = safeRuleResult.matches.map((m) => m.reason);
  const matchedIds = safeRuleResult.matches.map((m) => m.id);

  const hasCompromiseIndicator = matchedIds.some((id) =>
    ['suspicious_link', 'otp_request', 'payment_request', 'upi_collect_scam', 'hinglish_urgency_scam'].includes(id)
  );
  const contactCompromiseFlag = Boolean(isKnownContact && hasCompromiseIndicator);
  const contactBonus = contactCompromiseFlag ? 15 : 0;

  // 1. Rules-only mode OR Gemini unavailable/failed
  if (mode === 'rules' || !geminiResult) {
    const score = Math.min(100, safeRuleResult.ruleScore + contactBonus);
    const baseReason =
      ruleReasons.length > 0 ? ruleReasons.join(' ') : 'No clear indicators found.';
    const finalReason = contactCompromiseFlag
      ? `Warning: Even though this sender is in your contacts, their account may be compromised. ${baseReason}`
      : baseReason;

    return {
      isSuspicious: score >= 30,
      threatType: contactCompromiseFlag
        ? 'Compromised Contact'
        : ruleThreatTypes[0] || 'None',
      riskScore: score,
      severity: severityFromScore(score),
      reason: finalReason,
      recommendedAction:
        score >= 30
          ? contactCompromiseFlag
            ? 'Call your contact on a verified phone number before clicking any link or sending money.'
            : 'Avoid clicking links or sharing personal info. Verify independently.'
          : 'No immediate action needed.',
      engine: 'rules-only',
      matchedRules: matchedIds,
      contactCompromiseSuspected: contactCompromiseFlag
    };
  }

  // 2. Gemini-only mode (for IEEE ablation benchmarking)
  if (mode === 'gemini') {
    const aiScore = Math.min(100, Math.max(0, Number(geminiResult.aiRiskScore) || 0));
    return {
      isSuspicious: Boolean(geminiResult.isSuspicious) || aiScore >= 30,
      threatType: geminiResult.threatType || 'None',
      riskScore: aiScore,
      severity: geminiResult.severity || severityFromScore(aiScore),
      reason: geminiResult.reason || 'AI analysis completed.',
      recommendedAction:
        geminiResult.recommendedAction ||
        (aiScore >= 30
          ? 'Avoid clicking links or sharing personal info. Verify independently.'
          : 'No immediate action needed.'),
      engine: 'gemini-only',
      matchedRules: [],
      contactCompromiseSuspected: false
    };
  }

  // 3. Hybrid mode (Rules + Gemini + Contact Context)
  const aiScore = Math.min(100, Math.max(0, Number(geminiResult.aiRiskScore) || 0));
  const blended = Math.round(aiScore * 0.65 + safeRuleResult.ruleScore * 0.35);
  const maxSignal = Math.max(aiScore, safeRuleResult.ruleScore);
  const finalScore = Math.min(100, Math.max(blended, Math.round(maxSignal * 0.85)) + contactBonus);

  const resolvedThreatType = contactCompromiseFlag
    ? 'Compromised Contact'
    : geminiResult.threatType && geminiResult.threatType !== 'None'
      ? geminiResult.threatType
      : ruleThreatTypes[0] || 'None';

  const baseReason =
    geminiResult.reason || ruleReasons.join(' ') || 'No clear indicators found.';
  const finalReason = contactCompromiseFlag
    ? `Warning: This came from a saved contact, but exhibits signs of account takeover. ${baseReason}`
    : baseReason;

  return {
    isSuspicious: Boolean(geminiResult.isSuspicious) || finalScore >= 30,
    threatType: resolvedThreatType,
    riskScore: finalScore,
    severity: severityFromScore(finalScore),
    reason: finalReason,
    recommendedAction: contactCompromiseFlag
      ? 'Call your contact directly to confirm before clicking links or transferring money.'
      : geminiResult.recommendedAction ||
        (finalScore >= 30
          ? 'Avoid clicking links or sharing personal info. Verify independently.'
          : 'No immediate action needed.'),
    engine: 'gemini+rules',
    matchedRules: matchedIds,
    contactCompromiseSuspected: contactCompromiseFlag
  };
}

module.exports = { computeFinalResult, severityFromScore };
