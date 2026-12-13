// Vercel serverless function: drafts a personalised patient message with Claude.
// Env vars required in Vercel: ANTHROPIC_API_KEY, SUPABASE_URL, SUPABASE_ANON_KEY
const LANGS = { 'Română': 'Romanian', 'Rusă': 'Russian', 'Engleză': 'English', 'Italiană': 'Italian' };

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  // Only logged-in clinic staff may call this (prevents public abuse of the API key)
  const token = (req.headers.authorization || '').replace('Bearer ', '');
  if (!token) return res.status(401).json({ error: 'Unauthorized' });
  try {
    const u = await fetch(process.env.SUPABASE_URL + '/auth/v1/user', {
      headers: { Authorization: 'Bearer ' + token, apikey: process.env.SUPABASE_ANON_KEY }
    });
    if (!u.ok) return res.status(401).json({ error: 'Invalid session' });
  } catch (e) { return res.status(401).json({ error: 'Auth check failed' }); }

  const b = req.body || {};
  const firstName = String(b.firstName || '').slice(0, 60);
  const type = String(b.type || '').slice(0, 120);
  const note = String(b.note || '').slice(0, 300);
  const doctor = String(b.doctor || '').slice(0, 60);
  const language = LANGS[b.language] || 'Romanian';
  const kind = b.kind === 'debt' ? 'debt' : 'reminder';
  const amount = Number(b.amount) || 0;

  const debtPrompt = `Write a short, polite and respectful WhatsApp message from Parodontal Clinic (Chișinău, tel +373 78 766 688) to a patient about an outstanding balance of ${amount} MDL for completed dental treatment.
Language: ${language}
Patient first name: ${firstName}
Rules: 2-4 sentences, courteous, never threatening or accusatory, mention the exact amount, ask the patient to settle it or contact the clinic to agree on a payment arrangement, thank them. No medical details. Output only the message text.`;

  const prompt = kind === 'debt' ? debtPrompt : `Write a short, warm WhatsApp message from Parodontal Clinic (Chișinău, str. Nicolai Zelinski 15/3, tel +373 78 766 688) to a patient.
Language: ${language}
Patient first name: ${firstName}
Reason: ${type}
Context: ${note}
${doctor ? 'Doctor: ' + doctor : ''}
Rules: 2-4 sentences, polite and personal, invite the patient to book a visit by replying or calling. No medical advice, no prices, no diagnoses, no emojis except at most one. Output only the message text.`;

  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': process.env.ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify({
        model: 'claude-haiku-5-5',
        max_tokens: 300,
        messages: [{ role: 'user', content: prompt }]
      })
    });
    const j = await r.json();
    if (!r.ok) return res.status(502).json({ error: (j.error && j.error.message) || 'API error' });
    const text = (j.content || []).map(c => c.text || '').join('').trim();
    return res.status(200).json({ message: text });
  } catch (e) {
    return res.status(500).json({ error: String(e.message || e) });
  }
};
