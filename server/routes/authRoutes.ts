import crypto from 'node:crypto';
import express, { type Request } from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import { users } from '../../src/db/schema.ts';
import { adminAuth } from '../../src/lib/firebase-admin.ts';
import {
  EmailNotConfiguredError,
  generateOtp,
  hashPassword,
  isEmailDeliveryConfigured,
  sendNewSignInAlertEmail,
  sendVerificationCodeEmail,
  signSessionJwt,
  verifyOtpHash,
  verifyPassword,
} from '../auth/localAuth.ts';
import {
  type AuthRequest,
  requireAuth,
  syncFirebaseUserToDatabase,
  toSafeDbUser,
} from '../middleware/auth.ts';

export const authRouter = express.Router();

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Per-IP authentication rate limiter (max 30 requests per 15-minute window)
const authRateWindow = new Map<string, { count: number; resetAt: number }>();
authRouter.use((req, res, next) => {
  if (req.method !== 'POST') return next();
  const key = req.ip || 'unknown';
  const now = Date.now();
  const entry = authRateWindow.get(key);
  if (!entry || entry.resetAt <= now) {
    authRateWindow.set(key, { count: 1, resetAt: now + 15 * 60 * 1000 });
    return next();
  }
  if (entry.count >= 30) {
    return res.status(429).json({
      error: 'Too many authentication attempts. Please wait a few minutes and try again.',
    });
  }
  entry.count += 1;
  return next();
});

function mapMailError(err: unknown): { status: number; message: string } {
  if (err instanceof EmailNotConfiguredError) {
    return { status: 503, message: err.message };
  }
  const msg = err instanceof Error ? err.message : 'Unable to send verification email.';
  return { status: 502, message: msg };
}

function formatSignInMeta(req: Request, signInType: string) {
  const ua = String(req.headers['user-agent'] || 'Web Browser');
  const device = ua.includes('Windows')
    ? 'Chrome on Windows'
    : ua.includes('Mac')
      ? 'Browser on macOS'
      : ua.includes('Android')
        ? 'Browser on Android'
        : 'Web Browser';
  const forwarded = req.headers['x-forwarded-for'];
  const ip =
    typeof forwarded === 'string'
      ? forwarded.split(',')[0].trim()
      : req.ip || 'Unknown';
  const timestamp = new Date().toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  return { signInType, device, ip, timestamp: `${timestamp} IST` };
}

// 0a. Public auth capabilities (no secrets exposed)
authRouter.get('/config', (_req, res) => {
  return res.json({
    emailOtpEnabled: isEmailDeliveryConfigured(),
  });
});

// 0b. Check whether an email exists, has a password set, and whether email OTP is enabled
authRouter.post('/check-email', async (req, res) => {
  try {
    const cleanEmail =
      typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    if (!EMAIL_REGEX.test(cleanEmail)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }

    const [user] = await db
      .select({
        id: users.id,
        passwordHash: users.passwordHash,
        isActive: users.isActive,
      })
      .from(users)
      .where(eq(users.email, cleanEmail))
      .limit(1);

    return res.json({
      exists: Boolean(user),
      hasPassword: Boolean(user?.passwordHash),
      isActive: user ? user.isActive : true,
      emailOtpEnabled: isEmailDeliveryConfigured(),
    });
  } catch (err) {
    console.error('Check email error:', err);
    return res.status(500).json({ error: 'Unable to verify email.' });
  }
});

