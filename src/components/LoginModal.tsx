import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Eye, EyeOff, KeyRound, Mail, ShieldCheck, X } from 'lucide-react';
import { AuthChallengeResponse, apiClient } from '../lib/apiClient.ts';

interface LoginModalProps {
  isOpen: boolean;
  initialMode?: 'signin' | 'signup';
  onClose: () => void;
  onPasswordLogin: (email: string, password: string) => Promise<AuthChallengeResponse>;
  onRegisterAccount: (
    name: string,
    email: string,
    password: string
  ) => Promise<AuthChallengeResponse>;
  onGoogleSignIn: () => Promise<AuthChallengeResponse>;
  onVerifyCode: (email: string, code: string) => Promise<void>;
  onResendCode: (email: string) => Promise<AuthChallengeResponse>;
  onResetPasswordComplete: (email: string, code: string, newPassword: string) => Promise<void>;
  isLoading: boolean;
  error: string | null;
  onClearError: () => void;
}

type ModalStep = 'EMAIL_OR_SIGNUP' | 'PASSWORD' | 'CODE' | 'RESET_PASSWORD';

export function LoginModal({
  isOpen,
  initialMode = 'signin',
  onClose,
  onPasswordLogin,
  onRegisterAccount,
  onGoogleSignIn,
  onVerifyCode,
  onResendCode,
  onResetPasswordComplete,
  isLoading,
  error,
  onClearError,
}: LoginModalProps) {
  const [mode, setMode] = useState<'signin' | 'signup'>(initialMode);
  const [step, setStep] = useState<ModalStep>('EMAIL_OR_SIGNUP');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [otpDigits, setOtpDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [challengeEmail, setChallengeEmail] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const [localBusy, setLocalBusy] = useState(false);
  const [resendTimer, setResendTimer] = useState(0);
  const [noPasswordNotice, setNoPasswordNotice] = useState(false);
  const [emailOtpEnabled, setEmailOtpEnabled] = useState(false);

  const wasOpenRef = useRef(false);
  const otpRefs = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      setMode(initialMode);
      setStep('EMAIL_OR_SIGNUP');
      setOtpDigits(['', '', '', '', '', '']);
      setChallengeEmail('');
      setLocalError(null);
      setShowPassword(false);
      setNoPasswordNotice(false);
      setResendTimer(0);
      onClearError();
      apiClient
        .getAuthConfig()
        .then((cfg) => setEmailOtpEnabled(Boolean(cfg.emailOtpEnabled)))
        .catch(() => {});
    }
    wasOpenRef.current = isOpen;
  }, [isOpen, initialMode, onClearError]);

  useEffect(() => {
    if (resendTimer <= 0) return;
    const t = setTimeout(() => setResendTimer((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [resendTimer]);

  if (!isOpen) return null;

  const busy = isLoading || localBusy;
  const activeError = localError || error;
  const otpCode = otpDigits.join('');

  const focusOtpBox = (index: number) => {
    setTimeout(() => {
      otpRefs.current[index]?.focus();
      otpRefs.current[index]?.select();
    }, 10);
  };

  const enterOtpStep = (targetEmail: string, nextStep: 'CODE' | 'RESET_PASSWORD') => {
    setChallengeEmail(targetEmail);
    setOtpDigits(['', '', '', '', '', '']);
    setResendTimer(30);
    setStep(nextStep);
    focusOtpBox(0);
  };

  const handleOtpDigitChange = (index: number, raw: string) => {
    const cleaned = raw.replace(/\D/g, '');
    if (!cleaned) {
      const copy = [...otpDigits];
      copy[index] = '';
      setOtpDigits(copy);
      return;
    }

    if (cleaned.length > 1) {
      const chars = cleaned.slice(0, 6).split('');
      const next = ['', '', '', '', '', ''];
      for (let i = 0; i < 6; i++) {
        next[i] = chars[i] ?? '';
      }
      setOtpDigits(next);
      focusOtpBox(Math.min(chars.length, 5));
      return;
    }

    const copy = [...otpDigits];
    copy[index] = cleaned;
    setOtpDigits(copy);
    if (index < 5) {
      focusOtpBox(index + 1);
    }
  };

  const handleOtpKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !otpDigits[index] && index > 0) {
      const copy = [...otpDigits];
      copy[index - 1] = '';
      setOtpDigits(copy);
      focusOtpBox(index - 1);
    } else if (e.key === 'ArrowLeft' && index > 0) {
      focusOtpBox(index - 1);
    } else if (e.key === 'ArrowRight' && index < 5) {
      focusOtpBox(index + 1);
    }
  };

  const handleOtpPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (!pasted) return;
    e.preventDefault();
    const next = ['', '', '', '', '', ''];
    for (let i = 0; i < pasted.length; i++) {
      next[i] = pasted[i];
    }
    setOtpDigits(next);
    focusOtpBox(Math.min(pasted.length, 5));
  };

  const handleEmailContinue = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setNoPasswordNotice(false);
    onClearError();

    const cleanEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setLocalError('Please enter a valid email address.');
      return;
    }

    if (mode === 'signup') {
      if (name.trim().length < 2) {
        setLocalError('Please enter your full name (at least 2 characters).');
        return;
      }
      if (password.length < 6) {
        setLocalError('Password must be at least 6 characters long.');
        return;
      }
      try {
        const res = await onRegisterAccount(name.trim(), cleanEmail, password);
        if (res.step === 'VERIFY_CODE') {
          enterOtpStep(res.email, 'CODE');
        }
      } catch (err: unknown) {
        setLocalError(err instanceof Error ? err.message : 'Unable to create account.');
      }
      return;
    }

    // Sign-In step 1: check email status
    setLocalBusy(true);
    try {
      const status = await apiClient.checkEmail(cleanEmail);
      setEmailOtpEnabled(Boolean(status.emailOtpEnabled));
      if (!status.exists) {
        setLocalError('No account found for this email. Switch to Create Account to register.');
        return;
      }
      if (!status.isActive) {
        setLocalError('This account is deactivated. Contact your CRIS Administrator.');
        return;
      }
      if (!status.hasPassword) {
        setNoPasswordNotice(true);
        return;
      }
      setPassword('');
      setStep('PASSWORD');
    } catch (err: unknown) {
      setLocalError(err instanceof Error ? err.message : 'Unable to verify email.');
    } finally {
      setLocalBusy(false);
    }
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    onClearError();
    if (!password) {
      setLocalError('Please enter your password.');
      return;
    }
    try {
      const res = await onPasswordLogin(email.trim().toLowerCase(), password);
      if (res.step === 'VERIFY_CODE') {
        enterOtpStep(res.email, 'CODE');
      }
    } catch (err: unknown) {
      setLocalError(err instanceof Error ? err.message : 'Invalid email or password.');
    }
  };

  const handleStartForgotPassword = async () => {
    const cleanEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setLocalError('Enter your email address first.');
      return;
    }
    setLocalError(null);
    onClearError();
    setLocalBusy(true);
    try {
      const res = await apiClient.forgotPassword(cleanEmail);
      if (res.step === 'VERIFY_CODE') {
        setNewPassword('');
        enterOtpStep(res.email, 'RESET_PASSWORD');
      }
    } catch (err: unknown) {
      setLocalError(err instanceof Error ? err.message : 'Unable to send reset code.');
    } finally {
      setLocalBusy(false);
    }
  };

  const handleResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    onClearError();
    if (otpCode.length !== 6) {
      setLocalError('Enter the 6-digit verification code sent to your email.');
      return;
    }
    if (newPassword.length < 6) {
      setLocalError('Password must be at least 6 characters long.');
      return;
    }
    setLocalBusy(true);
    try {
      await onResetPasswordComplete(challengeEmail || email.trim().toLowerCase(), otpCode, newPassword);
    } catch (err: unknown) {
      setLocalError(err instanceof Error ? err.message : 'Unable to update password.');
    } finally {
      setLocalBusy(false);
    }
  };

  const handleGoogleClick = async () => {
    setLocalError(null);
    setNoPasswordNotice(false);
    onClearError();
    try {
      const res = await onGoogleSignIn();
      if (res.step === 'VERIFY_CODE') {
        setEmail(res.email);
        enterOtpStep(res.email, 'CODE');
      }
    } catch (err: unknown) {
      setLocalError(err instanceof Error ? err.message : 'Google Sign-In failed.');
    }
  };

  const handleVerifyCodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    onClearError();
    const targetEmail = challengeEmail || email.trim().toLowerCase();
    if (otpCode.length !== 6) {
      setLocalError('Please enter all 6 digits of your verification code.');
      return;
    }
    try {
      await onVerifyCode(targetEmail, otpCode);
    } catch (err: unknown) {
      setLocalError(err instanceof Error ? err.message : 'Invalid verification code.');
    }
  };

  const handleResend = async () => {
    const targetEmail = challengeEmail || email.trim().toLowerCase();
    if (!targetEmail || resendTimer > 0) return;
    setLocalError(null);
    onClearError();
    try {
      if (step === 'RESET_PASSWORD') {
        await apiClient.forgotPassword(targetEmail);
      } else {
        await onResendCode(targetEmail);
      }
      setResendTimer(30);
      setOtpDigits(['', '', '', '', '', '']);
      focusOtpBox(0);
    } catch (err: unknown) {
      setLocalError(err instanceof Error ? err.message : 'Unable to resend code.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0b1f3a]/65 p-4 backdrop-blur-xs">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between bg-[#0b1f3a] px-6 py-4 text-white border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-white">
              {step === 'CODE' || step === 'RESET_PASSWORD' ? (
                <Mail className="h-4 w-4" />
              ) : (
                <KeyRound className="h-4 w-4" />
              )}
            </div>
            <div>
              <h2 className="text-base font-semibold tracking-tight">
                {step === 'CODE'
                  ? 'Check your email'
                  : step === 'RESET_PASSWORD'
                    ? 'Set new password'
                    : step === 'PASSWORD'
                      ? 'Enter your password'
                      : mode === 'signup'
                        ? 'Create CRIS Account'
                        : 'Continue to CRIS Land GIS'}
              </h2>
              <p className="text-[11px] text-slate-300">
                CRIS · Railway Land GIS
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer"
            aria-label="Close sign in dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          {step === 'EMAIL_OR_SIGNUP' && (
            <>
              {/* Sign In / Create Account Switcher */}
              <div className="grid grid-cols-2 rounded-lg border border-slate-200 bg-slate-100 p-1 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => {
                    setMode('signin');
                    setLocalError(null);
                    setNoPasswordNotice(false);
                    onClearError();
                  }}
                  className={`rounded-md py-1.5 transition-colors cursor-pointer ${
                    mode === 'signin'
                      ? 'bg-white text-[#0b1f3a] shadow-2xs'
                      : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('signup');
                    setLocalError(null);
                    setNoPasswordNotice(false);
                    onClearError();
                  }}
                  className={`rounded-md py-1.5 transition-colors cursor-pointer ${
                    mode === 'signup'
                      ? 'bg-white text-[#0b1f3a] shadow-2xs'
                      : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  Create Account
                </button>
              </div>

              {activeError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                  {activeError}
                </div>
              )}

              {noPasswordNotice && (
                <div className="rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-3 text-xs text-slate-700 space-y-2">
                  <p>
                    This email is registered with Google Sign-In. Click{' '}
                    <strong>Sign in with Google</strong> below to open your workspace.
                  </p>
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleGoogleClick}
                      className="rounded-md bg-[#0b1f3a] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#173563] cursor-pointer"
                    >
                      Sign in with Google now
                    </button>
                    {emailOtpEnabled && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleStartForgotPassword}
                        className="font-semibold text-blue-700 hover:underline cursor-pointer"
                      >
                        Or set a password via email code →
                      </button>
                    )}
                  </div>
                </div>
              )}

              <form noValidate onSubmit={handleEmailContinue} className="space-y-3 text-xs">
                {mode === 'signup' && (
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      Full Name
                    </label>
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Enter your name"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                    />
                  </div>
                )}

                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Email address
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@example.com"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                  />
                </div>

                {mode === 'signup' && (
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      Password
                    </label>
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Create a password (min 6 characters)"
                        className="w-full rounded-lg border border-slate-300 bg-white pl-3 pr-9 py-2 text-xs text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        {showPassword ? (
                          <EyeOff className="h-3.5 w-3.5" />
                        ) : (
                          <Eye className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full rounded-lg bg-[#0b1f3a] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#173563] disabled:opacity-60 cursor-pointer"
                >
                  {busy
                    ? 'Please wait...'
                    : mode === 'signup'
                      ? 'Create Account'
                      : 'Continue'}
                </button>
              </form>

              <div className="relative flex items-center py-1">
                <div className="flex-grow border-t border-slate-200" />
                <span className="mx-3 shrink text-[11px] text-slate-400">or</span>
                <div className="flex-grow border-t border-slate-200" />
              </div>

              <button
                type="button"
                disabled={busy}
                onClick={handleGoogleClick}
                className="flex w-full items-center justify-center gap-3 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
              >
                <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-8.97z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
                  />
                </svg>
                <span>
                  {mode === 'signup' ? 'Continue with Google' : 'Sign in with Google'}
                </span>
              </button>

              <div className="flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
                <ShieldCheck className="h-3.5 w-3.5 text-blue-700 shrink-0 mt-0.5" />
                <span>
                  {emailOtpEnabled
                    ? 'Two-step security: a 6-digit verification code is sent to your email address every time you sign in or register.'
                    : 'Protected with encrypted password hashing, Google OAuth, and signed session tokens.'}
                </span>
              </div>
            </>
          )}

          {step === 'PASSWORD' && (
            <form noValidate onSubmit={handlePasswordSubmit} className="space-y-4 text-xs">
              <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                <span className="font-mono text-slate-700 truncate">{email}</span>
                <button
                  type="button"
                  onClick={() => {
                    setStep('EMAIL_OR_SIGNUP');
                    setLocalError(null);
                    onClearError();
                  }}
                  className="text-[11px] font-semibold text-blue-700 hover:underline ml-2 shrink-0 cursor-pointer"
                >
                  Change
                </button>
              </div>

              {activeError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                  {activeError}
                </div>
              )}

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-medium text-slate-700">Password</label>
                  {emailOtpEnabled && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleStartForgotPassword}
                      className="text-[11px] font-semibold text-blue-700 hover:underline cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    autoFocus
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full rounded-lg border border-slate-300 bg-white pl-3 pr-9 py-2.5 text-xs text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff className="h-3.5 w-3.5" />
                    ) : (
                      <Eye className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={busy || !password}
                className="w-full rounded-lg bg-[#0b1f3a] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#173563] disabled:opacity-60 cursor-pointer"
              >
                {busy ? 'Signing in...' : 'Sign In'}
              </button>

              <button
                type="button"
                onClick={() => {
                  setStep('EMAIL_OR_SIGNUP');
                  setLocalError(null);
                  onClearError();
                }}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                <ArrowLeft className="h-3 w-3" />
                <span>Back</span>
              </button>
            </form>
          )}

          {step === 'CODE' && (
            <form noValidate onSubmit={handleVerifyCodeSubmit} className="space-y-4 text-xs">
              <div className="space-y-1">
                <p className="text-slate-600 leading-relaxed">
                  Enter the 6-digit verification code sent to{' '}
                  <strong className="font-mono text-[#0b1f3a]">
                    {challengeEmail || email}
                  </strong>
                  . Check your email app inbox or spam folder.
                </p>
              </div>

              {activeError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                  {activeError}
                </div>
              )}

              {/* 6 Individual OTP Digit Boxes */}
              <div className="flex items-center justify-between gap-2 pt-1">
                {otpDigits.map((digit, idx) => (
                  <input
                    key={idx}
                    ref={(el) => {
                      otpRefs.current[idx] = el;
                    }}
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={digit}
                    aria-label={`Verification digit ${idx + 1}`}
                    onChange={(e) => handleOtpDigitChange(idx, e.target.value)}
                    onKeyDown={(e) => handleOtpKeyDown(idx, e)}
                    onPaste={handleOtpPaste}
                    className="h-12 w-full rounded-lg border border-slate-300 bg-slate-50 text-center font-mono text-lg font-semibold text-[#0b1f3a] outline-none transition-all focus:border-blue-600 focus:bg-white focus:ring-2 focus:ring-blue-600/20"
                  />
                ))}
              </div>

              <div className="flex items-center justify-between text-[11px] text-slate-500">
                <span>Didn&apos;t receive a code?</span>
                <button
                  type="button"
                  disabled={busy || resendTimer > 0}
                  onClick={handleResend}
                  className={`font-semibold ${
                    resendTimer > 0
                      ? 'text-slate-400 cursor-default'
                      : 'text-blue-700 hover:underline cursor-pointer'
                  }`}
                >
                  {resendTimer > 0 ? `Resend (${resendTimer}s)` : 'Resend code'}
                </button>
              </div>

              <button
                type="submit"
                disabled={busy || otpCode.length !== 6}
                className="w-full rounded-lg bg-[#0b1f3a] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#173563] disabled:opacity-60 cursor-pointer"
              >
                {busy ? 'Verifying...' : 'Continue'}
              </button>

              <div className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3 text-[11px] text-slate-600">
                <ShieldCheck className="h-4 w-4 text-blue-700 shrink-0 mt-0.5" />
                <span>
                  You&apos;re signing in from a new device. Verification is required to protect your railway land workspace.
                </span>
              </div>

              <button
                type="button"
                onClick={() => {
                  setStep('EMAIL_OR_SIGNUP');
                  setOtpDigits(['', '', '', '', '', '']);
                  setLocalError(null);
                  onClearError();
                }}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                <ArrowLeft className="h-3 w-3" />
                <span>Use a different account</span>
              </button>
            </form>
          )}

          {step === 'RESET_PASSWORD' && (
            <form noValidate onSubmit={handleResetSubmit} className="space-y-4 text-xs">
              <p className="text-slate-600 leading-relaxed">
                Enter the 6-digit code sent to{' '}
                <strong className="font-mono text-[#0b1f3a]">
                  {challengeEmail || email}
                </strong>{' '}
                and choose a new password.
              </p>

              {activeError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                  {activeError}
                </div>
              )}

              <div>
                <label className="block font-medium text-slate-700 mb-1.5">
                  6-Digit Email Code
                </label>
                <div className="flex items-center justify-between gap-2">
                  {otpDigits.map((digit, idx) => (
                    <input
                      key={idx}
                      ref={(el) => {
                        otpRefs.current[idx] = el;
                      }}
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={digit}
                      aria-label={`Reset digit ${idx + 1}`}
                      onChange={(e) => handleOtpDigitChange(idx, e.target.value)}
                      onKeyDown={(e) => handleOtpKeyDown(idx, e)}
                      onPaste={handleOtpPaste}
                      className="h-11 w-full rounded-lg border border-slate-300 bg-slate-50 text-center font-mono text-base font-semibold text-[#0b1f3a] outline-none transition-all focus:border-blue-600 focus:bg-white focus:ring-2 focus:ring-blue-600/20"
                    />
                  ))}
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  New Password
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Enter new password (min 6 characters)"
                    className="w-full rounded-lg border border-slate-300 bg-white pl-3 pr-9 py-2 text-xs text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff className="h-3.5 w-3.5" />
                    ) : (
                      <Eye className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between text-[11px] text-slate-500">
                <button
                  type="button"
                  onClick={() => {
                    setStep('EMAIL_OR_SIGNUP');
                    setLocalError(null);
                    onClearError();
                  }}
                  className="inline-flex items-center gap-1 font-medium text-slate-500 hover:text-slate-900 cursor-pointer"
                >
                  <ArrowLeft className="h-3 w-3" />
                  <span>Back</span>
                </button>
                <button
                  type="button"
                  disabled={busy || resendTimer > 0}
                  onClick={handleResend}
                  className={`font-semibold ${
                    resendTimer > 0
                      ? 'text-slate-400 cursor-default'
                      : 'text-blue-700 hover:underline cursor-pointer'
                  }`}
                >
                  {resendTimer > 0 ? `Resend (${resendTimer}s)` : 'Resend code'}
                </button>
              </div>

              <button
                type="submit"
                disabled={busy || otpCode.length !== 6 || newPassword.length < 6}
                className="w-full rounded-lg bg-[#0b1f3a] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#173563] disabled:opacity-60 cursor-pointer"
              >
                {busy ? 'Updating password...' : 'Save Password & Sign In'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
