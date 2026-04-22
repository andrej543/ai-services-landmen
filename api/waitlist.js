function escapeHtml(s) {
  if (s == null || s === '') return '';
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

function validatePayload(body) {
  const fullName = String(body.fullName || '').trim();
  const email = normalizeEmail(body.email);
  const phone = String(body.phone || '').trim();
  const companyName = String(body.companyName || '').trim();
  const roleTitle = String(body.roleTitle || '').trim();
  const notes = String(body.notes || '').trim();

  if (!fullName || fullName.length > 200) {
    return { error: 'Please enter your full name.' };
  }
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { error: 'Please enter a valid email address.' };
  }
  if (!phone || phone.length > 40) {
    return { error: 'Please enter a phone number.' };
  }
  if (!companyName || companyName.length > 200) {
    return { error: 'Please enter your company name.' };
  }
  if (!roleTitle || roleTitle.length > 200) {
    return { error: 'Please enter your role or title.' };
  }
  if (notes.length > 2000) {
    return { error: 'Notes are too long.' };
  }

  return {
    data: {
      fullName,
      email,
      phone,
      companyName,
      roleTitle,
      notes: notes || null,
    },
  };
}

async function sendResendEmail({ apiKey, from, to, subject, html }) {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from,
      to: [to],
      subject,
      html,
    }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = json.message || json.error || res.statusText || 'Resend error';
    throw new Error(msg);
  }
  return json;
}

module.exports = async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json');

  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    return res.status(204).end();
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST, OPTIONS');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  let rawBody = req.body;
  if (rawBody === undefined || rawBody === null) {
    return res.status(400).json({ error: 'Missing request body.' });
  }
  if (typeof rawBody === 'string') {
    try {
      rawBody = JSON.parse(rawBody || '{}');
    } catch (_) {
      return res.status(400).json({ error: 'Invalid JSON body.' });
    }
  }

  const parsed = validatePayload(rawBody || {});
  if (parsed.error) {
    return res.status(400).json({ error: parsed.error });
  }

  const resendKey = process.env.RESEND_API_KEY;
  const notifyTo = process.env.NOTIFY_EMAIL || 'andrej@spenatlabs.com';
  const fromEmail =
    process.env.RESEND_FROM_EMAIL || 'Authverta <onboarding@resend.dev>';

  if (!resendKey) {
    console.error('Missing RESEND_API_KEY');
    return res.status(500).json({ error: 'Server configuration error.' });
  }

  const row = parsed.data;
  const html = `
    <h1 style="font-family:Georgia,serif;">New Authverta waitlist signup</h1>
    <p style="font-family:sans-serif;font-size:14px;color:#444;">
      <strong>Time:</strong> ${escapeHtml(new Date().toISOString())}
    </p>
    <table style="font-family:sans-serif;font-size:14px;border-collapse:collapse;max-width:560px;">
      <tr><td style="padding:8px 12px;border:1px solid #ddd;"><strong>Full name</strong></td><td style="padding:8px 12px;border:1px solid #ddd;">${escapeHtml(row.fullName)}</td></tr>
      <tr><td style="padding:8px 12px;border:1px solid #ddd;"><strong>Email</strong></td><td style="padding:8px 12px;border:1px solid #ddd;">${escapeHtml(row.email)}</td></tr>
      <tr><td style="padding:8px 12px;border:1px solid #ddd;"><strong>Phone</strong></td><td style="padding:8px 12px;border:1px solid #ddd;">${escapeHtml(row.phone)}</td></tr>
      <tr><td style="padding:8px 12px;border:1px solid #ddd;"><strong>Company</strong></td><td style="padding:8px 12px;border:1px solid #ddd;">${escapeHtml(row.companyName)}</td></tr>
      <tr><td style="padding:8px 12px;border:1px solid #ddd;"><strong>Role / title</strong></td><td style="padding:8px 12px;border:1px solid #ddd;">${escapeHtml(row.roleTitle)}</td></tr>
      <tr><td style="padding:8px 12px;border:1px solid #ddd;"><strong>Notes</strong></td><td style="padding:8px 12px;border:1px solid #ddd;">${escapeHtml(row.notes) || '—'}</td></tr>
    </table>
  `;

  try {
    await sendResendEmail({
      apiKey: resendKey,
      from: fromEmail,
      to: notifyTo,
      subject: `Authverta waitlist — ${row.companyName}`,
      html,
    });
  } catch (e) {
    console.error('Resend error:', e);
    return res.status(502).json({
      error: 'Could not complete signup right now. Please try again in a moment.',
    });
  }

  return res.status(200).json({ ok: true });
};