// 1. Register new account (sends 6-digit email code if SMTP/Resend is configured; otherwise signs in directly)
authRouter.post('/register', async (req, res) => {
  let createdUserId: number | null = null;
  try {
    const { name, email, password } = req.body ?? {};
    const cleanName = typeof name === 'string' ? name.trim() : '';
    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    const cleanPassword = typeof password === 'string' ? password : '';

    if (cleanName.length < 2 || cleanName.length > 80) {
      return res.status(400).json({ error: 'Please enter your full name (2–80 characters).' });
    }
    if (!EMAIL_REGEX.test(cleanEmail)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    if (cleanPassword.length < 6 || cleanPassword.length > 128) {
      return res
        .status(400)
        .json({ error: 'Password must be at least 6 characters long.' });
    }

    const existing = await db
      .select({ id: users.id, passwordHash: users.passwordHash })
      .from(users)
      .where(eq(users.email, cleanEmail))
      .limit(1);

    if (existing.length > 0) {
      return res.status(409).json({
        error: existing[0].passwordHash
          ? 'An account with this email already exists. Please sign in instead.'
          : 'This email is already registered with Google Sign-In. Click "Sign in with Google" to access your account.',
      });
    }

    const passwordHash = hashPassword(cleanPassword);
    const uid = `local_${crypto.randomUUID()}`;

    if (isEmailDeliveryConfigured()) {
      const otp = generateOtp();
      const [inserted] = await db
        .insert(users)
        .values({
          uid,
          email: cleanEmail,
          displayName: cleanName,
          passwordHash,
          emailVerified: false,
          otpHash: otp.hash,
          otpExpiresAt: otp.expiresAt,
          otpPurpose: 'REGISTER',
          otpAttempts: 0,
          role: 'VIEWER',
          zoneAccess: 'ALL',
          isActive: true,
        })
        .returning({ id: users.id });

      createdUserId = inserted.id;
      await sendVerificationCodeEmail(cleanEmail, cleanName, otp.code, 'REGISTER');

      return res.status(201).json({
        step: 'VERIFY_CODE',
        email: cleanEmail,
        message: `Verification code sent to ${cleanEmail}.`,
      });
    }

    const [insertedUser] = await db
      .insert(users)
      .values({
        uid,
        email: cleanEmail,
        displayName: cleanName,
        passwordHash,
        emailVerified: true,
        otpHash: null,
        otpExpiresAt: null,
        otpPurpose: null,
        otpAttempts: 0,
        role: 'VIEWER',
        zoneAccess: 'ALL',
        isActive: true,
        lastLoginAt: new Date(),
      })
      .returning();

    const token = signSessionJwt({
      uid: insertedUser.uid,
      email: insertedUser.email,
      name: insertedUser.displayName,
    });

    return res.status(201).json({
      step: 'AUTHENTICATED',
      token,
      user: toSafeDbUser(insertedUser),
    });
  } catch (err) {
    if (createdUserId !== null) {
      await db.delete(users).where(eq(users.id, createdUserId)).catch(() => {});
    }
    if (err instanceof EmailNotConfiguredError || (err instanceof Error && err.message.includes('Email'))) {
      const mapped = mapMailError(err);
      return res.status(mapped.status).json({ error: mapped.message });
    }
    console.error('Register error:', err);
    return res.status(500).json({ error: 'Registration failed. Please try again.' });
  }
});

// 2. Email + Password Sign-In -> verifies password, then sends 6-digit email OTP if configured or signs in directly
authRouter.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body ?? {};
    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    const cleanPassword = typeof password === 'string' ? password : '';

    if (!EMAIL_REGEX.test(cleanEmail) || !cleanPassword) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.email, cleanEmail))
      .limit(1);

    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    if (!user.passwordHash) {
      return res.status(400).json({
        error: isEmailDeliveryConfigured()
          ? 'This account uses Google Sign-In and has no password yet. Use "Sign in with Google" or click "Forgot password?" to set a password via email code.'
          : 'This account uses Google Sign-In. Click "Sign in with Google" to access your account.',
      });
    }

    if (!verifyPassword(cleanPassword, user.passwordHash)) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    if (!user.isActive) {
      return res
        .status(403)
        .json({ error: 'Account is deactivated. Contact your CRIS Administrator.' });
    }

    if (isEmailDeliveryConfigured()) {
      const otp = generateOtp();
      await db
        .update(users)
        .set({
          otpHash: otp.hash,
          otpExpiresAt: otp.expiresAt,
          otpPurpose: 'LOGIN',
          otpAttempts: 0,
        })
        .where(eq(users.id, user.id));

      try {
        await sendVerificationCodeEmail(user.email, user.displayName, otp.code, 'LOGIN');
      } catch (mailErr) {
        await db
          .update(users)
          .set({ otpHash: null, otpExpiresAt: null, otpPurpose: null, otpAttempts: 0 })
          .where(eq(users.id, user.id));
        const mapped = mapMailError(mailErr);
        return res.status(mapped.status).json({ error: mapped.message });
      }

      return res.json({
        step: 'VERIFY_CODE',
        email: user.email,
        message: `Verification code sent to ${user.email}.`,
      });
    }

    const [updatedUser] = await db
      .update(users)
      .set({ lastLoginAt: new Date() })
      .where(eq(users.id, user.id))
      .returning();

    const token = signSessionJwt({
      uid: updatedUser.uid,
      email: updatedUser.email,
      name: updatedUser.displayName,
    });

    return res.json({
      step: 'AUTHENTICATED',
      token,
      user: toSafeDbUser(updatedUser),
    });
  } catch (err) {
    console.error('Login error:', err);
    return res.status(500).json({ error: 'Sign-in failed. Please try again.' });
  }
});

