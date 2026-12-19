function isBrevoConfigured() {
  const key = process.env.BREVO_API_KEY;
  const sender = process.env.BREVO_SENDER_EMAIL;
  return Boolean(key && sender && !key.includes('your_brevo_api_key'));
}

function isAppsScriptConfigured() {
  const url = process.env.GOOGLE_SCRIPT_URL;
  const secret = process.env.GOOGLE_SCRIPT_SECRET;
  return Boolean(
    url &&
      secret &&
      url.startsWith('https://') &&
      !url.includes('your_google_script_url') &&
      !secret.includes('your_google_script_secret')
  );
}

function isEmailServiceConfigured() {
  return isBrevoConfigured() || isAppsScriptConfigured();
}

function buildOtpEmailHtml(otp) {
  return `
  <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:520px;margin:auto;padding:24px;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;">
    <h2 style="color:#f97316;margin-top:0;">MindForge AI</h2>
    <p style="color:#172033;">Hello Student,</p>
    <p style="color:#172033;">Welcome to <strong>MindForge AI</strong>! Your verification code is:</p>
    <div style="margin:24px 0;text-align:center;">
      <span style="display:inline-block;padding:12px 24px;background:#fff7ed;border:2px solid #f97316;border-radius:10px;font-size:28px;font-weight:800;letter-spacing:6px;color:#ea580c;">
        ${otp}
      </span>
    </div>
    <p style="color:#475569;font-size:13px;">This code expires in <strong>5 minutes</strong>.</p>
    <p style="color:#64748b;font-size:12px;">If you did not request this verification, please ignore this email.</p>
    <p style="color:#172033;"><strong>Happy Learning!</strong><br/>Team MindForge AI (StudySync)</p>
  </div>`;
}

async function sendViaBrevo(recipientEmail, otp) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);

  try {
    const response = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'api-key': process.env.BREVO_API_KEY.trim(),
      },
      signal: controller.signal,
      body: JSON.stringify({
        sender: {
          name: process.env.BREVO_SENDER_NAME || 'MindForge AI',
          email: process.env.BREVO_SENDER_EMAIL.trim(),
        },
        to: [{ email: recipientEmail }],
        subject: 'MindForge AI - Your Verification Code',
        textContent: `Hello Student,\n\nYour MindForge AI verification code is: ${otp}\n\nThis code expires in 5 minutes.\n\nTeam MindForge AI (StudySync)`,
        htmlContent: buildOtpEmailHtml(otp),
      }),
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data?.message || `Brevo email delivery failed with status ${response.status}.`);
    }
    return data;
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new Error('Email delivery request timed out. Please try again.');
    }
    throw err;
  } finally {
    clearTimeout(timeout);
  }
}

async function sendViaAppsScript(recipientEmail, otp) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);

  try {
    const response = await fetch(process.env.GOOGLE_SCRIPT_URL.trim(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      redirect: 'follow',
      signal: controller.signal,
      body: JSON.stringify({
        secret: process.env.GOOGLE_SCRIPT_SECRET.trim(),
        email: recipientEmail,
        otp,
      }),
    });

    const rawText = await response.text();
    let data = null;
    try {
      data = JSON.parse(rawText);
    } catch {
      throw new Error('Invalid response received from email delivery service.');
    }

    if (response.status === 401 || response.status === 403 || data?.error === 'Unauthorized') {
      throw new Error('Email delivery service rejected the request (unauthorized).');
    }

    if (!response.ok) {
      throw new Error(data?.error || data?.message || `Email delivery failed with status ${response.status}.`);
    }

    const confirmed =
      data?.success === true ||
      data?.ok === true ||
      data?.status === 'success' ||
      data?.status === 'ok';

    if (!confirmed) {
      const msg = data?.error || data?.message || 'Email delivery was not confirmed by the mail service.';
      if (/quota|limit/i.test(msg)) {
        throw new Error('Daily email quota exhausted. Please try again later.');
      }
      throw new Error(msg);
    }

    return data;
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new Error('Email delivery request timed out. Please try again.');
    }
    throw err;
  } finally {
    clearTimeout(timeout);
  }
}

async function sendOtpEmail(recipientEmail, otp) {
  if (isBrevoConfigured()) {
    return sendViaBrevo(recipientEmail, otp);
  }
  if (isAppsScriptConfigured()) {
    return sendViaAppsScript(recipientEmail, otp);
  }
  if (process.env.NODE_ENV !== 'production') {
    console.log(`[LOCAL DEV OTP] ${recipientEmail} -> ${otp}`);
    return { devMode: true, devOtp: otp };
  }
  throw new Error(
    'Email delivery service is not configured. Set BREVO_API_KEY + BREVO_SENDER_EMAIL (or GOOGLE_SCRIPT_URL + GOOGLE_SCRIPT_SECRET) on the backend.'
  );
}

module.exports = {
  isEmailServiceConfigured,
  sendOtpEmail,
};
