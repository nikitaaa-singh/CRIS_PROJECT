import crypto from 'node:crypto';
import nodemailer from 'nodemailer';

const FALLBACK_JWT_SECRET = crypto.randomBytes(32).toString('hex');

function getJwtSecret(): string {
  return process.env.JWT_SECRET?.trim() || FALLBACK_JWT_SECRET;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;

  const expectedBuf = Buffer.from(keyHex, 'hex');
  const actualBuf = crypto.scryptSync(password, salt, 64);
  if (expectedBuf.length !== actualBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

export function generateOtp(): {
  code: string;
  hash: string;
  expiresAt: Date;
} {
  const code = String(crypto.randomInt(100000, 1000000));
  const hash = crypto.createHash('sha256').update(code).digest('hex');
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
  return { code, hash, expiresAt };
}

export function verifyOtpHash(code: string, expectedHash: string): boolean {
  const cleanCode = code.trim();
  if (!/^\d{6}$/.test(cleanCode)) return false;
  const actualBuf = Buffer.from(
    crypto.createHash('sha256').update(cleanCode).digest('hex'),
    'hex'
  );
  const expectedBuf = Buffer.from(expectedHash, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

export interface SessionJwtPayload {
  uid: string;
  email: string;
  name: string;
  iat: number;
  exp: number;
}

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
}

function base64UrlDecode(input: string): Buffer {
  const normalized = input.replaceAll('-', '+').replaceAll('_', '/');
  const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  return Buffer.from(normalized + pad, 'base64');
}

export function signSessionJwt(user: {
  uid: string;
  email: string;
  name: string;
}): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = base64UrlEncode(
    JSON.stringify({
      uid: user.uid,
      email: user.email,
      name: user.name,
      iat: nowSec,
      exp: nowSec + 12 * 60 * 60,
    } satisfies SessionJwtPayload)
  );
  const sig = base64UrlEncode(
    crypto
      .createHmac('sha256', getJwtSecret())
      .update(`${header}.${payload}`)
      .digest()
  );
  return `${header}.${payload}.${sig}`;
}

export function verifySessionJwt(token: string): SessionJwtPayload | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, payload, sig] = parts;

  const expectedSig = base64UrlEncode(
    crypto
      .createHmac('sha256', getJwtSecret())
      .update(`${header}.${payload}`)
      .digest()
  );
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const decoded = JSON.parse(base64UrlDecode(payload).toString('utf8')) as SessionJwtPayload;
    if (!decoded.uid || !decoded.email || typeof decoded.exp !== 'number') {
      return null;
    }
    if (decoded.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

export class EmailNotConfiguredError extends Error {
  constructor(
    message = 'Email delivery is not configured yet. Add SMTP_USER & SMTP_PASS (Gmail App Password) or RESEND_API_KEY in AI Studio Secrets so verification codes can be sent to your email app.'
  ) {
    super(message);
    this.name = 'EmailNotConfiguredError';
  }
}

export function isEmailDeliveryConfigured(): boolean {
  const resendKey = process.env.RESEND_API_KEY?.trim();
  const smtpUser = process.env.SMTP_USER?.trim();
  const smtpPass = process.env.SMTP_PASS?.trim();
  return Boolean(resendKey || (smtpUser && smtpPass));
}

async function dispatchEmail(payload: {
  toEmail: string;
  subject: string;
  text: string;
  html: string;
}): Promise<void> {
  const resendKey = process.env.RESEND_API_KEY?.trim();
  const smtpUser = process.env.SMTP_USER?.trim();
  const smtpPass = process.env.SMTP_PASS?.trim();
  const smtpHost = process.env.SMTP_HOST?.trim() || 'smtp.gmail.com';
  const smtpPort = Number(process.env.SMTP_PORT?.trim() || '465');

  if (resendKey) {
    const fromEmail =
      process.env.EMAIL_FROM?.trim() || 'CRIS Land GIS <onboarding@resend.dev>';
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [payload.toEmail],
        subject: payload.subject,
        text: payload.text,
        html: payload.html,
      }),
    });
    if (res.ok) return;
    const errText = await res.text().catch(() => '');
    throw new Error(
      `Email service rejected request (${res.status}): ${errText || 'Check RESEND_API_KEY and EMAIL_FROM.'}`
    );
  }

  if (smtpUser && smtpPass) {
    const fromEmail =
      process.env.SMTP_FROM?.trim() || `CRIS Land GIS <${smtpUser}>`;
    const transporter = nodemailer.createTransport({
      host: smtpHost,
      port: smtpPort,
      secure: smtpPort === 465,
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000,
      auth: {
        user: smtpUser,
        pass: smtpPass,
      },
    });

    await transporter.sendMail({
      from: fromEmail,
      to: payload.toEmail,
      subject: payload.subject,
      text: payload.text,
      html: payload.html,
    });
    return;
  }

  throw new EmailNotConfiguredError();
}

