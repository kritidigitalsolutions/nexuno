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
  const [name, intro] = {
    signup: ['sign up', `Use this code to verify your email and create your ${appName} account.`],
    parental_pin: ['Parental PIN', `Use this code to set a new Parental PIN in ${appName}.`],
  }[purpose] ?? ['login', `Use this code to log in to ${appName}.`];
  const subject = `${otp} is your ${appName} ${name} code`;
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

    /** A plain text email, such as a support reply. */
    async sendMessage({ to, subject, text }) {
      await transporter.sendMail({ from: sender, to, subject, text });
    },
  };
}

const INDIAN_MOBILE = /^\+91[6-9]\d{9}$/;

/** The SMS_GH_* settings that are missing or unusable (none → SMS can be sent). */
export function missingSmsSettings({ apiKey, senderId, entityId, templateId, text } = {}) {
  return [
    ['SMS_GH_API_KEY', apiKey],
    ['SMS_GH_SENDER_ID', senderId],
    ['SMS_GH_ENTITY_ID', entityId],
    ['SMS_GH_DLT_TEMPLATE_ID', templateId],
    ['SMS_GH_OTP_TEXT (with {{otp}} in it)', text?.includes('{{otp}}')],
  ]
    .filter(([, value]) => !value)
    .map(([name]) => name);
}

/**
 * Sends mobile OTPs through SMSGatewayHub. `text` is the DLT-approved template with `{{otp}}` in
 * place of the variable; every other character must match the template or the SMS is blocked.
 * Channel 2 (transactional), not OTP: on this account messages on channel OTP stay "Sent" and never arrive.
 * The template and route are for India, so only +91 numbers are accepted.
 * API: https://www.smsgatewayhub.com/free-sms-gateway-developer-api
 */
export function createSmsGatewayHubSender({
  baseUrl = 'https://smsc.co.in',
  apiKey,
  senderId,
  entityId,
  templateId,
  text,
  route,
  channel = '2',
  fetchImpl = fetch,
  logger = console,
}) {
  /** Errors carry the gateway's code and message only, never the API key or the OTP. */
  async function request(path, options) {
    const response = await fetchImpl(`${baseUrl}/api/mt/${path}`, { ...options, signal: AbortSignal.timeout(10_000) });
    const body = await response.json().catch(() => null);
    // Success is "000" on SendSMS and "0" on GetBalance.
    if (!response.ok || !/^0+$/.test(String(body?.ErrorCode ?? ''))) {
      throw new Error(`SMSGatewayHub ${body?.ErrorCode ?? `HTTP ${response.status}`}: ${body?.ErrorMessage ?? 'unexpected answer'}`);
    }
    return body;
  }

  return {
    accepts: destination => INDIAN_MOBILE.test(destination),

    /** Checks the API key without sending an SMS; returns the account's balance. */
    async verify() {
      return (await request(`GetBalance?APIKey=${encodeURIComponent(apiKey)}`)).Balance;
    },

    async send({ destination, otp }) {
      const body = await request('SendSMS', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          Account: {
            APIKey: apiKey,
            SenderId: senderId,
            Channel: channel,
            DCS: '0',
            EntityId: entityId,
            ...(route ? { Route: route } : {}),
          },
          Messages: [
            { Number: destination.replace('+', ''), Text: text.replaceAll('{{otp}}', otp), DLTTemplateId: templateId },
          ],
        }),
      });
      // Accepted, not yet delivered: the delivery report in the panel is found by this JobId.
      logger.info?.(`Mobile OTP accepted by SMSGatewayHub for ******${destination.slice(-4)} (JobId ${body.JobId}).`);
    },
  };
}

/**
 * Routes each OTP to the sender for its channel (`email` or `mobile`). A channel without a sender,
 * or a number its sender does not accept, is reported by `supports`, so the API can answer 503.
 */
export function createOtpRouter({ email = null, mobile = null } = {}) {
  const senders = { email, mobile };
  return {
    supports: (channel, destination) => {
      const sender = senders[channel];
      return Boolean(sender) && (destination === undefined || (sender.accepts?.(destination) ?? true));
    },
    async send(message) {
      const sender = senders[message.channel];
      if (!sender) throw new Error(`No OTP sender for ${message.channel}.`);
      await sender.send(message);
    },
  };
}
