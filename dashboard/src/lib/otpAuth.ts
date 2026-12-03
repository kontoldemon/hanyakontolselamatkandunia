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

export function buildOtpEmailHtml(otp: string): string {
  const digits = otp.replace(/\D/g, "").slice(0, 6).padEnd(6, " ").split("");
  const digitBoxes = digits
    .map(
      (d) =>
        `<td style="padding: 0 4px;"><div class="bg-code-box" style="width: 38px; height: 46px; line-height: 46px; text-align: center; background-color: #ffffff; border: 1px solid #cbd5e1; border-radius: 8px; font-family: monospace; font-size: 22px; font-weight: 700; color: #0f172a;">${d}</div></td>`,
    )
    .join("");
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
          .bg-card { background-color: #0f172a !important; border-color: #1e293b !important; }
          .text-body { color: #cbd5e1 !important; }
          .bg-code-box { background-color: #1e293b !important; border-color: #334155 !important; color: #f8fafc !important; }
          .border-divider { border-top-color: #1e293b !important; }
        }
      </style>
    </head>
    <body>
      <div class="bg-main" style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 36px 20px; background-color: #ffffff; color: #0f172a; border-radius: 16px; border: 1px solid #e2e8f0;">
        <div style="text-align: center; margin-bottom: 24px;">
          <div style="display: inline-block; padding: 10px 14px; background-color: #2563eb; border-radius: 12px; margin-bottom: 14px;">
            <span style="color: #ffffff; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; font-size: 16px; font-weight: 800; letter-spacing: 1px;">CS</span>
          </div>
          <h1 class="text-title" style="margin: 0; font-size: 22px; font-weight: 700; letter-spacing: -0.5px; color: #0f172a;">CloudSentinel</h1>
          <p class="text-sub" style="margin: 6px 0 0 0; font-size: 13px; color: #64748b;">Security Dashboard Verification</p>
        </div>

        <div class="bg-card" style="background-color: #f1f5f9; border: 1px solid #e2e8f0; border-radius: 12px; padding: 24px; text-align: left; margin-bottom: 20px;">
          <p class="text-body" style="margin: 0 0 14px 0; font-size: 15px; font-weight: 600; color: #0f172a;">Code Requested</p>
          <p class="text-sub" style="margin: 0 0 16px 0; font-size: 13px; color: #475569; line-height: 1.5;">Use the verification code below to sign in to your CloudSentinel administrator dashboard.</p>

          <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin: 0 0 18px 0;">
            <tr>${digitBoxes}</tr>
          </table>

          <div>
            <a href="https://cloudsentinel.zis3c.dev/signin" style="display: inline-block; background-color: #0369a1; color: #ffffff; text-decoration: none; font-size: 14px; font-weight: 600; padding: 10px 22px; border-radius: 9999px;">Open Sign-In</a>
          </div>

          <p class="text-sub" style="margin: 18px 0 0 0; font-size: 12px; color: #64748b; text-transform: uppercase; letter-spacing: 0.8px; font-weight: 600;">Code expires in 5 minutes</p>
        </div>

        <div class="border-divider" style="text-align: center; border-top: 1px solid #e2e8f0; padding-top: 20px;">
          <p class="text-sub" style="margin: 0; font-size: 12px; color: #64748b; line-height: 1.5;">If you did not request this authorization code, your dashboard may be under attack.<br/>You can safely ignore this email, but consider rotating your credentials.</p>
        </div>
      </div>
    </body>
    </html>
  `;
}
