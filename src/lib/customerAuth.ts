import {
  EmailAuthProvider,
  createUserWithEmailAndPassword,
  linkWithCredential,
  sendPasswordResetEmail,
  signInAnonymously,
  signInWithEmailAndPassword,
  updateProfile,
  type User,
} from 'firebase/auth';
import { auth } from './firebase';
import { saveDocSafe } from './firestoreStore';
import type { Language } from './types';

export type CustomerAuthMethod = 'google' | 'phone' | 'email' | 'guest';

const PHONE_EMAIL_DOMAIN = 'phone.rubaiyapharmacy.app';
const BD_DIGIT_MAP: Record<string, string> = {
  '০': '0',
  '১': '1',
  '২': '2',
  '৩': '3',
  '৪': '4',
  '৫': '5',
  '৬': '6',
  '৭': '7',
  '৮': '8',
  '৯': '9',
};

export function bengaliToAsciiDigits(raw: string): string {
  return raw.replace(/[০-৯]/g, (ch) => BD_DIGIT_MAP[ch] ?? ch);
}

/**
 * Normalizes Bangladesh mobile numbers typed with spaces, dashes, +880, 880, or Bengali digits
 * into canonical 11-digit format `01XXXXXXXXX`. Returns null if invalid.
 */
export function normalizeBdPhone(raw: string): string | null {
  const digits = bengaliToAsciiDigits(raw).replace(/\D/g, '');
  let local = digits;
  if (local.startsWith('880') && local.length === 13) {
    local = local.slice(2);
  } else if (local.startsWith('88') && local.length === 13) {
    local = local.slice(2);
  }
  if (/^01[3-9]\d{8}$/.test(local)) {
    return local;
  }
  return null;
}

export function phoneToAuthEmail(normalizedPhone: string): string {
  return `88${normalizedPhone}@${PHONE_EMAIL_DOMAIN}`;
}

export function isPhoneAuthEmail(email?: string | null): boolean {
  return Boolean(email && email.toLowerCase().endsWith(`@${PHONE_EMAIL_DOMAIN}`));
}

export function extractPhoneFromAuthEmail(email?: string | null): string {
  if (!email || !isPhoneAuthEmail(email)) return '';
  const local = email.split('@')[0] || '';
  if (local.startsWith('880') && local.length === 13) return local.slice(2);
  return local;
}

export function detectAuthMethod(user: User | null): CustomerAuthMethod | null {
  if (!user) return null;
  if (user.isAnonymous) return 'guest';
  if (isPhoneAuthEmail(user.email)) return 'phone';
  const hasGoogle = user.providerData?.some((p) => p.providerId === 'google.com');
  if (hasGoogle) return 'google';
  return 'email';
}

export function getFriendlyUserInfo(user: User | null): {
  name: string;
  phone: string;
  email: string;
  contact: string;
  method: CustomerAuthMethod | null;
  isGuest: boolean;
  isPhoneAccount: boolean;
} {
  if (!user) {
    return { name: '', phone: '', email: '', contact: '', method: null, isGuest: false, isPhoneAccount: false };
  }
  const method = detectAuthMethod(user);
  const isGuest = method === 'guest';
  const isPhoneAccount = method === 'phone';
  const phone = isPhoneAccount ? extractPhoneFromAuthEmail(user.email) : user.phoneNumber || '';
  const email = isPhoneAccount ? '' : user.email || '';
  const name = user.displayName || (isPhoneAccount ? phone : email ? email.split('@')[0] : '');
  const contact = isPhoneAccount ? phone : email;
  return { name, phone, email, contact, method, isGuest, isPhoneAccount };
}

async function syncUserProfileDoc(params: {
  uid: string;
  displayName: string;
  email: string;
  phone: string;
}) {
  try {
    await saveDocSafe('users', params.uid, {
      uid: params.uid,
      displayName: params.displayName.slice(0, 120),
      email: params.email.slice(0, 120),
      phone: params.phone.slice(0, 40),
      smsConsent: Boolean(params.phone),
      whatsappConsent: Boolean(params.phone),
      updatedAt: new Date().toISOString(),
    });
  } catch {
    // Non-blocking profile sync; auth session remains valid
  }
}