// 3. Google Sign-In -> verifies Firebase OAuth token, sends email OTP if configured or signs in directly
authRouter.post('/google-challenge', async (req, res) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Google token required.' });
  }
  const firebaseToken = authHeader.slice('Bearer '.length).trim();

  try {
    const decoded = await adminAuth.verifyIdToken(firebaseToken);
    const dbUser = await syncFirebaseUserToDatabase(decoded);

    if (!dbUser.isActive) {
      return res
        .status(403)
        .json({ error: 'Account is deactivated. Contact your CRIS Administrator.' });
    }

    if (isEmailDeliveryConfigured()) {
      const otp = generateOtp();
      await db
        .update(users)
        .set({
          otpHash: otp.hash,
          otpExpiresAt: otp.expiresAt,
          otpPurpose: 'GOOGLE',
          otpAttempts: 0,
        })
        .where(eq(users.id, dbUser.id));

      try {
        await sendVerificationCodeEmail(dbUser.email, dbUser.displayName, otp.code, 'LOGIN');
      } catch (mailErr) {
        await db
          .update(users)
          .set({ otpHash: null, otpExpiresAt: null, otpPurpose: null, otpAttempts: 0 })
          .where(eq(users.id, dbUser.id));
        const mapped = mapMailError(mailErr);
        return res.status(mapped.status).json({ error: mapped.message });
      }

      return res.json({
        step: 'VERIFY_CODE',
        email: dbUser.email,
        message: `Verification code sent to ${dbUser.email}.`,
      });
    }

    const token = signSessionJwt({
      uid: dbUser.uid,
      email: dbUser.email,
      name: dbUser.displayName,
    });

    return res.json({
      step: 'AUTHENTICATED',
      token,
      user: dbUser,
    });
  } catch (err) {
    console.error('Google sign-in error:', err);
    return res.status(401).json({ error: 'Unable to verify Google account.' });
  }
});

// 4. Forgot / Set Password -> sends 6-digit reset OTP to registered email
authRouter.post('/forgot-password', async (req, res) => {
  try {
    const cleanEmail =
      typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    if (!EMAIL_REGEX.test(cleanEmail)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }

    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.email, cleanEmail))
      .limit(1);

    if (!user) {
      return res.status(404).json({
        error: 'No account found with this email address. Please create an account first.',
      });
    }

    if (!user.isActive) {
      return res
        .status(403)
        .json({ error: 'Account is deactivated. Contact your CRIS Administrator.' });
    }

    const otp = generateOtp();
    await db
      .update(users)
      .set({
        otpHash: otp.hash,
        otpExpiresAt: otp.expiresAt,
        otpPurpose: 'RESET',
        otpAttempts: 0,
      })
      .where(eq(users.id, user.id));

    try {
      await sendVerificationCodeEmail(user.email, user.displayName, otp.code, 'RESET');
    } catch (mailErr) {
      await db
        .update(users)
        .set({ otpHash: null, otpExpiresAt: null, otpPurpose: null, otpAttempts: 0 })
        .where(eq(users.id, user.id));
      const mapped = mapMailError(mailErr);
      return res.status(mapped.status).json({ error: mapped.message });
    }

    return res.json({
      step: 'VERIFY_CODE',
      email: user.email,
      message: `Password reset code sent to ${user.email}.`,
    });
  } catch (err) {
    console.error('Forgot password error:', err);
    return res.status(500).json({ error: 'Unable to process password reset request.' });
  }
});

