import { useState } from 'react';
import { Eye, EyeOff, Loader2, Mail, Phone, ShieldCheck, UserCheck } from 'lucide-react';
import {
  bengaliToAsciiDigits,
  continueAsGuest,
  formatAuthError,
  loginWithEmail,
  loginWithPhone,
  registerWithEmail,
  registerWithPhone,
  requestEmailPasswordReset,
  upgradeGuestWithEmail,
  upgradeGuestWithPhone,
} from '../lib/customerAuth';
import { t } from '../lib/i18n';
import type { Language } from '../lib/types';

interface CustomerAuthPanelProps {
  lang: Language;
  /** Shows the "Order as Guest without account" action when true */
  allowGuest?: boolean;
  /** When true, links the current anonymous guest session to a permanent Phone/Email account */
  upgradeMode?: boolean;
  /** Optional prefill values (e.g., from Checkout info or Order confirmation) */
  initialName?: string;
  initialPhone?: string;
  initialEmail?: string;
  /** Pharmacy contact phone shown on phone-password recovery hint */
  supportPhone?: string;
  /** Optional compact visual mode for Checkout drawer/card */
  compact?: boolean;
  onGoogleSignIn?: () => Promise<void> | void;
  onGuestContinue?: () => void;
  onSuccess?: () => void;
}

