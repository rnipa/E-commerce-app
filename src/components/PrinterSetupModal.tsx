import { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  MonitorDown,
  Printer,
  QrCode,
  RotateCcw,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { downloadSilentPrintLauncher, printThermal58mm } from '../lib/exportUtils';
import { t } from '../lib/i18n';
import type { BusinessSettings, Language, Order, ReceiptConfig } from '../lib/types';
import {
  DEFAULT_RECEIPT_CONFIG,
  ThermalReceipt58,
  getEffectiveReceiptConfig,
  writeLocalReceiptConfig,
} from './ThermalReceipt58';

interface PrinterSetupModalProps {
  lang: Language;
  settings: BusinessSettings;
  previewOrder: Order;
  onClose: () => void;
  onSaveSettings?: (next: BusinessSettings) => Promise<void>;
  onApplied?: (nextConfig: ReceiptConfig, message: string) => void;
}

export function PrinterSetupModal({
  lang,
  settings,
  previewOrder,
  onClose,
  onSaveSettings,
  onApplied,
}: PrinterSetupModalProps) {
  const [draft, setDraft] = useState<ReceiptConfig>(() => getEffectiveReceiptConfig(settings));
  const [saving, setSaving] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const { isInstallable, isInstalled, install } = usePWAInstall();

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const posAppUrl = origin ? `${origin}/?pos=1` : '';

  const update = <K extends keyof ReceiptConfig>(key: K, value: ReceiptConfig[K]) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
  };

  const handleSave = async () => {
    setSaving(true);
    setStatusMsg('');
    try {
      writeLocalReceiptConfig(draft);
      try {
        localStorage.setItem('rp_pos_autoprint', String(draft.autoPrintOnSale !== false));
      } catch {
        // ignore
      }
      if (onSaveSettings) {
        await onSaveSettings({
          ...settings,
          receiptConfig: draft,
          updatedAt: new Date().toISOString(),
        });
      }
      const msg = t(
        lang,
        '৫৮মিমি প্রিন্টার, মার্জিন ও QR সেটিংস সংরক্ষণ করা হয়েছে।',
        '58mm printer, margins, and QR settings saved.'
      );
      setStatusMsg(msg);
      onApplied?.(draft, msg);
    } catch {
      const msg = t(
        lang,
        'এই কম্পিউটারে সেটিংস সেভ হয়েছে।',
        'Saved locally on this computer.'
      );
      setStatusMsg(msg);
      onApplied?.(draft, msg);
    } finally {
      setSaving(false);
    }
  };

  const handleTestPrint = () => {
    writeLocalReceiptConfig(draft);
    onApplied?.(draft, '');
    window.setTimeout(() => printThermal58mm(draft), 80);
  };

  const handleCopyUrl = async () => {
    if (!posAppUrl) return;
    try {
      await navigator.clipboard.writeText(posAppUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // ignore clipboard restriction
    }
  };

  const handleResetDefaults = () => {
    setDraft({
      ...draft,
      paperWidthMm: 58,
      printableWidthMm: 48,
      marginLeftMm: 2,
      marginRightMm: 2,
      marginTopMm: 2,
      marginBottomMm: 6,
      qrSizeMm: 24,
      showQr: true,
      autoPrintOnSale: true,
      fontSize: 'normal',
    });
  };

  const paperWidth = draft.paperWidthMm ?? DEFAULT_RECEIPT_CONFIG.paperWidthMm ?? 58;
  const printableWidth = draft.printableWidthMm ?? 48;

  return (
    <div className="fixed inset-0 z-[70] bg-black/50 flex items-center justify-center p-3 sm:p-4 no-print">
      <div className="bg-white rounded-2xl border border-[#C9D6D0] w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-[#D8E3DE] bg-[#F8FAF9] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-[#064030] text-white flex items-center justify-center shrink-0">
              <Printer className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-[#0F1F1A] truncate">
                {t(lang, 'ডেডিকেটেড ৫৮মিমি প্রিন্টার ও অ্যাপ সেটআপ', 'Dedicated 58mm Printer & Desktop App Setup')}
              </h2>
              <p className="text-[11px] text-[#4C635A] truncate">
                {t(
                  lang,
                  'এক সেটিং থেকেই অটো-প্রিন্ট, নিরাপদ মার্জিন, নিচের QR কোড এবং কম্পিউটারে অ্যাপ ইনস্টল করুন।',
                  'Configure auto-print, safe 58mm margins, receipt QR code, and computer app install in one place.'
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg hover:bg-[#E5EEE9] flex items-center justify-center shrink-0"
            aria-label="Close"
          >
            <X className="w-4.5 h-4.5 text-[#273D35]" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* LEFT: All controls in one place */}
          <div className="lg:col-span-7 space-y-4">
            {/* Auto-print & Dedicated Printer */}
            <div className="rounded-xl border border-[#D8E3DE] bg-[#F8FAF9] p-4 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-bold text-[#0F1F1A]">
                    {t(lang, 'বিক্রয় শেষ হলেই অটো প্রিন্ট', 'Auto-Print Receipt on Sale Complete')}
                  </p>
                  <p className="text-[11px] text-[#4C635A]">
                    {t(
                      lang,
                      'চালু থাকলে পেমেন্ট কনফার্ম করলেই অতিরিক্ত ক্লিক ছাড়াই রসিদ প্রিন্ট হবে।',
                      'Automatically prints the receipt immediately after payment with zero extra clicks.'
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => update('autoPrintOnSale', draft.autoPrintOnSale === false)}
                  className={`shrink-0 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                    draft.autoPrintOnSale !== false
                      ? 'bg-[#0B6E52] text-white'
                      : 'bg-[#E5EEE9] text-[#4C635A]'
                  }`}
                >
                  {draft.autoPrintOnSale !== false ? t(lang, 'চালু (ON)', 'ON') : t(lang, 'বন্ধ (OFF)', 'OFF')}
                </button>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#4C635A] mb-1">
                  {t(lang, 'প্রিন্টারের নাম / নোট (ঐচ্ছিক)', 'Dedicated Printer Name / Note (optional)')}
                </label>
                <input
                  value={draft.printerNameNote || ''}
                  onChange={(e) => update('printerNameNote', e.target.value)}
                  placeholder="e.g. Xprinter XP-58IIH (Default Printer)"
                  className="w-full h-9 px-3 text-xs border border-[#C9D6D0] rounded-lg bg-white"
                />
              </div>
            </div>

            {/* 58mm Paper Width & Safe Margins */}
            <div className="rounded-xl border border-[#D8E3DE] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-bold text-[#0F1F1A]">
                  <SlidersHorizontal className="w-4 h-4 text-[#0B6E52]" />
                  {t(lang, '৫৮মিমি পেপার সাইজ ও মার্জিন', '58mm Paper Width & Safe Margins')}
                </div>
                <button
                  type="button"
                  onClick={handleResetDefaults}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0B6E52] hover:underline"
                >
                  <RotateCcw className="w-3 h-3" />
                  {t(lang, 'ডিফল্ট', 'Reset')}
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="text-[11px] text-[#4C635A] flex justify-between">
                    <span>{t(lang, 'রোল সাইজ', 'Paper Roll')}</span>
                    <strong className="tabular-nums">{paperWidth}mm</strong>
                  </span>
                  <select
                    value={paperWidth}
                    onChange={(e) => {
                      const next = Number(e.target.value);
                      update('paperWidthMm', next);
                      if ((draft.printableWidthMm ?? 48) > next - 2) {
                        update('printableWidthMm', next - 10);
                      }
                    }}
                    className="w-full h-9 px-2 border border-[#C9D6D0] rounded-lg bg-white"
                  >
                    <option value={58}>58mm (Thermal)</option>
                    <option value={80}>80mm (Wide)</option>
                  </select>
                </label>

                <label className="space-y-1 col-span-1 sm:col-span-2">
                  <span className="text-[11px] text-[#4C635A] flex justify-between">
                    <span>{t(lang, 'প্রিন্ট হওয়ার চওড়া (কিছুটা কম রাখুন)', 'Printable Content Width')}</span>
                    <strong className="tabular-nums text-[#0B6E52]">{printableWidth}mm</strong>
                  </span>
                  <input
                    type="range"
                    min={38}
                    max={paperWidth - 2}
                    step={1}
                    value={printableWidth}
                    onChange={(e) => update('printableWidthMm', Number(e.target.value))}
                    className="w-full accent-[#0B6E52]"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-[11px] text-[#4C635A] flex justify-between">
                    <span>{t(lang, 'বাম মার্জিন', 'Left Margin')}</span>
                    <strong className="tabular-nums">{draft.marginLeftMm ?? 2}mm</strong>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={10}
                    step={0.5}
                    value={draft.marginLeftMm ?? 2}
                    onChange={(e) => update('marginLeftMm', Number(e.target.value))}
                    className="w-full accent-[#0B6E52]"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-[11px] text-[#4C635A] flex justify-between">
                    <span>{t(lang, 'ডান মার্জিন', 'Right Margin')}</span>
                    <strong className="tabular-nums">{draft.marginRightMm ?? 2}mm</strong>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={10}
                    step={0.5}
                    value={draft.marginRightMm ?? 2}
                    onChange={(e) => update('marginRightMm', Number(e.target.value))}
                    className="w-full accent-[#0B6E52]"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-[11px] text-[#4C635A] flex justify-between">
                    <span>{t(lang, 'উপরের মার্জিন', 'Top Margin')}</span>
                    <strong className="tabular-nums">{draft.marginTopMm ?? 2}mm</strong>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={12}
                    step={0.5}
                    value={draft.marginTopMm ?? 2}
                    onChange={(e) => update('marginTopMm', Number(e.target.value))}
                    className="w-full accent-[#0B6E52]"
                  />
                </label>

                <label className="space-y-1 col-span-2 sm:col-span-3">
                  <span className="text-[11px] text-[#4C635A] flex justify-between">
                    <span>{t(lang, 'নিচের মার্জিন / কাটিং স্পেস', 'Bottom Feed Margin (tear space)')}</span>
                    <strong className="tabular-nums">{draft.marginBottomMm ?? 6}mm</strong>
                  </span>
                  <input
                    type="range"
                    min={2}
                    max={18}
                    step={1}
                    value={draft.marginBottomMm ?? 6}
                    onChange={(e) => update('marginBottomMm', Number(e.target.value))}
                    className="w-full accent-[#0B6E52]"
                  />
                </label>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <span className="text-[11px] text-[#4C635A]">{t(lang, 'ফন্ট সাইজ:', 'Text Size:')}</span>
                {(['compact', 'normal', 'large'] as const).map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => update('fontSize', sz)}
                    className={`px-3 py-1 rounded text-[11px] font-semibold capitalize ${
                      draft.fontSize === sz
                        ? 'bg-[#064030] text-white'
                        : 'bg-[#F4F7F5] text-[#273D35] border border-[#D8E3DE]'
                    }`}
                  >
                    {sz}
                  </button>
                ))}
              </div>
            </div>

            {/* Receipt Bottom QR Code */}
            <div className="rounded-xl border border-[#D8E3DE] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-bold text-[#0F1F1A]">
                  <QrCode className="w-4 h-4 text-[#0B6E52]" />
                  {t(lang, 'রসিদের নিচে QR কোড', 'Receipt Footer QR Code')}
                </div>
                <button
                  type="button"
                  onClick={() => update('showQr', draft.showQr === false)}
                  className={`px-3 py-1 rounded-lg text-xs font-bold ${
                    draft.showQr !== false
                      ? 'bg-[#0B6E52] text-white'
                      : 'bg-[#E5EEE9] text-[#4C635A]'
                  }`}
                >
                  {draft.showQr !== false ? t(lang, 'চালু', 'ON') : t(lang, 'বন্ধ', 'OFF')}
                </button>
              </div>

              {draft.showQr !== false && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <label className="space-y-1">
                    <span className="text-[11px] text-[#4C635A]">{t(lang, 'QR এর ধরন', 'QR Content Type')}</span>
                    <select
                      value={draft.qrMode || 'store_url'}
                      onChange={(e) =>
                        update('qrMode', e.target.value as 'store_url' | 'order_verify' | 'custom')
                      }
                      className="w-full h-9 px-2.5 border border-[#C9D6D0] rounded-lg bg-white"
                    >
                      <option value="store_url">
                        {t(lang, 'দোকানের অনলাইন লিংক', 'Online Store Link')}
                      </option>
                      <option value="order_verify">
                        {t(lang, 'ইনভয়েস ট্র্যাকিং লিংক', 'Order / Invoice Verify Link')}
                      </option>
                      <option value="custom">
                        {t(lang, 'নিজের লিংক বা লেখা', 'Custom URL / Payment / Text')}
                      </option>
                    </select>
                  </label>

                  <label className="space-y-1">
                    <span className="text-[11px] text-[#4C635A] flex justify-between">
                      <span>{t(lang, 'QR সাইজ', 'QR Size')}</span>
                      <strong className="tabular-nums">{draft.qrSizeMm ?? 24}mm</strong>
                    </span>
                    <input
                      type="range"
                      min={16}
                      max={34}
                      step={1}
                      value={draft.qrSizeMm ?? 24}
                      onChange={(e) => update('qrSizeMm', Number(e.target.value))}
                      className="w-full accent-[#0B6E52] mt-2"
                    />
                  </label>

                  {draft.qrMode === 'custom' && (
                    <label className="space-y-1 sm:col-span-2">
                      <span className="text-[11px] text-[#4C635A]">
                        {t(lang, 'কাস্টম QR লিংক / তথ্য', 'Custom QR URL or Text')}
                      </span>
                      <input
                        value={draft.qrCustomValue || ''}
                        onChange={(e) => update('qrCustomValue', e.target.value)}
                        placeholder="https://... বা পেমেন্ট / ফেসবুক পেজ লিংক"
                        className="w-full h-9 px-3 border border-[#C9D6D0] rounded-lg bg-white"
                      />
                    </label>
                  )}

                  <label className="space-y-1">
                    <span className="text-[11px] text-[#4C635A]">
                      {t(lang, 'QR এর নিচের লেখা (বাংলা)', 'QR Caption (Bangla)')}
                    </span>
                    <input
                      value={draft.qrLabelBn ?? ''}
                      onChange={(e) => update('qrLabelBn', e.target.value)}
                      placeholder="স্ক্যান করে অনলাইনে অর্ডার করুন"
                      className="w-full h-9 px-3 border border-[#C9D6D0] rounded-lg bg-white"
                    />
                  </label>

                  <label className="space-y-1">
                    <span className="text-[11px] text-[#4C635A]">
                      {t(lang, 'QR Caption (English)', 'QR Caption (English)')}
                    </span>
                    <input
                      value={draft.qrLabel ?? ''}
                      onChange={(e) => update('qrLabel', e.target.value)}
                      placeholder="Scan to order online"
                      className="w-full h-9 px-3 border border-[#C9D6D0] rounded-lg bg-white"
                    />
                  </label>
                </div>
              )}
            </div>

            {/* Computer App Install + Zero-Popup Silent Print Setup */}
            <div className="rounded-xl border border-[#0B6E52]/30 bg-[#EEF7F3] p-4 space-y-3">
              <div className="flex items-center gap-2 text-sm font-bold text-[#064030]">
                <MonitorDown className="w-4 h-4" />
                {t(
                  lang,
                  'কম্পিউটারে অ্যাপ ইনস্টল ও সাইলেন্ট অটো-প্রিন্ট',
                  'Install Desktop App & Silent 1-Click Printing'
                )}
              </div>
              <p className="text-[11px] leading-relaxed text-[#273D35]">
                {t(
                  lang,
                  'উইন্ডোজের প্রিন্টার সেটিংসে আপনার ৫৮মিমি প্রিন্টারটিকে "Default Printer" হিসেবে সেট করুন। নিচের লঞ্চার ফাইলটি ডাউনলোড করে চালু করলে কোনো প্রিন্ট পপআপ ছাড়াই সরাসরি ১ ক্লিকে/অটোমেটিক রসিদ প্রিন্ট হবে।',
                  'Set your 58mm thermal printer as the Windows Default Printer. Launch the downloaded shortcut below to run Rubaiya POS as a standalone app with zero print popups (--kiosk-printing).'
                )}
              </p>

              <div className="flex flex-wrap gap-2">
                {isInstallable ? (
                  <button
                    type="button"
                    onClick={() => install()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-[#064030] rounded-lg hover:bg-[#095942]"
                  >
                    <MonitorDown className="w-3.5 h-3.5" />
                    {t(lang, 'কম্পিউটারে অ্যাপ ইনস্টল করুন', 'Install App on PC')}
                  </button>
                ) : isInstalled ? (
                  <span className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0B6E52] bg-white border border-[#C6E3D7] rounded-lg">
                    <Check className="w-3.5 h-3.5" />
                    {t(lang, 'কম্পিউটারে অ্যাপ ইনস্টল করা আছে', 'Desktop App Installed')}
                  </span>
                ) : null}

                <button
                  type="button"
                  onClick={() => downloadSilentPrintLauncher(posAppUrl || window.location.href)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-[#0B6E52] rounded-lg hover:bg-[#095942]"
                >
                  <Download className="w-3.5 h-3.5" />
                  {t(lang, 'সাইলেন্ট অটো-প্রিন্ট অ্যাপ লঞ্চার (.bat)', 'Download Silent Print App (.bat)')}
                </button>
              </div>

              {posAppUrl && (
                <div className="flex items-center gap-2 bg-white border border-[#C6E3D7] rounded-lg px-2.5 py-1.5">
                  <span className="text-[11px] font-mono text-[#273D35] truncate flex-1">{posAppUrl}</span>
                  <button
                    type="button"
                    onClick={handleCopyUrl}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold bg-[#EEF7F3] text-[#064030] rounded hover:bg-[#DCF2E9] shrink-0"
                  >
                    {copiedLink ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    {copiedLink ? t(lang, 'কপি হয়েছে', 'Copied') : t(lang, 'লিংক কপি', 'Copy Link')}
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* RIGHT: Live 58mm Paper Margin & QR Preview */}
          <div className="lg:col-span-5 flex flex-col gap-3">
            <div className="rounded-xl border border-[#D8E3DE] bg-[#EEF2F0] p-4 flex-1 flex flex-col items-center">
              <div className="w-full flex items-center justify-between text-[11px] font-semibold text-[#4C635A] mb-3">
                <span>{t(lang, 'লাইভ ৫৮মিমি রসিদ প্রিভিউ', 'Live 58mm Paper Preview')}</span>
                <span className="tabular-nums">
                  {paperWidth}mm / {printableWidth}mm
                </span>
              </div>
              {/* Outer box represents actual thermal roll width */}
              <div
                className="bg-white/60 border border-dashed border-[#6E857C] py-2 flex justify-center shadow-inner overflow-x-auto max-w-full"
                style={{ width: `${paperWidth}mm`, boxSizing: 'border-box' }}
              >
                <ThermalReceipt58
                  settings={settings}
                  order={previewOrder}
                  lang={lang}
                  config={draft}
                  className="shadow-sm border border-[#E5ECE9]"
                />
              </div>
              <p className="text-[10px] text-[#4C635A] text-center mt-2">
                {t(
                  lang,
                  'ড্যাশড লাইন = পুরো পেপার রোল, ভিতরের সাদা অংশ = নিরাপদ প্রিন্ট এরিয়া।',
                  'Outer dashed edge = paper roll. Inner box = safe printable area.'
                )}
              </p>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3 border-t border-[#D8E3DE] bg-[#F8FAF9] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="text-xs font-medium text-[#0B6E52] min-h-[1rem]">{statusMsg}</div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleTestPrint}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold border border-[#0B6E52] text-[#0B6E52] bg-white rounded-lg hover:bg-[#EEF7F3]"
            >
              <Printer className="w-3.5 h-3.5" />
              {t(lang, '১-ক্লিক টেস্ট প্রিন্ট', '1-Click Test Print')}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="px-5 py-2 text-xs font-bold text-white bg-[#0B6E52] rounded-lg hover:bg-[#095942] disabled:opacity-60"
            >
              {saving ? t(lang, 'সেভ হচ্ছে...', 'Saving...') : t(lang, 'সব সেটিংস সেভ করুন', 'Save All Settings')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