// 5. Reset Password using 6-digit email code -> sets password & signs user in
authRouter.post('/reset-password', async (req, res) => {
  try {
    const { email, code, newPassword } = req.body ?? {};
    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    const cleanCode = typeof code === 'string' ? code.trim() : '';
    const cleanPassword = typeof newPassword === 'string' ? newPassword : '';

    if (!EMAIL_REGEX.test(cleanEmail) || !/^\d{6}$/.test(cleanCode)) {
      return res.status(400).json({ error: 'Enter a valid email and 6-digit code.' });
    }
    if (cleanPassword.length < 6 || cleanPassword.length > 128) {
      return res
        .status(400)
        .json({ error: 'Password must be at least 6 characters long.' });
    }

    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.email, cleanEmail))
      .limit(1);

    if (!user || !user.otpHash || !user.otpExpiresAt || user.otpPurpose !== 'RESET') {
      return res.status(400).json({
        error: 'No active password reset code found. Please request a new reset code.',
      });
    }

    if (!user.isActive) {
      return res.status(403).json({ error: 'Account is deactivated.' });
    }

    if (user.otpExpiresAt.getTime() < Date.now()) {
      await db
        .update(users)
        .set({ otpHash: null, otpExpiresAt: null, otpPurpose: null, otpAttempts: 0 })
        .where(eq(users.id, user.id));
      return res.status(400).json({ error: 'Verification code expired. Request a new code.' });
    }

    if (!verifyOtpHash(cleanCode, user.otpHash)) {
      const nextAttempts = user.otpAttempts + 1;
      if (nextAttempts >= 5) {
        await db
          .update(users)
          .set({ otpHash: null, otpExpiresAt: null, otpPurpose: null, otpAttempts: 0 })
          .where(eq(users.id, user.id));
        return res.status(429).json({
          error: 'Too many incorrect attempts. Please request a new reset code.',
        });
      }
      await db
        .update(users)
        .set({ otpAttempts: nextAttempts })
        .where(eq(users.id, user.id));
      return res.status(401).json({
        error: `Incorrect verification code (${5 - nextAttempts} attempt(s) remaining).`,
      });
    }

    const passwordHash = hashPassword(cleanPassword);
    const [updatedUser] = await db
      .update(users)
      .set({
        passwordHash,
        emailVerified: true,
        otpHash: null,
        otpExpiresAt: null,
        otpPurpose: null,
        otpAttempts: 0,
        lastLoginAt: new Date(),
      })
      .where(eq(users.id, user.id))
      .returning();

    const token = signSessionJwt({
      uid: updatedUser.uid,
      email: updatedUser.email,
      name: updatedUser.displayName,
    });

    void sendNewSignInAlertEmail(updatedUser.email, formatSignInMeta(req, 'Password'));

    return res.json({
      token,
      user: toSafeDbUser(updatedUser),
    });
  } catch (err) {
    console.error('Reset password error:', err);
    return res.status(500).json({ error: 'Unable to reset password.' });
  }
});