export function CustomerAuthPanel({
  lang,
  allowGuest = false,
  upgradeMode = false,
  initialName = '',
  initialPhone = '',
  initialEmail = '',
  supportPhone = '',
  compact = false,
  onGoogleSignIn,
  onGuestContinue,
  onSuccess,
}: CustomerAuthPanelProps) {
  const [channel, setChannel] = useState<'phone' | 'email'>('phone');
  const [mode, setMode] = useState<'login' | 'signup'>(upgradeMode ? 'signup' : 'signup');
  const [name, setName] = useState(initialName);
  const [phone, setPhone] = useState(initialPhone);
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState<null | 'submit' | 'google' | 'guest' | 'reset'>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');

    if (mode === 'signup' && password.length < 6) {
      setError(
        t(lang, 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।', 'Password must be at least 6 characters.')
      );
      return;
    }
    if (mode === 'signup' && confirmPassword && password !== confirmPassword) {
      setError(t(lang, 'দুইবার লেখা পাসওয়ার্ড মিলেনি।', 'Passwords do not match.'));
      return;
    }

    setBusy('submit');
    try {
      if (channel === 'phone') {
        if (upgradeMode) {
          await upgradeGuestWithPhone(name, phone, password);
        } else if (mode === 'signup') {
          await registerWithPhone(name, phone, password);
        } else {
          await loginWithPhone(phone, password);
        }
      } else {
        if (upgradeMode) {
          await upgradeGuestWithEmail(name, email, password, phone);
        } else if (mode === 'signup') {
          await registerWithEmail(name, email, password, phone);
        } else {
          await loginWithEmail(email, password);
        }
      }
      setPassword('');
      setConfirmPassword('');
      onSuccess?.();
    } catch (err) {
      setError(formatAuthError(err, lang));
    } finally {
      setBusy(null);
    }
  };

  const handleForgotPassword = async () => {
    setError('');
    setNotice('');
    setBusy('reset');
    try {
      await requestEmailPasswordReset(email);
      setNotice(
        t(
          lang,
          'পাসওয়ার্ড রিসেটের লিংক আপনার ইমেইলে পাঠানো হয়েছে। ইনবক্স বা স্প্যাম ফোল্ডার দেখুন।',
          'A password reset link has been sent to your email. Please check inbox or spam.'
        )
      );
    } catch (err) {
      setError(formatAuthError(err, lang));
    } finally {
      setBusy(null);
    }
  };

  const handleGuestClick = async () => {
    setError('');
    setNotice('');
    setBusy('guest');
    try {
      await continueAsGuest();
      onGuestContinue?.();
      onSuccess?.();
    } catch (err) {
      setError(formatAuthError(err, lang));
    } finally {
      setBusy(null);
    }
  };

  const handleGoogleClick = async () => {
    if (!onGoogleSignIn) return;
    setError('');
    setNotice('');
    setBusy('google');
    try {
      await onGoogleSignIn();
      onSuccess?.();
    } catch (err) {
      setError(formatAuthError(err, lang));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className={compact ? 'space-y-4' : 'bg-white border border-[#D8E3DE] rounded-2xl p-5 sm:p-6 space-y-5'}>
      {!compact && (
        <div>
          <h2 className="text-lg font-bold text-[#0F1F1A]">
            {upgradeMode
              ? t(lang, 'আপনার অর্ডার সংরক্ষণ করতে অ্যাকাউন্ট তৈরি করুন', 'Save Your Orders in an Account')
              : mode === 'signup'
                ? t(lang, 'সহজেই নতুন অ্যাকাউন্ট খুলুন', 'Create Your Account')
                : t(lang, 'অ্যাকাউন্টে লগইন করুন', 'Log In to Your Account')}
          </h2>
          <p className="text-xs sm:text-sm text-[#4C635A] mt-1">
            {upgradeMode
              ? t(
                  lang,
                  'শুধু ফোন নম্বর ও পাসওয়ার্ড দিয়ে স্থায়ী অ্যাকাউন্ট খুলুন—আপনার আগের গেস্ট অর্ডারও এখানে সংরক্ষিত থাকবে।',
                  'Set a phone number or email with a password to keep all your guest orders saved.'
                )
              : t(
                  lang,
                  'শুধু মোবাইল নম্বর ও পাসওয়ার্ড দিয়েই একাউন্ট খোলা যাবে—কোনো ঝামেলা নেই।',
                  'Sign up simply with your mobile number and password, email, or Google.'
                )}
          </p>
        </div>
      )}

      {/* Channel selector: Phone (default) vs Email */}
      <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#F1F5F3] rounded-xl">
        <button
          type="button"
          onClick={() => {
            setChannel('phone');
            setError('');
            setNotice('');
          }}
          className={`flex items-center justify-center gap-1.5 py-2.5 px-3 text-xs sm:text-sm font-semibold rounded-lg transition-all ${
            channel === 'phone'
              ? 'bg-[#0B6E52] text-white shadow-sm'
              : 'text-[#4C635A] hover:text-[#0F1F1A]'
          }`}
        >
          <Phone className="w-4 h-4 shrink-0" />
          <span className="truncate">{t(lang, 'ফোন নম্বর', 'Phone')}</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setChannel('email');
            setError('');
            setNotice('');
          }}
          className={`flex items-center justify-center gap-1.5 py-2.5 px-3 text-xs sm:text-sm font-semibold rounded-lg transition-all ${
            channel === 'email'
              ? 'bg-[#0B6E52] text-white shadow-sm'
              : 'text-[#4C635A] hover:text-[#0F1F1A]'
          }`}
        >
          <Mail className="w-4 h-4 shrink-0" />
          <span className="truncate">{t(lang, 'ইমেইল', 'Email')}</span>
        </button>
      </div>

      {/* Mode toggle: Signup vs Login (hidden in upgradeMode) */}
      {!upgradeMode && (
        <div className="flex items-center justify-center gap-6 border-b border-[#EDF2F0] pb-2 text-sm">
          <button
            type="button"
            onClick={() => {
              setMode('signup');
              setError('');
              setNotice('');
            }}
            className={`pb-1 font-semibold border-b-2 transition-colors ${
              mode === 'signup'
                ? 'text-[#0B6E52] border-[#0B6E52]'
                : 'text-[#6E857C] border-transparent hover:text-[#0F1F1A]'
            }`}
          >
            {t(lang, 'নতুন অ্যাকাউন্ট', 'Create Account')}
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError('');
              setNotice('');
            }}
            className={`pb-1 font-semibold border-b-2 transition-colors ${
              mode === 'login'
                ? 'text-[#0B6E52] border-[#0B6E52]'
                : 'text-[#6E857C] border-transparent hover:text-[#0F1F1A]'
            }`}
          >
            {t(lang, 'লগইন করুন', 'Log In')}
          </button>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-3.5">
        {mode === 'signup' && (
          <div>
            <label className="block text-xs font-semibold text-[#273D35] mb-1">
              {t(lang, 'আপনার নাম', 'Your Name')}
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t(lang, 'যেমন: মো. করিম আহমেদ', 'e.g., Karim Ahmed')}
              autoComplete="name"
              className="w-full px-3.5 py-2.5 text-sm border border-[#D8E3DE] rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-[#0B6E52]"
            />
          </div>
        )}

        {channel === 'phone' ? (
          <div>
            <label className="block text-xs font-semibold text-[#273D35] mb-1">
              {t(lang, 'মোবাইল নম্বর *', 'Mobile Number *')}
            </label>
            <input
              type="tel"
              required
              value={phone}
              onChange={(e) => setPhone(bengaliToAsciiDigits(e.target.value))}
              placeholder="017XXXXXXXX"
              autoComplete="tel"
              inputMode="tel"
              className="w-full px-3.5 py-2.5 text-sm border border-[#D8E3DE] rounded-xl bg-white font-mono focus:outline-none focus:ring-2 focus:ring-[#0B6E52]"
            />
          </div>
        ) : (
          <>
            <div>
              <label className="block text-xs font-semibold text-[#273D35] mb-1">
                {t(lang, 'ইমেইল ঠিকানা *', 'Email Address *')}
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
                autoComplete="email"
                className="w-full px-3.5 py-2.5 text-sm border border-[#D8E3DE] rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-[#0B6E52]"
              />
            </div>
            {mode === 'signup' && (
              <div>
                <label className="block text-xs font-semibold text-[#273D35] mb-1">
                  {t(lang, 'মোবাইল নম্বর (ঐচ্ছিক)', 'Mobile Number (optional)')}
                </label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(bengaliToAsciiDigits(e.target.value))}
                  placeholder="017XXXXXXXX"
                  autoComplete="tel"
                  inputMode="tel"
                  className="w-full px-3.5 py-2.5 text-sm border border-[#D8E3DE] rounded-xl bg-white font-mono focus:outline-none focus:ring-2 focus:ring-[#0B6E52]"
                />
              </div>
            )}
          </>
        )}

        <div>
          <label className="block text-xs font-semibold text-[#273D35] mb-1">
            {mode === 'signup'
              ? t(lang, 'পাসওয়ার্ড সেট করুন (কমপক্ষে ৬ অক্ষর) *', 'Set Password (min 6 chars) *')
              : t(lang, 'পাসওয়ার্ড *', 'Password *')}
          </label>
          <div className="relative">
            <input
              type={showPassword ? 'text' : 'password'}
              required
              minLength={mode === 'signup' ? 6 : 1}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === 'signup' ? t(lang, 'সহজ কিন্তু নিরাপদ পাসওয়ার্ড লিখুন', 'Choose a password') : '••••••'}
              autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
              className="w-full pl-3.5 pr-11 py-2.5 text-sm border border-[#D8E3DE] rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-[#0B6E52]"
            />
            <button
              type="button"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              onClick={() => setShowPassword((v) => !v)}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-[#6E857C] hover:text-[#0F1F1A]"
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {mode === 'signup' && (
          <div>
            <label className="block text-xs font-semibold text-[#273D35] mb-1">
              {t(lang, 'পাসওয়ার্ড আবার লিখুন *', 'Confirm Password *')}
            </label>
            <input
              type={showPassword ? 'text' : 'password'}
              required
              minLength={6}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder={t(lang, 'একই পাসওয়ার্ড আবার লিখুন', 'Re-enter password')}
              autoComplete="new-password"
              className="w-full px-3.5 py-2.5 text-sm border border-[#D8E3DE] rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-[#0B6E52]"
            />
          </div>
        )}

        {mode === 'login' && channel === 'email' && (
          <div className="flex justify-end">
            <button
              type="button"
              disabled={busy !== null}
              onClick={handleForgotPassword}
              className="text-xs font-medium text-[#0B6E52] hover:underline"
            >
              {t(lang, 'পাসওয়ার্ড ভুলে গেছেন?', 'Forgot password?')}
            </button>
          </div>
        )}

        {mode === 'login' && channel === 'phone' && (
          <p className="text-[11px] text-[#6E857C]">
            {t(
              lang,
              `পাসওয়ার্ড ভুলে গেলে ফার্মেসিতে কল বা হোয়াটসঅ্যাপ করুন${supportPhone ? ` (${supportPhone})` : ''} অথবা গেস্ট হিসেবে অর্ডার করুন।`,
              `Forgot password? Contact the pharmacy${supportPhone ? ` (${supportPhone})` : ''} or place a Guest order.`
            )}
          </p>
        )}

        {error && (
          <p className="text-xs sm:text-sm text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-xl p-3">
            {error}
          </p>
        )}

        {notice && (
          <p className="text-xs sm:text-sm text-[#047857] bg-[#ECFDF5] border border-[#A7F3D0] rounded-xl p-3">
            {notice}
          </p>
        )}

        <button
          type="submit"
          disabled={busy !== null}
          className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 text-sm font-bold text-white bg-[#0B6E52] rounded-xl hover:bg-[#095942] active:scale-[0.99] transition-all disabled:opacity-50"
        >
          {busy === 'submit' && <Loader2 className="w-4 h-4 animate-spin" />}
          {upgradeMode
            ? t(lang, 'অ্যাকাউন্ট স্থায়ী করুন', 'Save Permanent Account')
            : mode === 'signup'
              ? channel === 'phone'
                ? t(lang, 'ফোন নম্বর দিয়ে অ্যাকাউন্ট খুলুন', 'Create Account with Phone')
                : t(lang, 'ইমেইল দিয়ে অ্যাকাউন্ট খুলুন', 'Create Account with Email')
              : t(lang, 'লগইন করুন', 'Log In')}
        </button>
      </form>

      {!upgradeMode && (onGoogleSignIn || allowGuest) && (
        <div className="space-y-2.5 pt-2 border-t border-[#EDF2F0]">
          <p className="text-[11px] font-medium text-center text-[#6E857C]">
            {t(lang, 'অথবা অন্যভাবে চালিয়ে যান', 'Or continue another way')}
          </p>

          {allowGuest && (
            <button
              type="button"
              disabled={busy !== null}
              onClick={handleGuestClick}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-[#064030] bg-[#EEF7F3] border border-[#C6E3D7] rounded-xl hover:bg-[#DCF2E9] transition-colors disabled:opacity-50"
            >
              {busy === 'guest' ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserCheck className="w-4 h-4" />}
              {t(lang, 'অ্যাকাউন্ট ছাড়াই গেস্ট হিসেবে অর্ডার করুন', 'Order as Guest (No Account Needed)')}
            </button>
          )}

          {onGoogleSignIn && (
            <button
              type="button"
              disabled={busy !== null}
              onClick={handleGoogleClick}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-[#13221D] bg-white border border-[#D8E3DE] rounded-xl hover:bg-[#F4F7F5] transition-colors disabled:opacity-50"
            >
              {busy === 'google' ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4 text-[#0B6E52]" />}
              {t(lang, 'Google দিয়ে সাইন ইন', 'Continue with Google')}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
