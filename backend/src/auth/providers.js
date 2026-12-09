/**
 * Development OTP sender: writes the code to the server log instead of sending SMS/email.
 * Never used in production — there, OTP endpoints return 503 until a real sender is wired in.
 */
export function createConsoleOtpSender(log = console) {
  return {
    async send({ channel, destination, otp, purpose }) {
      (log.info || log.log).call(log, `[dev OTP] ${purpose} code for ${channel} ${destination}: ${otp}`);
    },
  };
}