// 6. Verify 6-digit code -> issues signed session JWT & sends sign-in alert email
authRouter.post('/verify-code', async (req, res) => {
  try {
    const { email, code } = req.body ?? {};
    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    const cleanCode = typeof code === 'string' ? code.trim() : '';

    if (!EMAIL_REGEX.test(cleanEmail) || !/^\d{6}$/.test(cleanCode)) {
      return res.status(400).json({ error: 'Enter a valid email and 6-digit code.' });
    }

    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.email, cleanEmail))
      .limit(1);

    if (!user || !user.otpHash || !user.otpExpiresAt) {
      return res.status(400).json({
        error: 'No active verification code found. Please sign in or request a new code.',
      });
    }

    if (!user.isActive) {
      return res.status(403).json({ error: 'Account is deactivated.' });
    }

    if (user.otpExpiresAt.getTime() < Date.now()) {
      await db
        .update(users)
        .set({ otpHash: null, otpExpiresAt: null, otpPurpose: null, otpAttempts: 0 })
        .where(eq(users.id, user.id));
      return res
        .status(400)
        .json({ error: 'Verification code expired. Please request a new code.' });
    }

    if (!verifyOtpHash(cleanCode, user.otpHash)) {
      const nextAttempts = user.otpAttempts + 1;
      if (nextAttempts >= 5) {
        await db
          .update(users)
          .set({ otpHash: null, otpExpiresAt: null, otpPurpose: null, otpAttempts: 0 })
          .where(eq(users.id, user.id));
        return res.status(429).json({
          error: 'Too many incorrect attempts. Please sign in again for a new code.',
        });
      }
      await db
        .update(users)
        .set({ otpAttempts: nextAttempts })
        .where(eq(users.id, user.id));
      return res.status(401).json({
        error: `Incorrect verification code (${5 - nextAttempts} attempt(s) remaining).`,
      });
    }

    const [verifiedUser] = await db
      .update(users)
      .set({
        emailVerified: true,
        otpHash: null,
        otpExpiresAt: null,
        otpPurpose: null,
        otpAttempts: 0,
        lastLoginAt: new Date(),
      })
      .where(eq(users.id, user.id))
      .returning();

    const token = signSessionJwt({
      uid: verifiedUser.uid,
      email: verifiedUser.email,
      name: verifiedUser.displayName,
    });

    const signInType =
      user.otpPurpose === 'GOOGLE'
        ? 'Google Sign-In + Email Code'
        : user.otpPurpose === 'REGISTER'
          ? 'New Account + Email Code'
          : 'Password + Email Code';

    void sendNewSignInAlertEmail(verifiedUser.email, formatSignInMeta(req, signInType));

    return res.json({
      token,
      user: toSafeDbUser(verifiedUser),
    });
  } catch (err) {
    console.error('Verify code error:', err);
    return res.status(500).json({ error: 'Code verification failed.' });
  }
});

// 7. Resend 6-digit code for an already-initiated pending login/signup/reset challenge
authRouter.post('/resend-code', async (req, res) => {
  try {
    const cleanEmail =
      typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    if (!EMAIL_REGEX.test(cleanEmail)) {
      return res.status(400).json({ error: 'Valid email is required.' });
    }

    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.email, cleanEmail))
      .limit(1);

    if (!user || !user.otpHash || !user.isActive) {
      return res.status(400).json({
        error: 'No pending verification session. Please enter your credentials again.',
      });
    }

    const otp = generateOtp();
    await db
      .update(users)
      .set({
        otpHash: otp.hash,
        otpExpiresAt: otp.expiresAt,
        otpAttempts: 0,
      })
      .where(eq(users.id, user.id));

    const purpose =
      user.otpPurpose === 'RESET'
        ? 'RESET'
        : user.otpPurpose === 'REGISTER'
          ? 'REGISTER'
          : 'LOGIN';

    try {
      await sendVerificationCodeEmail(user.email, user.displayName, otp.code, purpose);
    } catch (mailErr) {
      const mapped = mapMailError(mailErr);
      return res.status(mapped.status).json({ error: mapped.message });
    }

    return res.json({
      step: 'VERIFY_CODE',
      email: user.email,
      message: `New verification code sent to ${user.email}.`,
    });
  } catch (err) {
    console.error('Resend code error:', err);
    return res.status(500).json({ error: 'Unable to resend verification code.' });
  }
});

// 8. Create or update password for an authenticated account
authRouter.post('/set-password', requireAuth, async (req: AuthRequest, res) => {
  try {
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (password.length < 6 || password.length > 128) {
      return res
        .status(400)
        .json({ error: 'Password must be at least 6 characters long.' });
    }

    const passwordHash = hashPassword(password);
    await db
      .update(users)
      .set({ passwordHash })
      .where(eq(users.id, req.dbUser!.id));

    return res.json({ updated: true });
  } catch (err) {
    console.error('Set password error:', err);
    return res.status(500).json({ error: 'Failed to update password.' });
  }
});
