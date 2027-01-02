import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Info,
  MessageCircle,
  MessageSquare,
  RotateCcw,
  Save,
  Smartphone,
  User,
} from 'lucide-react';
import { t } from '../lib/i18n';
import {
  DEFAULT_MESSAGE_TEMPLATES,
  MESSAGE_TEMPLATE_KEYS,
  buildCustomerTemplateVars,
  estimateSmsSegments,
  renderMessageTemplate,
  resolveMessageTemplate,
  resolveTemplateLabel,
  type MessageChannelKind,
  type MessageTemplateKey,
} from '../lib/messageTemplates';
import type {
  BusinessSettings,
  Customer,
  Language,
  MessageLog,
  MessageTemplateOverride,
} from '../lib/types';
import { ManualMessageActions } from './ManualMessageActions';

interface MessagingCenterTabProps {
  lang: Language;
  settings: BusinessSettings;
  customers: Customer[];
  messages: MessageLog[];
  onSaveSettings: (next: BusinessSettings) => Promise<void>;
  onSendMessage: (msg: {
    channel: 'sms' | 'whatsapp';
    recipientPhone: string;
    recipientName: string;
    template: string;
    body: string;
    hasConsent: boolean;
  }) => Promise<void>;
  onStatus: (msg: string) => void;
}

