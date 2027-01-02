import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  Copy,
  ExternalLink,
  MessageCircle,
  MessageSquareText,
  QrCode,
  Smartphone,
  X,
} from 'lucide-react';
import { t } from '../lib/i18n';
import {
  buildInternationalSmsUrl,
  buildSmsUrl,
  buildWhatsAppUrl,
} from '../lib/mediaUtils';
import { GOOGLE_MESSAGES_WEB_URL, estimateSmsSegments } from '../lib/messageTemplates';
import type { Language } from '../lib/types';

interface ManualMessageActionsProps {
  lang: Language;
  phone: string;
  /** Default/active preview text used when channel-specific message is omitted */
  message: string;
  /** Short, economical text sent via SMS App & Google Messages Web */
  smsMessage?: string;
  /** Rich, detailed, beautifully formatted text sent via WhatsApp */
  whatsappMessage?: string;
  compact?: boolean;
  showHint?: boolean;
  onAction?: (
    channel: 'whatsapp' | 'sms',
    method: 'wa_web' | 'sms_app' | 'google_messages_web' | 'qr_sms' | 'copy',
    sentBody: string
  ) => void;
}

export function ManualMessageActions({
  lang,
  phone,
  message,
  smsMessage,
  whatsappMessage,
  compact = false,
  showHint = true,
  onAction,
}: ManualMessageActionsProps) {
  const [copiedState, setCopiedState] = useState<'none' | 'msg' | 'gmsg' | 'smsapp'>('none');
  const [phoneCopied, setPhoneCopied] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState('');

  const trimmedPhone = phone.trim();
  const effectiveSmsMsg = (smsMessage ?? message).trim();
  const effectiveWaMsg = (whatsappMessage ?? message).trim();
  const activeCopyMsg = message.trim() || effectiveWaMsg || effectiveSmsMsg;

  const waUrl = effectiveWaMsg ? buildWhatsAppUrl(trimmedPhone, effectiveWaMsg) : null;
  const smsUrl = effectiveSmsMsg ? buildSmsUrl(trimmedPhone, effectiveSmsMsg) : null;
  const qrSmsUrl = effectiveSmsMsg ? buildInternationalSmsUrl(trimmedPhone, effectiveSmsMsg) : null;
  const smsInfo = estimateSmsSegments(effectiveSmsMsg);

  useEffect(() => {
    if (!showQr || !qrSmsUrl) {
      setQrDataUrl('');
      return;
    }
    let active = true;
    QRCode.toDataURL(qrSmsUrl, { width: 196, margin: 1 })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [showQr, qrSmsUrl]);

  const copyText = async (text: string): Promise<boolean> => {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        return true;
      } catch {
        return false;
      }
    }
  };

  const handleCopyOnly = async () => {
    if (!activeCopyMsg) return;
    const ok = await copyText(activeCopyMsg);
    if (ok) {
      setCopiedState('msg');
      onAction?.('sms', 'copy', activeCopyMsg);
      window.setTimeout(() => setCopiedState('none'), 2500);
    }
  };

  const handleCopyPhone = async () => {
    if (!trimmedPhone) return;
    const ok = await copyText(trimmedPhone);
    if (ok) {
      setPhoneCopied(true);
      window.setTimeout(() => setPhoneCopied(false), 2200);
    }
  };

  const handleGoogleMessagesWeb = async () => {
    if (effectiveSmsMsg) {
      await copyText(effectiveSmsMsg);
      setCopiedState('gmsg');
      onAction?.('sms', 'google_messages_web', effectiveSmsMsg);
      window.setTimeout(() => setCopiedState('none'), 9000);
    }
  };

  const handleSmsAppClick = () => {
    if (effectiveSmsMsg) {
      // Also keep SMS text in clipboard in case Windows Phone Link omits ?body=
      void copyText(effectiveSmsMsg);
      setCopiedState('smsapp');
      onAction?.('sms', 'sms_app', effectiveSmsMsg);
      window.setTimeout(() => setCopiedState('none'), 4000);
    }
  };

  const pad = compact ? 'py-2 px-2.5 text-[11px]' : 'py-2.5 px-3 text-xs';

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        {/* WhatsApp Web / App (100% Auto-filled number + message) */}
        {waUrl ? (
          <a
            href={waUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => onAction?.('whatsapp', 'wa_web', effectiveWaMsg)}
            className={`inline-flex items-center justify-center gap-1.5 font-semibold text-white bg-[#15803D] rounded-lg hover:bg-[#166534] transition-colors ${pad}`}
          >
            <MessageCircle className="w-4 h-4 shrink-0" />
            <span className="truncate">{t(lang, 'WhatsApp (অটো)', 'WhatsApp (Auto)')}</span>
          </a>
        ) : (
          <button
            type="button"
            disabled
            className={`inline-flex items-center justify-center gap-1.5 font-semibold bg-[#EEF2F0] text-[#7D948B] rounded-lg cursor-not-allowed ${pad}`}
          >
            <MessageCircle className="w-4 h-4 shrink-0" />
            <span className="truncate">{t(lang, 'WhatsApp (অটো)', 'WhatsApp (Auto)')}</span>
          </button>
        )}

        {/* Native SMS / Phone Link App (Pre-fills number + short SMS & copies backup) */}
        {smsUrl ? (
          <a
            href={smsUrl}
            onClick={handleSmsAppClick}
            className={`inline-flex items-center justify-center gap-1.5 font-semibold text-white bg-[#0B6E52] rounded-lg hover:bg-[#095942] transition-colors ${pad}`}
            title={t(
              lang,
              'ফোন বা উইন্ডোজ Phone Link অ্যাপে নাম্বার ও মেসেজসহ খুলবে',
              'Opens phone SMS app or Windows Phone Link with number & text pre-filled'
            )}
          >
            <Smartphone className="w-4 h-4 shrink-0" />
            <span className="truncate">
              {t(lang, `SMS অ্যাপ (${smsInfo.segments || 1})`, `SMS App (${smsInfo.segments || 1})`)}
            </span>
          </a>
        ) : (
          <button
            type="button"
            disabled
            className={`inline-flex items-center justify-center gap-1.5 font-semibold bg-[#EEF2F0] text-[#7D948B] rounded-lg cursor-not-allowed ${pad}`}
          >
            <Smartphone className="w-4 h-4 shrink-0" />
            <span className="truncate">{t(lang, 'SMS অ্যাপ', 'SMS App')}</span>
          </button>
        )}

        {/* Phone Camera QR (100% Auto-fills Number + Message in Phone's Google Messages!) */}
        <button
          type="button"
          disabled={!qrSmsUrl}
          onClick={() => {
            const next = !showQr;
            setShowQr(next);
            if (next && effectiveSmsMsg) {
              onAction?.('sms', 'qr_sms', effectiveSmsMsg);
            }
          }}
          className={`inline-flex items-center justify-center gap-1.5 font-semibold rounded-lg border transition-colors disabled:opacity-40 ${pad} ${
            showQr
              ? 'bg-[#064030] text-white border-[#064030]'
              : 'bg-[#FEF8EC] text-[#9A5B00] border-[#F3DCAB] hover:bg-[#FDF0D5]'
          }`}
          title={t(
            lang,
            'পিসি থেকে ফোনের ক্যামেরা দিয়ে স্ক্যান করলে Google Messages অটো-ফিল হয়ে খুলবে',
            'Scan with Android camera from PC to auto-fill number & text in Google Messages'
          )}
        >
          <QrCode className="w-4 h-4 shrink-0" />
          <span className="truncate">{t(lang, 'ফোন QR (অটো SMS)', 'Phone QR (Auto)')}</span>
        </button>

        {/* Google Messages Web (PC Browser: auto-copies short SMS + opens Web) */}
        <a
          href={GOOGLE_MESSAGES_WEB_URL}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => {
            void handleGoogleMessagesWeb();
          }}
          className={`inline-flex items-center justify-center gap-1.5 font-semibold text-[#1D4ED8] bg-[#EFF6FF] border border-[#BFDBFE] rounded-lg hover:bg-[#DBEAFE] transition-colors ${pad}`}
          title={t(
            lang,
            'সংক্ষিপ্ত SMS অটো-কপি করে Google Messages Web খুলবে',
            'Auto-copies short SMS and opens Google Messages Web'
          )}
        >
          <MessageSquareText className="w-4 h-4 shrink-0" />
          <span className="truncate">
            {copiedState === 'gmsg'
              ? t(lang, 'কপি হয়েছে! Ctrl+V', 'Copied! Ctrl+V')
              : t(lang, 'Google Messages Web', 'Messages Web')}
          </span>
          <ExternalLink className="w-3 h-3 shrink-0 opacity-75" />
        </a>

        {/* Copy Phone Number (1-click helper for PC Google Messages Web) */}
        <button
          type="button"
          disabled={!trimmedPhone}
          onClick={() => void handleCopyPhone()}
          className={`inline-flex items-center justify-center gap-1.5 font-semibold text-[#273D35] bg-white border border-[#C9D6D0] rounded-lg hover:bg-[#F4F7F5] transition-colors disabled:opacity-40 ${pad}`}
        >
          {phoneCopied ? (
            <>
              <Check className="w-4 h-4 text-[#0B6E52] shrink-0" />
              <span className="truncate">{t(lang, 'নাম্বার কপি ✓', 'Copied # ✓')}</span>
            </>
          ) : (
            <>
              <Copy className="w-4 h-4 shrink-0" />
              <span className="truncate">{t(lang, 'নাম্বার কপি', 'Copy Phone')}</span>
            </>
          )}
        </button>

        {/* Copy Active Message Text */}
        <button
          type="button"
          disabled={!activeCopyMsg}
          onClick={() => void handleCopyOnly()}
          className={`inline-flex items-center justify-center gap-1.5 font-semibold text-[#273D35] bg-white border border-[#C9D6D0] rounded-lg hover:bg-[#F4F7F5] transition-colors disabled:opacity-40 ${pad}`}
        >
          {copiedState === 'msg' ? (
            <>
              <Check className="w-4 h-4 text-[#0B6E52] shrink-0" />
              <span>{t(lang, 'কপি সম্পন্ন', 'Copied!')}</span>
            </>
          ) : (
            <>
              <Copy className="w-4 h-4 shrink-0" />
              <span>{t(lang, 'মেসেজ কপি', 'Copy Text')}</span>
            </>
          )}
        </button>
      </div>

      {/* Instant Phone Camera QR Auto-SMS Panel */}
      {showQr && qrDataUrl && (
        <div className="p-3 bg-[#FEF8EC] border border-[#F3DCAB] rounded-xl flex flex-col sm:flex-row items-center gap-3">
          <img
            src={qrDataUrl}
            alt="SMS QR Code"
            className="w-32 h-32 rounded-lg bg-white p-1.5 border border-[#E5C687] shrink-0"
          />
          <div className="flex-1 text-xs text-[#7A4900] space-y-1.5">
            <div className="flex items-start justify-between gap-2">
              <p className="font-bold text-[#0F1F1A]">
                {t(
                  lang,
                  'ফোনের ক্যামেরা দিয়ে স্ক্যান করুন — Google Messages অটো-ফিল হবে!',
                  'Scan with your phone camera — auto-fills Google Messages!'
                )}
              </p>
              <button
                type="button"
                onClick={() => setShowQr(false)}
                className="text-[#7A4900] hover:text-[#0F1F1A]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-[11px] leading-relaxed">
              {t(
                lang,
                `গ্রাহকের নাম্বার (${trimmedPhone}) এবং সংক্ষিপ্ত মেসেজ (${smsInfo.chars} অক্ষর) সরাসরি ফোনের Google Messages অ্যাপে লেখা অবস্থায় ওপেন হবে। আপনাকে শুধু Send চাপতে হবে!`,
                `Opens Google Messages on your Android phone with ${trimmedPhone} and the short SMS (${smsInfo.chars} chars) already typed — just tap Send!`
              )}
            </p>
          </div>
        </div>
      )}

      {/* PC Google Messages Web 2-Step Clipboard Helper */}
      {copiedState === 'gmsg' && (
        <div className="p-3 text-[11px] bg-[#EFF6FF] border border-[#BFDBFE] text-[#1E40AF] rounded-lg space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold">
              {t(
                lang,
                `✓ সংক্ষিপ্ত SMS অটো-কপি হয়েছে (${smsInfo.chars} অক্ষর)! (গুগল মেসেজ ওয়েব লিংক থেকে অটো-টেক্সট সাপোর্ট করে না, তাই দ্রুত পেস্ট করুন):`,
                `✓ Short SMS copied (${smsInfo.chars} chars)! Google Messages Web does not support URL pre-fill, so paste quickly:`
              )}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {trimmedPhone && (
              <button
                type="button"
                onClick={() => void handleCopyPhone()}
                className="px-2.5 py-1 font-semibold bg-white border border-[#93C5FD] rounded text-[#1D4ED8] hover:bg-[#DBEAFE]"
              >
                {phoneCopied
                  ? t(lang, `১. নাম্বার কপি হয়েছে (${trimmedPhone}) ✓`, `1. Copied ${trimmedPhone} ✓`)
                  : t(lang, `১. নাম্বার কপি করুন (${trimmedPhone})`, `1. Copy Phone (${trimmedPhone})`)}
              </button>
            )}
            <button
              type="button"
              onClick={() => void copyText(effectiveSmsMsg)}
              className="px-2.5 py-1 font-semibold bg-white border border-[#93C5FD] rounded text-[#1D4ED8] hover:bg-[#DBEAFE]"
            >
              {t(lang, '২. মেসেজ আবার কপি করুন (Ctrl+V)', '2. Re-copy Message (Ctrl+V)')}
            </button>
          </div>
        </div>
      )}

      {copiedState === 'smsapp' && (
        <div className="px-3 py-2 text-[11px] bg-[#EEF7F3] border border-[#C6E3D7] text-[#064030] rounded-lg">
          {t(
            lang,
            'SMS অ্যাপ ওপেন হয়েছে ও ব্যাকআপ হিসেবে মেসেজ ক্লিপবোর্ডে কপি করা হয়েছে (প্রয়োজনে Ctrl+V চাপুন)।',
            'Opened SMS app and copied message to clipboard as backup (Ctrl+V if needed).'
          )}
        </div>
      )}

      {showHint && copiedState === 'none' && !showQr && (
        <p className="text-[11px] text-[#5B7269] leading-relaxed">
          {t(
            lang,
            'টিপস: WhatsApp পিসি থেকেই অটো-ফিল হয়। পিসি থেকে Google Messages-এ ১-ট্যাপে অটো-ফিল করতে "ফোন QR" স্ক্যান করুন অথবা "নাম্বার কপি + Messages Web" ব্যবহার করুন।',
            'Tip: WhatsApp auto-fills on PC. For 1-tap auto-filled SMS from PC, scan "Phone QR" with your Android camera or use Copy Phone + Messages Web.'
          )}
        </p>
      )}
    </div>
  );
}
