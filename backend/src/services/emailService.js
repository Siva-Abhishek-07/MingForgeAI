function isEmailServiceConfigured() {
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

async function sendOtpEmail(recipientEmail, otp) {
  if (!isEmailServiceConfigured()) {
    throw new Error(
      'Email delivery service is not configured. Set GOOGLE_SCRIPT_URL and GOOGLE_SCRIPT_SECRET on the backend.'
    );
  }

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

module.exports = {
  isEmailServiceConfigured,
  sendOtpEmail,
};
