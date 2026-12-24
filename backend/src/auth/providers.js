import nodemailer from 'nodemailer';

/**
 * Development OTP sender: writes the code to the server log instead of sending SMS/email.
 * Never used in production.
 */
export function createConsoleOtpSender(log = console) {
  return {
    async send({ channel, destination, otp, purpose }) {
      (log.info || log.log).call(log, `[dev OTP] ${purpose} code for ${channel} ${destination}: ${otp}`);
    },
  };
}

const escapeHtml = value =>
  String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

/** Subject, intro and plain/HTML bodies of the OTP email. */
export function otpEmailContent({ otp, purpose, expiresInMinutes = 5, appName = 'Nexuno' }) {
  const isSignup = purpose === 'signup';
  const subject = isSignup ? `${otp} is your ${appName} sign up code` : `${otp} is your ${appName} login code`;
  const intro = isSignup
    ? `Use this code to verify your email and create your ${appName} account.`
    : `Use this code to log in to ${appName}, or to reset your password.`;
  const text = [
    `Hi,`,
    '',
    intro,
    '',
    `Your verification code: ${otp}`,
    '',
    `The code expires in ${expiresInMinutes} minutes. Do not share it with anyone.`,
    `If you did not request it, you can ignore this email.`,
    '',
    `— ${appName} Universum`,
  ].join('\n');
  const html = `<!DOCTYPE html>
<html><body style="margin:0;padding:24px;background:#0b1424;font-family:Arial,Helvetica,sans-serif;color:#e8edf5">
  <table role="presentation" width="100%" style="max-width:480px;margin:0 auto;background:#111d33;border-radius:12px;padding:32px">
    <tr><td>
      <h1 style="margin:0 0 8px;font-size:22px;color:#ffffff">${escapeHtml(appName)}</h1>
      <p style="margin:0 0 24px;font-size:15px;line-height:1.5;color:#b8c3d6">${escapeHtml(intro)}</p>
      <p style="margin:0 0 8px;font-size:13px;color:#8a97ad">Your verification code</p>
      <p style="margin:0 0 24px;font-size:36px;letter-spacing:12px;font-weight:bold;color:#f7931e">${escapeHtml(otp)}</p>
      <p style="margin:0 0 8px;font-size:13px;line-height:1.5;color:#8a97ad">The code expires in ${expiresInMinutes} minutes. Do not share it with anyone.</p>
      <p style="margin:0;font-size:13px;line-height:1.5;color:#8a97ad">If you did not request it, you can ignore this email.</p>
    </td></tr>
  </table>
</body></html>`;
  return { subject, text, html };
}

/**
 * Sends email OTPs over SMTP (Gmail by default: smtp.gmail.com:465 with a Google App Password).
 * Credentials come from EMAIL_USER / EMAIL_PASS and are never logged.
 */
export function createSmtpEmailSender({
  host = 'smtp.gmail.com',
  port = 465,
  secure = port === 465,
  user,
  pass,
  from,
  appName = 'Nexuno',
  transport,
}) {
  const transporter =
    transport ??
    nodemailer.createTransport({
      host,
      port,
      secure,
      auth: { user, pass },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    });
  const sender = from || `"${appName}" <${user}>`;

  return {
    /** Checks the SMTP login once (used at start-up to report a wrong app password early). */
    verify: () => transporter.verify(),

    async send({ destination, otp, purpose }) {
      const content = otpEmailContent({ otp, purpose, appName });
      await transporter.sendMail({ from: sender, to: destination, ...content });
    },
  };
}

/**
 * Routes each OTP to the sender for its channel (`email` or `mobile`). A channel without a sender
 * is reported by `supports`, so the API can answer 503 for it.
 */
export function createOtpRouter({ email = null, mobile = null } = {}) {
  const senders = { email, mobile };
  return {
    supports: channel => Boolean(senders[channel]),
    async send(message) {
      const sender = senders[message.channel];
      if (!sender) throw new Error(`No OTP sender for ${message.channel}.`);
      await sender.send(message);
    },
  };
}
