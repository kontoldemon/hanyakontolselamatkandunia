import crypto from "crypto";

export const OTP_HASH_COOKIE = "cloudsentinel_otp_hash";

export function parseCookieFailures(value?: string): number {
  if (!value) {
    return 0;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 0;
}

export function hasOtpSecret(): boolean {
  return Boolean(process.env.OTP_SECRET?.trim()) || process.env.NODE_ENV !== "production";
}

export function computeOtpHash(otp: string): string {
  const otpSecret = process.env.OTP_SECRET?.trim()
    || (process.env.NODE_ENV !== "production" ? "dev-otp-secret" : "");
  if (!otpSecret) {
    throw new Error("OTP_SECRET is not configured");
  }
  return crypto.createHmac("sha256", otpSecret).update(otp).digest("hex");
}

export function buildOtpEmailText(otp: string): string {
  return [
    "CloudSentinel Security Dashboard Verification",
    "",
    `Your verification code is: ${otp}`,
    "",
    "This code expires in 5 minutes and can only be used once.",
    "If you did not request this code, you can safely ignore this email.",
  ].join("\n");
}

export function buildOtpEmailHtml(otp: string): string {
  const digits = otp.replace(/\D/g, "").slice(0, 6).padEnd(6, " ").split("");
  const digitBoxes = digits
    .map(
      (d) =>
        `<td style="padding: 0 4px;"><div class="bg-code-box text-code" style="width: 38px; height: 46px; line-height: 46px; text-align: center; background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 22px; font-weight: 700; color: #0f172a;">${d}</div></td>`,
    )
    .join("");
  const sentTime = new Date().toISOString().slice(11, 19) + " UTC";
  return `
    <!DOCTYPE html>
    <html>
    <head>
      <meta name="color-scheme" content="light dark">
      <meta name="supported-color-schemes" content="light dark">
      <style>
        @media (prefers-color-scheme: dark) {
          .bg-main { background-color: #050505 !important; color: #f1f5f9 !important; border-color: #1e293b !important; }
          .text-title { color: #ffffff !important; }
          .text-sub { color: #94a3b8 !important; }
          .text-body { color: #cbd5e1 !important; }
          .bg-code-box { background-color: #1e293b !important; border-color: #334155 !important; }
          .text-code { color: #f8fafc !important; }
          .border-divider { border-top-color: #1e293b !important; }
        }
      </style>
    </head>
    <body>
      <div class="bg-main" style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 400px; margin: 16px auto; padding: 24px; background-color: #ffffff; color: #0f172a; border-radius: 14px; border: 1px solid #e2e8f0;">
        <div style="text-align: center; margin-bottom: 18px;">
          <img src="https://cloudsentinel.zis3c.dev/shield-logo.png" width="36" height="36" alt="CloudSentinel" style="display: block; margin: 0 auto 10px auto; border-radius: 9px;" />
          <h1 class="text-title" style="margin: 0; font-size: 17px; font-weight: 700; letter-spacing: -0.3px; color: #0f172a;">CloudSentinel</h1>
        </div>

        <p class="text-sub" style="margin: 0 0 14px 0; font-size: 13px; color: #475569; line-height: 1.5; text-align: center;">Use this verification code to sign in:</p>

        <table role="presentation" cellspacing="0" cellpadding="0" border="0" align="center" style="margin: 0 auto 16px auto;">
          <tr>${digitBoxes}</tr>
        </table>

        <p class="text-sub" style="margin: 0; font-size: 11px; color: #64748b; line-height: 1.5; text-align: center;">Expires in 5 minutes · Issued ${sentTime}</p>
      </div>
    </body>
    </html>
  `;
}
