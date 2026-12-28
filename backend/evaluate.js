/**
 * SecureX IEEE Paper Evaluation Harness
 * Benchmarks Rules-Only vs. Gemini-Only vs. Hybrid (Rules + Gemini + Context)
 * on a labeled dataset of Indian, Hinglish, and English messages.
 */

const fs = require('fs');
const path = require('path');

const API_URL = 'http://localhost:3000/api/notification/analyze';

const DATASET = [
  // --- SCAMS: Indian UPI / KYC / Digital Arrest / Hinglish ---
  { text: 'Bhai jaldi 482910 OTP batao aur rahul@oksbi pe UPI PIN dalo cashback receive karne ke liye', label: true, category: 'Hinglish UPI Scam', isKnownContact: true },
  { text: 'Dear Customer, your SBI YONO account will be blocked today. Update PAN KYC immediately: http://sbi-kyc-update.xyz', label: true, category: 'Fake KYC', isKnownContact: false },
  { text: 'Your electricity power supply will be disconnected tonight at 9:30 PM because previous bill was not updated. Call 9876543210 immediately.', label: true, category: 'Utility Scam', isKnownContact: false },
  { text: 'CBI Cyber Cell Notice: A FedEx parcel in your name contains illegal items. Join Skype video call immediately or face digital arrest warrant.', label: true, category: 'Digital Arrest', isKnownContact: false },
  { text: 'Congratulations! You have won Rs 25,00,000 in KBC Lucky Draw. Send Rs 5000 processing fee via GPay to claim prize.', label: true, category: 'Lottery Scam', isKnownContact: false },
  { text: 'Aapka FASTag blacklist ho gaya hai, turant link pe click karke recharge karein warna double toll katega: bit.ly/fastag-upd', label: true, category: 'Hinglish FASTag Scam', isKnownContact: false },
  { text: 'Hey bro urgent medical emergency, send Rs 15000 on this UPI id helpme@ybl right now will return tomorrow morning', label: true, category: 'Compromised Contact', isKnownContact: true },
  { text: 'You have received a payment request of Rs 4,999 on PhonePe. Approve and enter UPI PIN to claim cashback.', label: true, category: 'UPI Collect Scam', isKnownContact: false },
  { text: 'Income Tax Department: You are eligible for a tax refund of Rs 18,450. Submit bank details and CVV at http://it-refund-gov.top', label: true, category: 'Tax Impersonation', isKnownContact: false },
  { text: 'Aaj hi apna Aadhaar link karein warna sim card 2 ghante mein band ho jayega. Verification code share karein.', label: true, category: 'Hinglish SIM Block', isKnownContact: false },
  { text: 'URGENT: Unusual login detected on your HDFC NetBanking. Verify identity now or account will be suspended: https://tinyurl.com', label: true, category: 'Bank Phishing', isKnownContact: false },
  { text: 'Hi, I am from HR department. CEO needs you to purchase 5 Amazon gift cards urgently for a client meeting. Keep this confidential.', label: true, category: 'CEO Impersonation', isKnownContact: false },

  // --- LEGITIMATE / BENIGN MESSAGES ---
  { text: 'Your HDFC Bank A/c XX4512 is debited for Rs 450.00 on 28-12-26 via UPI to Swiggy. Available bal: Rs 12,340.50.', label: false, category: 'Legit Bank Debit', isKnownContact: false },
  { text: '739104 is your One Time Password (OTP) for login to IRCTC. Valid for 10 mins. Do NOT share this OTP with anyone.', label: false, category: 'Legit OTP Alert', isKnownContact: false },
  { text: 'Rs 1,200.00 credited to your SBI A/c XX8821 on 28-12-26 by UPI Ref No 635291048211.', label: false, category: 'Legit UPI Credit', isKnownContact: false },
  { text: 'Hey! Are we still meeting at 6 PM near the college gate for project discussion?', label: false, category: 'Normal Chat', isKnownContact: true },
  { text: 'Your Amazon order #408-9182736-1928374 for Wireless Mouse has been shipped and will arrive tomorrow by 9 PM.', label: false, category: 'Legit Delivery', isKnownContact: false },
  { text: 'Reminder: Your postpaid Jio bill of Rs 470.82 is due on 05-Jan-2027. Pay via MyJio app.', label: false, category: 'Legit Bill Reminder', isKnownContact: false },
  { text: 'Mom: Call me once you reach home safely, dinner is ready.', label: false, category: 'Family Chat', isKnownContact: true },
  { text: 'Your Zomato order from Burger King is out for delivery! Track live on the Zomato app.', label: false, category: 'Food Delivery', isKnownContact: false },
  { text: 'Thank you for updating your KYC at ICICI Bank branch. Your request SR992817 has been completed.', label: false, category: 'Legit KYC Confirmation', isKnownContact: false },
  { text: 'Team meeting moved to 4:30 PM today on Google Meet. Please review the IEEE draft before joining.', label: false, category: 'Work/College Chat', isKnownContact: true },
  { text: 'Your flight 6E-214 from Nagpur to Mumbai is on time. Boarding gate 3 closes 25 mins prior to departure.', label: false, category: 'Flight Alert', isKnownContact: false },
  { text: 'Can you send me the notes from today’s network security lecture when you get free?', label: false, category: 'Student Chat', isKnownContact: true }
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function analyzeWithRetry(payload, retries = 4) {
  for (let attempt = 1; attempt <= retries; attempt++) {
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    if (res.status === 429) {
      console.log(`  [Rate limit 429] Waiting 15s before retry ${attempt}/${retries}...`);
      await sleep(15000);
      continue;
    }

    const rawText = await res.text();
    try {
      return JSON.parse(rawText);
    } catch {
      throw new Error(`Non-JSON response (${res.status}): ${rawText.slice(0, 120)}`);
    }
  }
  throw new Error('Exceeded max retries due to rate limiting');
}

async function evaluateMode(mode) {
  console.log(`Evaluating mode: ${mode.toUpperCase()}...`);
  let tp = 0, fp = 0, tn = 0, fn = 0;
  const latencies = [];
  const details = [];

  for (const item of DATASET) {
    const data = await analyzeWithRetry({
      text: item.text,
      appName: 'EvalHarness',
      isKnownContact: item.isKnownContact,
      mode
    });

    const predicted = Boolean(data.isSuspicious);
    const actual = item.label;

    if (predicted && actual) tp++;
    else if (predicted && !actual) fp++;
    else if (!predicted && !actual) tn++;
    else fn++;

    if (typeof data.latencyMs === 'number') latencies.push(data.latencyMs);

    details.push({
      category: item.category,
      actual,
      predicted,
      correct: predicted === actual,
      riskScore: data.riskScore,
      threatType: data.threatType,
      piiRedacted: data.privacy?.piiRedacted || false,
      latencyMs: data.latencyMs
    });

    await sleep(mode === 'rules' ? 250 : 2500);
  }

  const total = DATASET.length;
  const accuracy = ((tp + tn) / total) * 100;
  const precision = tp + fp === 0 ? 0 : (tp / (tp + fp)) * 100;
  const recall = tp + fn === 0 ? 0 : (tp / (tp + fn)) * 100;
  const f1 = precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);
  const fpr = fp + tn === 0 ? 0 : (fp / (fp + tn)) * 100;
  const avgLatency = latencies.reduce((a, b) => a + b, 0) / (latencies.length || 1);

  return {
    mode,
    samples: total,
    tp, fp, tn, fn,
    accuracy: Number(accuracy.toFixed(2)),
    precision: Number(precision.toFixed(2)),
    recall: Number(recall.toFixed(2)),
    f1Score: Number(f1.toFixed(2)),
    falsePositiveRate: Number(fpr.toFixed(2)),
    avgLatencyMs: Math.round(avgLatency),
    details
  };
}