export async function sendVerificationCodeEmail(
  toEmail: string,
  displayName: string,
  code: string,
  purpose: 'LOGIN' | 'REGISTER' | 'RESET' = 'LOGIN'
): Promise<void> {
  const subject =
    purpose === 'RESET'
      ? `CRIS Land GIS Password Reset Code: ${code}`
      : `CRIS Land GIS Verification Code: ${code}`;

  const text = [
    `Hello ${displayName},`,
    '',
    purpose === 'RESET'
      ? `Your password reset verification code for CRIS Land GIS is: ${code}`
      : `Your verification code for CRIS Land GIS is: ${code}`,
    '',
    'To keep your account secure, please enter this 6-digit code in the verification prompt.',
    'This code expires in 10 minutes. Do not share it with anyone.',
  ].join('\n');

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; color: #0f172a; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px;">
      <div style="font-size: 13px; font-weight: 700; color: #0b1f3a; letter-spacing: 0.02em; margin-bottom: 12px;">
        CRIS · Railway Land GIS
      </div>
      <h2 style="font-size: 20px; font-weight: 600; margin: 0 0 12px 0; color: #0b1f3a;">
        ${purpose === 'RESET' ? 'Password reset verification code' : 'Verification code'}
      </h2>
      <p style="font-size: 14px; line-height: 1.5; color: #475569; margin: 0 0 20px 0;">
        Hello ${displayName.replace(/[<>&"]/g, '')}, use the 6-digit verification code below to continue to CRIS Land GIS:
      </p>
      <div style="background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 16px; text-align: center; font-family: monospace; font-size: 28px; font-weight: 700; letter-spacing: 0.28em; color: #0b1f3a; margin-bottom: 20px;">
        ${code}
      </div>
      <p style="font-size: 12px; line-height: 1.5; color: #64748b; margin: 0;">
        This code expires in 10 minutes. If you did not request this code, you can safely ignore this email.
      </p>
    </div>
  `;

  await dispatchEmail({ toEmail, subject, text, html });
}

export async function sendNewSignInAlertEmail(
  toEmail: string,
  details: { signInType: string; device: string; ip: string; timestamp: string }
): Promise<void> {
  if (!isEmailDeliveryConfigured()) return;

  const esc = (v: string) => v.replace(/[<>&"]/g, '');
  const subject = 'New sign in to your CRIS Land GIS account';
  const text = [
    'CRIS Land GIS',
    '',
    'New sign in to your account',
    'A new session just signed in to your CRIS Land GIS account.',
    `Sign in type: ${details.signInType}`,
    `Device: ${details.device}`,
    `IP: ${details.ip}`,
    `Time: ${details.timestamp}`,
  ].join('\n');

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; color: #0f172a; background: #ffffff;">
      <div style="font-size: 14px; font-weight: 700; color: #0b1f3a; margin-bottom: 18px;">
        CRIS Land GIS
      </div>
      <h2 style="font-size: 20px; font-weight: 700; margin: 0 0 10px 0; color: #0f172a;">
        New sign in to your account
      </h2>
      <p style="font-size: 13px; line-height: 1.55; color: #475569; margin: 0 0 18px 0;">
        A new device just signed in to your CRIS Land GIS account. If you don&apos;t recognize this device, please reset your password immediately from the sign-in dialog.
      </p>
      <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 14px 16px; font-size: 13px;">
        <table style="width: 100%; border-collapse: collapse;">
          <tr><td style="padding: 3px 0; color: #64748b; width: 110px;">Sign in type:</td><td style="padding: 3px 0; font-weight: 600; color: #0f172a;">${esc(details.signInType)}</td></tr>
          <tr><td style="padding: 3px 0; color: #64748b;">Device:</td><td style="padding: 3px 0; font-weight: 600; color: #0f172a;">${esc(details.device)}</td></tr>
          <tr><td style="padding: 3px 0; color: #64748b;">IP:</td><td style="padding: 3px 0; font-weight: 600; color: #0f172a;">${esc(details.ip)}</td></tr>
          <tr><td style="padding: 3px 0; color: #64748b;">Time:</td><td style="padding: 3px 0; font-weight: 600; color: #0f172a;">${esc(details.timestamp)}</td></tr>
        </table>
      </div>
    </div>
  `;

  await dispatchEmail({ toEmail, subject, text, html }).catch((err) => {
    console.warn('Sign-in alert email failed:', err);
  });
}