export function MessagingCenterTab({
  lang,
  settings,
  customers,
  messages,
  onSaveSettings,
  onSendMessage,
  onStatus,
}: MessagingCenterTabProps) {
  const [composeLang, setComposeLang] = useState<Language>(lang);
  const [previewChannel, setPreviewChannel] = useState<MessageChannelKind>('sms');
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [recipientPhone, setRecipientPhone] = useState('');
  const [recipientName, setRecipientName] = useState('');
  const [templateKey, setTemplateKey] = useState<MessageTemplateKey>('due_reminder');
  const [consentChecked, setConsentChecked] = useState(true);
  const [smsBody, setSmsBody] = useState('');
  const [waBody, setWaBody] = useState('');
  const [isSmsDirty, setIsSmsDirty] = useState(false);
  const [isWaDirty, setIsWaDirty] = useState(false);

  // Editable template customizer state
  const [editorKey, setEditorKey] = useState<MessageTemplateKey>('due_reminder');
  const [draftTemplates, setDraftTemplates] = useState<Record<string, MessageTemplateOverride>>(
    () => ({ ...(settings.messageTemplates || {}) })
  );
  const [savingTemplates, setSavingTemplates] = useState(false);
  const [savedTemplatesFlash, setSavedTemplatesFlash] = useState(false);

  useEffect(() => {
    setDraftTemplates({ ...(settings.messageTemplates || {}) });
  }, [settings.updatedAt, settings.messageTemplates]);

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === selectedCustomerId) || null,
    [customers, selectedCustomerId]
  );

  // Auto-fill BOTH short SMS and rich WhatsApp bodies independently
  useEffect(() => {
    const vars = buildCustomerTemplateVars(settings, selectedCustomer, composeLang);
    if (!selectedCustomer && recipientName.trim()) {
      vars.customerName = recipientName.trim();
    }
    if (!isSmsDirty) {
      const rawSms = resolveMessageTemplate(settings, templateKey, composeLang, 'sms');
      setSmsBody(renderMessageTemplate(rawSms, vars));
    }
    if (!isWaDirty) {
      const rawWa = resolveMessageTemplate(settings, templateKey, composeLang, 'whatsapp');
      setWaBody(renderMessageTemplate(rawWa, vars));
    }
  }, [settings, templateKey, composeLang, selectedCustomer, isSmsDirty, isWaDirty, recipientName]);

  const handleSelectCustomer = (cid: string) => {
    setSelectedCustomerId(cid);
    const found = customers.find((c) => c.id === cid);
    if (found) {
      setRecipientPhone(found.phone);
      setRecipientName(found.name);
      setConsentChecked(found.smsConsent || found.whatsappConsent);
      setIsSmsDirty(false);
      setIsWaDirty(false);
    }
  };

  const handleResetCurrentBodies = () => {
    setIsSmsDirty(false);
    setIsWaDirty(false);
  };

  const smsStats = useMemo(() => estimateSmsSegments(smsBody), [smsBody]);
  const activeBody = previewChannel === 'sms' ? smsBody : waBody;

  // Editor helpers
  const activeDef = DEFAULT_MESSAGE_TEMPLATES[editorKey];
  const activeOverride = draftTemplates[editorKey] || {};
  const editorLabelBn = activeOverride.labelBn ?? activeDef.labelBn;
  const editorLabelEn = activeOverride.labelEn ?? activeDef.labelEn;
  const editorSmsBn = activeOverride.smsBodyBn ?? activeDef.smsBodyBn;
  const editorSmsEn = activeOverride.smsBodyEn ?? activeDef.smsBodyEn;
  const editorWaBn = activeOverride.bodyBn ?? activeDef.bodyBn;
  const editorWaEn = activeOverride.bodyEn ?? activeDef.bodyEn;

  const updateEditorField = (field: keyof MessageTemplateOverride, value: string) => {
    setDraftTemplates((prev) => ({
      ...prev,
      [editorKey]: {
        ...(prev[editorKey] || {}),
        [field]: value,
      },
    }));
  };

  const resetActiveTemplate = () => {
    setDraftTemplates((prev) => {
      const next = { ...prev };
      delete next[editorKey];
      return next;
    });
  };

  const appendPlaceholder = (token: string, field: 'smsBodyBn' | 'smsBodyEn' | 'bodyBn' | 'bodyEn') => {
    const current =
      field === 'smsBodyBn'
        ? editorSmsBn
        : field === 'smsBodyEn'
          ? editorSmsEn
          : field === 'bodyBn'
            ? editorWaBn
            : editorWaEn;
    const sep = current.endsWith(' ') || current.endsWith('\n') || !current ? '' : ' ';
    updateEditorField(field, `${current}${sep}${token}`);
  };

  const handleSaveAllTemplates = async () => {
    setSavingTemplates(true);
    try {
      const cleaned: Record<string, MessageTemplateOverride> = {};
      for (const k of MESSAGE_TEMPLATE_KEYS) {
        const entry = draftTemplates[k];
        if (!entry) continue;
        const def = DEFAULT_MESSAGE_TEMPLATES[k];
        const nextEntry: MessageTemplateOverride = {};
        if (entry.labelBn && entry.labelBn.trim() !== def.labelBn) nextEntry.labelBn = entry.labelBn.trim();
        if (entry.labelEn && entry.labelEn.trim() !== def.labelEn) nextEntry.labelEn = entry.labelEn.trim();
        if (entry.smsBodyBn && entry.smsBodyBn.trim() !== def.smsBodyBn.trim()) nextEntry.smsBodyBn = entry.smsBodyBn.trim();
        if (entry.smsBodyEn && entry.smsBodyEn.trim() !== def.smsBodyEn.trim()) nextEntry.smsBodyEn = entry.smsBodyEn.trim();
        if (entry.bodyBn && entry.bodyBn.trim() !== def.bodyBn.trim()) nextEntry.bodyBn = entry.bodyBn.trim();
        if (entry.bodyEn && entry.bodyEn.trim() !== def.bodyEn.trim()) nextEntry.bodyEn = entry.bodyEn.trim();
        if (Object.keys(nextEntry).length > 0) cleaned[k] = nextEntry;
      }
      await onSaveSettings({
        ...settings,
        messageTemplates: cleaned,
      });
      setIsSmsDirty(false);
      setIsWaDirty(false);
      setSavedTemplatesFlash(true);
      window.setTimeout(() => setSavedTemplatesFlash(false), 2500);
      onStatus(
        t(
          lang,
          'SMS (সংক্ষিপ্ত) ও WhatsApp (বিস্তারিত) সব টেমপ্লেট সংরক্ষণ করা হয়েছে।',
          'All SMS (short) and WhatsApp (full) templates saved successfully.'
        )
      );
    } finally {
      setSavingTemplates(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0F1F1A]">
            {t(lang, 'SMS ও WhatsApp মেসেজ সেন্টার', 'SMS & WhatsApp Message Center')}
          </h1>
          <p className="text-sm text-[#4C635A] mt-0.5">
            {t(
              lang,
              'কম খরচে পাঠাতে SMS-এ সংক্ষিপ্ত টেক্সট এবং WhatsApp-এ সুন্দর বিস্তারিত টেক্সট আলাদাভাবে তৈরি করা আছে।',
              'Short economical templates for SMS and rich formatted messages for WhatsApp — zero gateway cost.'
            )}
          </p>
        </div>
      </div>

      {/* Zero-Cost Guide Banner */}
      <div className="bg-[#EEF7F3] border border-[#C6E3D7] rounded-xl p-4 flex items-start gap-3">
        <Info className="w-5 h-5 text-[#0B6E52] shrink-0 mt-0.5" />
        <div className="text-xs text-[#1B4236] space-y-1 leading-relaxed">
          <p className="font-bold">
            {t(lang, 'কম খরচ ও সেরা অভিজ্ঞতার জন্য ডাবল টেমপ্লেট:', 'Dual-channel smart templates (Save SMS cost):')}
          </p>
          <p>
            {t(
              lang,
              '• SMS (Google Messages / Web): ছোট ও গোছানো টেক্সট, যাতে আপনার বাংলালিংক / রবি / এয়ারটেল / জিপি বান্ডেল কম খরচ হয়।',
              '• SMS (Google Messages / Web): Ultra-concise wording to keep your SIM bundle cost minimal.'
            )}
          </p>
          <p>
            {t(
              lang,
              '• WhatsApp Web: যেহেতু আলাদা চার্জ নেই, তাই গ্রাহকের মন ভালো করা সুন্দর, বিস্তারিত ও ইমোজিযুক্ত বার্তা স্বয়ংক্রিয়ভাবে যাবে।',
              '• WhatsApp Web: Full warm, beautifully formatted message with details and contact info.'
            )}
          </p>
        </div>
      </div>

      {/* Manual Composer */}
      <div className="bg-white border border-[#D8E3DE] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-bold text-base text-[#0F1F1A] inline-flex items-center gap-2">
            <Smartphone className="w-4 h-4 text-[#0B6E52]" />
            {t(lang, 'তাৎক্ষণিক মেসেজ পাঠান', 'Quick Manual Dispatch')}
          </h2>
          <div className="inline-flex rounded-lg border border-[#D8E3DE] overflow-hidden text-xs font-semibold">
            <button
              type="button"
              onClick={() => {
                setComposeLang('bn');
                setIsSmsDirty(false);
                setIsWaDirty(false);
              }}
              className={`px-3 py-1.5 ${
                composeLang === 'bn' ? 'bg-[#0B6E52] text-white' : 'bg-white text-[#4C635A]'
              }`}
            >
              বাংলা
            </button>
            <button
              type="button"
              onClick={() => {
                setComposeLang('en');
                setIsSmsDirty(false);
                setIsWaDirty(false);
              }}
              className={`px-3 py-1.5 ${
                composeLang === 'en' ? 'bg-[#0B6E52] text-white' : 'bg-white text-[#4C635A]'
              }`}
            >
              EN
            </button>
          </div>
        </div>

        {/* Customer & Recipient */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-[#4C635A] mb-1">
              <User className="w-3 h-3 inline mr-1" />
              {t(lang, 'তালিকা থেকে গ্রাহক নির্বাচন', 'Pick Customer (Auto-fill)')}
            </label>
            <select
              value={selectedCustomerId}
              onChange={(e) => handleSelectCustomer(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg bg-white"
            >
              <option value="">{t(lang, '-- কাস্টম নাম্বার লিখুন --', '-- Custom Number --')}</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.phone}){c.dueBalance > 0 ? ` — বাকি ৳${c.dueBalance}` : ''}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-[#4C635A] mb-1">
              {t(lang, 'গ্রাহকের নাম', 'Recipient Name')}
            </label>
            <input
              value={recipientName}
              onChange={(e) => {
                setRecipientName(e.target.value);
                if (!selectedCustomerId) {
                  setIsSmsDirty(false);
                  setIsWaDirty(false);
                }
              }}
              placeholder={t(lang, 'যেমন: রফিক আহমেদ', 'e.g. Rafiq Ahmed')}
              className="w-full px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-[#4C635A] mb-1">
              {t(lang, 'মোবাইল নাম্বার *', 'Mobile Number *')}
            </label>
            <input
              value={recipientPhone}
              onChange={(e) => setRecipientPhone(e.target.value)}
              placeholder="01XXXXXXXXX"
              className="w-full px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg font-mono"
            />
          </div>
        </div>

        {/* Template quick chips */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-[#4C635A]">
              {t(lang, 'রেডিমেড মেসেজ টেমপ্লেট:', 'Choose Ready-Made Template:')}
            </span>
            {(isSmsDirty || isWaDirty) && (
              <button
                type="button"
                onClick={handleResetCurrentBodies}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0B6E52] hover:underline"
              >
                <RotateCcw className="w-3 h-3" />
                {t(lang, 'ডিফল্ট লেখা ফিরিয়ে আনুন', 'Restore template text')}
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {MESSAGE_TEMPLATE_KEYS.map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => {
                  setTemplateKey(k);
                  setIsSmsDirty(false);
                  setIsWaDirty(false);
                }}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                  templateKey === k
                    ? 'bg-[#0B6E52] text-white border-[#0B6E52]'
                    : 'bg-[#F4F7F5] text-[#273D35] border-[#D8E3DE] hover:border-[#0B6E52]'
                }`}
              >
                {resolveTemplateLabel(settings, k, composeLang)}
              </button>
            ))}
          </div>
        </div>

        {/* Dual-channel Preview Switcher */}
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setPreviewChannel('sms')}
              className={`flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-bold rounded-lg border transition-colors ${
                previewChannel === 'sms'
                  ? 'bg-[#EEF7F3] text-[#0B6E52] border-[#0B6E52]'
                  : 'bg-white text-[#4C635A] border-[#D8E3DE] hover:bg-[#F4F7F5]'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" />
              {t(lang, 'SMS (সংক্ষিপ্ত · কম খরচ)', 'SMS (Short · Low Cost)')}
              <span className="ml-1 px-1.5 py-0.5 text-[10px] rounded bg-white border border-[#C6E3D7] text-[#064030] tabular-nums">
                {smsStats.segments} SMS
              </span>
            </button>
            <button
              type="button"
              onClick={() => setPreviewChannel('whatsapp')}
              className={`flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-bold rounded-lg border transition-colors ${
                previewChannel === 'whatsapp'
                  ? 'bg-[#DCFCE7] text-[#166534] border-[#15803D]'
                  : 'bg-white text-[#4C635A] border-[#D8E3DE] hover:bg-[#F4F7F5]'
              }`}
            >
              <MessageCircle className="w-3.5 h-3.5" />
              {t(lang, 'WhatsApp (বিস্তারিত · সুন্দর)', 'WhatsApp (Full · Rich)')}
            </button>
          </div>

          <textarea
            rows={previewChannel === 'sms' ? 3 : 8}
            value={activeBody}
            onChange={(e) => {
              if (previewChannel === 'sms') {
                setSmsBody(e.target.value);
                setIsSmsDirty(true);
              } else {
                setWaBody(e.target.value);
                setIsWaDirty(true);
              }
            }}
            placeholder={t(lang, 'এখানে মেসেজ লিখুন...', 'Write your message here...')}
            className="w-full px-3.5 py-2.5 text-sm border border-[#D8E3DE] rounded-xl leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#0B6E52]/25 focus:border-[#0B6E52]"
          />

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#5B7269]">
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={consentChecked}
                onChange={(e) => setConsentChecked(e.target.checked)}
              />
              {t(lang, 'গ্রাহকের সম্মতি নিশ্চিত করা হয়েছে', 'Customer consent confirmed')}
            </label>
            <span className="tabular-nums">
              {previewChannel === 'sms'
                ? t(
                    lang,
                    `SMS: ${smsStats.chars} অক্ষর · আনুমানিক ${smsStats.segments}টি SMS (${smsStats.isUnicode ? 'বাংলা' : 'EN — কম চার্জ'})`,
                    `SMS: ${smsStats.chars} chars · ~${smsStats.segments} SMS part(s) (${smsStats.isUnicode ? 'Unicode' : 'ASCII'})`
                  )
                : t(
                    lang,
                    `WhatsApp: ${waBody.length} অক্ষর (ফ্রি, যত বড় খুশি)`,
                    `WhatsApp: ${waBody.length} chars (free rich formatting)`
                  )}
            </span>
          </div>
        </div>

        {/* Action Buttons — automatically picks short SMS vs full WhatsApp */}
        <ManualMessageActions
          lang={lang}
          phone={recipientPhone}
          message={activeBody}
          smsMessage={smsBody}
          whatsappMessage={waBody}
          onAction={(channel, method, sentBody) => {
            if (method === 'copy') return;
            if (!recipientPhone.trim() || !sentBody.trim()) return;
            onSendMessage({
              channel,
              recipientPhone: recipientPhone.trim(),
              recipientName: recipientName.trim() || recipientPhone.trim(),
              template: templateKey,
              body: sentBody,
              hasConsent: consentChecked,
            }).catch(() => null);
            if (method === 'google_messages_web') {
              onStatus(
                t(
                  lang,
                  'সংক্ষিপ্ত SMS কপি করা হয়েছে! Google Messages Web-এ গিয়ে পেস্ট করে Send করুন।',
                  'Short SMS copied! Paste in Google Messages Web and click Send.'
                )
              );
            }
          }}
        />
      </div>

      {/* Editable Default Templates Section */}
      <div className="bg-white border border-[#D8E3DE] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EDF2F0] pb-3">
          <div>
            <h2 className="font-bold text-base text-[#0F1F1A] inline-flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-[#0B6E52]" />
              {t(lang, 'SMS (সংক্ষিপ্ত) ও WhatsApp (বিস্তারিত) টেমপ্লেট কাস্টমাইজ করুন', 'Customize SMS & WhatsApp Templates')}
            </h2>
            <p className="text-xs text-[#5B7269] mt-0.5">
              {t(
                lang,
                'এখানে পরিবর্তন করে সেভ করলে POS রশিদ, গ্রাহক বকেয়া তাগাদা ও সব জায়গায় স্বয়ংক্রিয়ভাবে আপডেট হবে।',
                'Saved changes automatically apply to POS receipts, customer reminders, and daily sales messages.'
              )}
            </p>
          </div>
          <button
            type="button"
            disabled={savingTemplates}
            onClick={() => void handleSaveAllTemplates()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-[#0B6E52] rounded-lg hover:bg-[#095942] disabled:opacity-50"
          >
            {savedTemplatesFlash ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}
            {savingTemplates
              ? t(lang, 'সংরক্ষণ হচ্ছে...', 'Saving...')
              : savedTemplatesFlash
                ? t(lang, 'সংরক্ষিত হয়েছে!', 'Saved!')
                : t(lang, 'সব টেমপ্লেট সেভ করুন', 'Save All Templates')}
          </button>
        </div>

        {/* Template selector pills */}
        <div className="flex flex-wrap gap-1.5">
          {MESSAGE_TEMPLATE_KEYS.map((k) => {
            const isCustomized = Boolean(draftTemplates[k]);
            return (
              <button
                key={k}
                type="button"
                onClick={() => setEditorKey(k)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                  editorKey === k
                    ? 'bg-[#064030] text-white border-[#064030]'
                    : 'bg-white text-[#273D35] border-[#D8E3DE] hover:bg-[#F4F7F5]'
                }`}
              >
                {lang === 'bn' ? DEFAULT_MESSAGE_TEMPLATES[k].labelBn : DEFAULT_MESSAGE_TEMPLATES[k].labelEn}
                {isCustomized ? ' •' : ''}
              </button>
            );
          })}
        </div>

        <div className="bg-[#F9FBFA] border border-[#E3ECE7] rounded-xl p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-[#4C635A]">
              {lang === 'bn' ? activeDef.descBn : activeDef.descEn}
            </p>
            <button
              type="button"
              onClick={resetActiveTemplate}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-[#4C635A] bg-white border border-[#D8E3DE] rounded-md hover:bg-[#F4F7F5]"
            >
              <RotateCcw className="w-3 h-3" />
              {t(lang, 'মূল ডিফল্টে ফিরুন', 'Reset to Default')}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <input
              value={editorLabelBn}
              onChange={(e) => updateEditorField('labelBn', e.target.value)}
              className="w-full px-3 py-1.5 text-xs bg-white border border-[#D8E3DE] rounded-lg"
              placeholder="বাংলা শিরোনাম"
            />
            <input
              value={editorLabelEn}
              onChange={(e) => updateEditorField('labelEn', e.target.value)}
              className="w-full px-3 py-1.5 text-xs bg-white border border-[#D8E3DE] rounded-lg"
              placeholder="English Label"
            />
          </div>

          {/* Short SMS Templates */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-[#0B6E52]">
                📱 SMS সংক্ষিপ্ত (বাংলা — কম খরচ)
              </label>
              <textarea
                rows={3}
                value={editorSmsBn}
                onChange={(e) => updateEditorField('smsBodyBn', e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white border border-[#C6E3D7] rounded-lg leading-relaxed"
              />
              <div className="flex flex-wrap gap-1">
                {activeDef.placeholders.slice(0, 6).map((tok) => (
                  <button
                    key={`sbn-${tok}`}
                    type="button"
                    onClick={() => appendPlaceholder(tok, 'smsBodyBn')}
                    className="px-1.5 py-0.5 text-[10px] font-mono bg-white border border-[#C9D6D0] rounded hover:border-[#0B6E52] text-[#0B6E52]"
                  >
                    +{tok}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-[#0B6E52]">
                📱 SMS Short (English — Lowest Cost)
              </label>
              <textarea
                rows={3}
                value={editorSmsEn}
                onChange={(e) => updateEditorField('smsBodyEn', e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white border border-[#C6E3D7] rounded-lg leading-relaxed"
              />
              <div className="flex flex-wrap gap-1">
                {activeDef.placeholders.slice(0, 6).map((tok) => (
                  <button
                    key={`sen-${tok}`}
                    type="button"
                    onClick={() => appendPlaceholder(tok, 'smsBodyEn')}
                    className="px-1.5 py-0.5 text-[10px] font-mono bg-white border border-[#C9D6D0] rounded hover:border-[#0B6E52] text-[#0B6E52]"
                  >
                    +{tok}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Rich WhatsApp Templates */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-[#E3ECE7]">
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-[#166534]">
                💬 WhatsApp বিস্তারিত (বাংলা — সুন্দর ফরম্যাট)
              </label>
              <textarea
                rows={8}
                value={editorWaBn}
                onChange={(e) => updateEditorField('bodyBn', e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white border border-[#BBF7D0] rounded-lg leading-relaxed"
              />
              <div className="flex flex-wrap gap-1">
                {activeDef.placeholders.map((tok) => (
                  <button
                    key={`wbn-${tok}`}
                    type="button"
                    onClick={() => appendPlaceholder(tok, 'bodyBn')}
                    className="px-1.5 py-0.5 text-[10px] font-mono bg-white border border-[#BBF7D0] rounded hover:border-[#15803D] text-[#166534]"
                  >
                    +{tok}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-[#166534]">
                💬 WhatsApp Full (English — Rich Format)
              </label>
              <textarea
                rows={8}
                value={editorWaEn}
                onChange={(e) => updateEditorField('bodyEn', e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white border border-[#BBF7D0] rounded-lg leading-relaxed"
              />
              <div className="flex flex-wrap gap-1">
                {activeDef.placeholders.map((tok) => (
                  <button
                    key={`wen-${tok}`}
                    type="button"
                    onClick={() => appendPlaceholder(tok, 'bodyEn')}
                    className="px-1.5 py-0.5 text-[10px] font-mono bg-white border border-[#BBF7D0] rounded hover:border-[#15803D] text-[#166534]"
                  >
                    +{tok}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Communication History */}
      <div className="bg-white border border-[#D8E3DE] rounded-xl p-5">
        <h2 className="font-semibold text-[#0F1F1A] mb-3">
          {t(lang, 'মেসেজ হিস্ট্রি (সর্বশেষ)', 'Communication History')}
        </h2>
        <div className="divide-y divide-[#EDF2F0] text-xs">
          {messages.map((m) => (
            <div key={m.id} className="py-2.5 space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`px-2 py-0.5 text-[10px] font-bold uppercase rounded ${
                      m.channel === 'whatsapp'
                        ? 'bg-[#DCFCE7] text-[#166534]'
                        : 'bg-[#EEF7F3] text-[#0B6E52]'
                    }`}
                  >
                    {m.channel}
                  </span>
                  <span className="font-semibold text-[#0F1F1A]">{m.recipientName || m.recipientPhone}</span>
                  <span className="text-[#5B7269] font-mono">{m.recipientPhone}</span>
                  <span className="text-[#6E857C]">· {m.template}</span>
                </div>
                <span className="font-mono text-[10px] text-[#5B7269]">{m.status}</span>
              </div>
              {m.body && (
                <p className="text-[11px] text-[#4C635A] line-clamp-2 whitespace-pre-line">
                  {m.body}
                </p>
              )}
            </div>
          ))}
          {messages.length === 0 && (
            <p className="py-4 text-[#6E857C]">
              {t(lang, 'এখনো কোনো মেসেজ লগ হয়নি।', 'No messages logged yet.')}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