export async function registerWithPhone(
  name: string,
  rawPhone: string,
  password: string
): Promise<User> {
  const phone = normalizeBdPhone(rawPhone);
  if (!phone) {
    throw new Error('INVALID_BD_PHONE');
  }
  if (password.length < 6) {
    throw new Error('WEAK_PASSWORD_6');
  }
  const cleanName = name.trim() || phone;
  const authEmail = phoneToAuthEmail(phone);
  const cred = await createUserWithEmailAndPassword(auth, authEmail, password);
  await updateProfile(cred.user, { displayName: cleanName }).catch(() => null);
  await syncUserProfileDoc({
    uid: cred.user.uid,
    displayName: cleanName,
    email: '',
    phone,
  });
  return cred.user;
}

export async function loginWithPhone(rawPhone: string, password: string): Promise<User> {
  const phone = normalizeBdPhone(rawPhone);
  if (!phone) {
    throw new Error('INVALID_BD_PHONE');
  }
  if (!password) {
    throw new Error('MISSING_PASSWORD');
  }
  const authEmail = phoneToAuthEmail(phone);
  const cred = await signInWithEmailAndPassword(auth, authEmail, password);
  return cred.user;
}

export async function registerWithEmail(
  name: string,
  rawEmail: string,
  password: string,
  optionalPhone?: string
): Promise<User> {
  const email = rawEmail.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('INVALID_EMAIL');
  }
  if (password.length < 6) {
    throw new Error('WEAK_PASSWORD_6');
  }
  const phone = optionalPhone ? normalizeBdPhone(optionalPhone) || optionalPhone.trim() : '';
  const cleanName = name.trim() || email.split('@')[0];
  const cred = await createUserWithEmailAndPassword(auth, email, password);
  await updateProfile(cred.user, { displayName: cleanName }).catch(() => null);
  await syncUserProfileDoc({
    uid: cred.user.uid,
    displayName: cleanName,
    email,
    phone,
  });
  return cred.user;
}

export async function loginWithEmail(rawEmail: string, password: string): Promise<User> {
  const email = rawEmail.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('INVALID_EMAIL');
  }
  if (!password) {
    throw new Error('MISSING_PASSWORD');
  }
  const cred = await signInWithEmailAndPassword(auth, email, password);
  return cred.user;
}

export async function requestEmailPasswordReset(rawEmail: string): Promise<void> {
  const email = rawEmail.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('INVALID_EMAIL');
  }
  await sendPasswordResetEmail(auth, email);
}

export async function continueAsGuest(): Promise<User> {
  if (auth.currentUser) return auth.currentUser;
  const cred = await signInAnonymously(auth);
  return cred.user;
}

/**
 * Upgrades an active Anonymous Guest session into a permanent Phone+Password or Email+Password
 * account while preserving the exact same UID and past guest orders!
 */
export async function upgradeGuestWithPhone(
  name: string,
  rawPhone: string,
  password: string
): Promise<User> {
  const current = auth.currentUser;
  if (!current || !current.isAnonymous) {
    return registerWithPhone(name, rawPhone, password);
  }
  const phone = normalizeBdPhone(rawPhone);
  if (!phone) throw new Error('INVALID_BD_PHONE');
  if (password.length < 6) throw new Error('WEAK_PASSWORD_6');
  const cleanName = name.trim() || phone;
  const authEmail = phoneToAuthEmail(phone);
  const credential = EmailAuthProvider.credential(authEmail, password);
  const res = await linkWithCredential(current, credential);
  await updateProfile(res.user, { displayName: cleanName }).catch(() => null);
  await syncUserProfileDoc({
    uid: res.user.uid,
    displayName: cleanName,
    email: '',
    phone,
  });
  return res.user;
}

