const nodemailer = require('nodemailer');

function isSmtpConfigured() {
  return Boolean(
    process.env.SMTP_USER &&
      process.env.SMTP_PASS &&
      !process.env.SMTP_USER.includes('your_sender_gmail') &&
      !process.env.SMTP_PASS.includes('your_google_app_password')
  );
}

function createTransporter() {
  if (!isSmtpConfigured()) {
    throw new Error(
      'Email service is not configured. Please set SMTP_USER and SMTP_PASS in backend environment variables.'
    );
  }

  return nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port: Number(process.env.SMTP_PORT || 465),
    secure: process.env.SMTP_SECURE !== 'false',
    auth: {
      user: process.env.SMTP_USER.trim(),
      pass: process.env.SMTP_PASS.trim(),
    },
  });
}

function buildOtpEmailHtml(otp) {
  return `
  <!DOCTYPE html>
  <html>
    <body style="margin:0;padding:0;background-color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
      <table width="100%" cellpadding="0" cellspacing="0" style="padding:24px 12px;">
        <tr>
          <td align="center">
            <table width="100%" style="max-width:520px;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
              <tr>
                <td style="background:linear-gradient(135deg,#f97316 0%,#9333ea 100%);padding:20px 24px;color:#ffffff;">
                  <div style="font-size:20px;font-weight:700;letter-spacing:-0.3px;">MindForge AI</div>
                  <div style="font-size:12px;opacity:0.9;margin-top:2px;">Learn Smarter. Understand Deeper.</div>
                </td>
              </tr>
              <tr>
                <td style="padding:28px 24px;color:#172033;font-size:15px;line-height:1.6;">
                  <p style="margin:0 0 12px;">Hello Student,</p>
                  <p style="margin:0 0 16px;">Welcome to <strong>MindForge AI</strong>! To complete your registration, please use the verification code below:</p>
                  <div style="margin:24px 0;text-align:center;">
                    <span style="display:inline-block;padding:14px 28px;background:#fff7ed;border:2px solid #f97316;border-radius:10px;font-size:32px;font-weight:800;letter-spacing:8px;color:#ea580c;">
                      ${otp}
                    </span>
                  </div>
                  <p style="margin:0 0 12px;color:#475569;font-size:13px;">This code expires in <strong>5 minutes</strong>.</p>
                  <p style="margin:0 0 20px;color:#64748b;font-size:13px;">If you did not request this verification, please ignore this email.</p>
                  <p style="margin:0;font-weight:600;color:#172033;">Happy Learning!<br/>Team MindForge AI<br/><span style="color:#9333ea;">StudySync</span></p>
                </td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
    </body>
  </html>`;
}

async function sendOtpEmail(toEmail, otp) {
  const transporter = createTransporter();
  const from = process.env.EMAIL_FROM || `MindForge AI <${process.env.SMTP_USER}>`;

  const info = await transporter.sendMail({
    from,
    to: toEmail,
    subject: 'Verify Your MindForge AI Account',
    text: `Hello Student,\n\nWelcome to MindForge AI!\nYour verification code is: ${otp}\nThis code expires in 5 minutes.\n\nHappy Learning!\nTeam MindForge AI (StudySync)`,
    html: buildOtpEmailHtml(otp),
  });

  return info;
}

module.exports = {
  isSmtpConfigured,
  sendOtpEmail,
};