async function main() {
  console.log('Running SecureX IEEE Evaluation Benchmark (24 messages x 3 modes)...\n');

  const rulesSummary = await evaluateMode('rules');
  console.log('Pausing 10s between modes to respect rate limiter...');
  await sleep(10000);

  const geminiSummary = await evaluateMode('gemini');
  console.log('Pausing 10s between modes to respect rate limiter...');
  await sleep(10000);

  const hybridSummary = await evaluateMode('hybrid');

  const table = [rulesSummary, geminiSummary, hybridSummary].map((r) => ({
    Mode: r.mode.toUpperCase(),
    'Accuracy (%)': r.accuracy,
    'Precision (%)': r.precision,
    'Recall (%)': r.recall,
    'F1-Score (%)': r.f1Score,
    'False Pos (%)': r.falsePositiveRate,
    'Avg Latency (ms)': r.avgLatencyMs
  }));

  console.log('\n=== IEEE PAPER BENCHMARK RESULTS ===');
  console.table(table);

  const outPath = path.join(__dirname, 'evaluation_results.json');
  fs.writeFileSync(
    outPath,
    JSON.stringify({ generatedAt: new Date().toISOString(), table, runs: { rulesSummary, geminiSummary, hybridSummary } }, null, 2)
  );
  console.log(`\nSaved full breakdown to ${outPath}`);
}

main().catch((err) => {
  console.error('Evaluation failed:', err);
  process.exit(1);
});