export async function upgradeGuestWithEmail(
  name: string,
  rawEmail: string,
  password: string,
  optionalPhone?: string
): Promise<User> {
  const current = auth.currentUser;
  if (!current || !current.isAnonymous) {
    return registerWithEmail(name, rawEmail, password, optionalPhone);
  }
  const email = rawEmail.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('INVALID_EMAIL');
  if (password.length < 6) throw new Error('WEAK_PASSWORD_6');
  const phone = optionalPhone ? normalizeBdPhone(optionalPhone) || optionalPhone.trim() : '';
  const cleanName = name.trim() || email.split('@')[0];
  const credential = EmailAuthProvider.credential(email, password);
  const res = await linkWithCredential(current, credential);
  await updateProfile(res.user, { displayName: cleanName }).catch(() => null);
  await syncUserProfileDoc({
    uid: res.user.uid,
    displayName: cleanName,
    email,
    phone,
  });
  return res.user;
}

export function formatAuthError(err: unknown, lang: Language): string {
  const msg = err instanceof Error ? err.message : String(err);
  const code = (err as { code?: string } | null)?.code || '';
  const pick = (bn: string, en: string) => (lang === 'bn' ? bn : en);

  if (msg === 'INVALID_BD_PHONE') {
    return pick(
      'সঠিক ১১ সংখ্যার বাংলাদেশি মোবাইল নম্বর দিন (যেমন: 017XXXXXXXX)।',
      'Enter a valid 11-digit Bangladesh mobile number (e.g., 017XXXXXXXX).'
    );
  }
  if (msg === 'INVALID_EMAIL' || code === 'auth/invalid-email') {
    return pick('সঠিক ইমেইল ঠিকানা লিখুন।', 'Please enter a valid email address.');
  }
  if (msg === 'WEAK_PASSWORD_6' || code === 'auth/weak-password') {
    return pick('পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।', 'Password must be at least 6 characters.');
  }
  if (msg === 'MISSING_PASSWORD') {
    return pick('অনুগ্রহ করে পাসওয়ার্ড লিখুন।', 'Please enter your password.');
  }
  if (code === 'auth/email-already-in-use' || code === 'auth/credential-already-in-use') {
    return pick(
      'এই ফোন নম্বর বা ইমেইল দিয়ে আগেই অ্যাকাউন্ট খোলা আছে। লগইন অপশন ব্যবহার করুন।',
      'An account already exists with this phone or email. Please log in instead.'
    );
  }
  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found'
  ) {
    return pick(
      'ফোন নম্বর/ইমেইল অথবা পাসওয়ার্ড সঠিক নয়।',
      'Incorrect phone number/email or password.'
    );
  }
  if (code === 'auth/too-many-requests') {
    return pick(
      'অনেকবার ভুল চেষ্টা হয়েছে। কিছুক্ষণ পর আবার চেষ্টা করুন।',
      'Too many attempts. Please try again in a few minutes.'
    );
  }
  if (code === 'auth/network-request-failed') {
    return pick(
      'ইন্টারনেট সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।',
      'Network error. Please check your internet connection and try again.'
    );
  }
  if (code === 'auth/operation-not-allowed' || code === 'auth/admin-restricted-operation') {
    return pick(
      'এই লগইন পদ্ধতিটি এখনো Firebase Console-এ চালু করা হয়নি। অ্যাডমিনকে Email/Password এবং Anonymous সাইন-ইন চালু করতে বলুন, অথবা এখন Google দিয়ে লগইন করুন।',
      'This sign-in method is not enabled yet in Firebase Console. Please enable Email/Password and Anonymous Sign-in, or use Google Sign-In.'
    );
  }
  return pick(
    'লগইন করা যায়নি। অনুগ্রহ করে তথ্য যাচাই করে আবার চেষ্টা করুন।',
    'Could not sign in. Please check your details and try again.'
  );
}
