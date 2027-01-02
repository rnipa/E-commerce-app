import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  CheckCircle2,
  Headphones,
  MessageCircle,
  Phone,
  Plus,
  RotateCcw,
  Search,
  Send,
  Settings2,
  Trash2,
  X,
} from 'lucide-react';
import { t } from '../lib/i18n';
import { DEFAULT_CANNED_REPLIES } from '../lib/supportBot';
import {
  deleteSupportThread,
  markSupportThreadRead,
  sendSupportMessage,
  subscribeSupportMessages,
  updateSupportThreadStatus,
} from '../lib/supportStore';
import type {
  BusinessSettings,
  Language,
  SupportChatConfig,
  SupportMessage,
  SupportQuickReply,
  SupportThread,
  SupportThreadStatus,
} from '../lib/types';

interface SupportInboxTabProps {
  lang: Language;
  settings: BusinessSettings;
  threads: SupportThread[];
  onSaveSettings: (next: BusinessSettings) => Promise<void>;
  onStatus?: (msg: string) => void;
}

type StatusFilter = 'all' | SupportThreadStatus;

function formatShortTime(iso: string): string {
  if (!iso) return '';
  try {
    return new Intl.DateTimeFormat('bn-BD', {
      timeZone: 'Asia/Dhaka',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 16).replace('T', ' ');
  }
}

const STATUS_META: Record<SupportThreadStatus, { bn: string; en: string; cls: string }> = {
  waiting_agent: {
    bn: 'অপেক্ষমান',
    en: 'Waiting',
    cls: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  agent_active: {
    bn: 'সক্রিয়',
    en: 'Active',
    cls: 'bg-[#E5F4EE] text-[#064030] border-[#B9D4C8]',
  },
  bot: {
    bn: 'অটো বট',
    en: 'Auto Bot',
    cls: 'bg-slate-50 text-slate-700 border-slate-200',
  },
  resolved: {
    bn: 'সমাধান',
    en: 'Resolved',
    cls: 'bg-gray-100 text-gray-600 border-gray-200',
  },
};

export function SupportInboxTab({
  lang,
  settings,
  threads,
  onSaveSettings,
  onStatus,
}: SupportInboxTabProps) {
  const [view, setView] = useState<'inbox' | 'config'>('inbox');
  const [filter, setFilter] = useState<StatusFilter>('all');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [reply, setReply] = useState('');
  const [sending, setSending] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  // Settings draft state
  const currentCfg: SupportChatConfig = settings.supportConfig || {};
  const [cfgEnabled, setCfgEnabled] = useState(currentCfg.enabled !== false);
  const [cfgWelcomeBn, setCfgWelcomeBn] = useState(currentCfg.welcomeMessageBn || '');
  const [cfgWelcomeEn, setCfgWelcomeEn] = useState(currentCfg.welcomeMessageEn || '');
  const [cfgHoursBn, setCfgHoursBn] = useState(currentCfg.officeHoursBn || '');
  const [cfgHoursEn, setCfgHoursEn] = useState(currentCfg.officeHoursEn || '');
  const [cfgAwayBn, setCfgAwayBn] = useState(currentCfg.agentAwayNoteBn || '');
  const [cfgAwayEn, setCfgAwayEn] = useState(currentCfg.agentAwayNoteEn || '');
  const [cfgCanned, setCfgCanned] = useState<SupportQuickReply[]>(
    currentCfg.cannedReplies?.length ? currentCfg.cannedReplies : DEFAULT_CANNED_REPLIES
  );
  const [newQuickLabel, setNewQuickLabel] = useState('');
  const [newQuickText, setNewQuickText] = useState('');
  const [savingCfg, setSavingCfg] = useState(false);

  const cannedReplies = useMemo(
    () =>
      settings.supportConfig?.cannedReplies?.length
        ? settings.supportConfig.cannedReplies
        : DEFAULT_CANNED_REPLIES,
    [settings.supportConfig?.cannedReplies]
  );

  const filteredThreads = useMemo(() => {
    const q = search.trim().toLowerCase();
    return threads.filter((th) => {
      if (filter !== 'all' && th.status !== filter) return false;
      if (!q) return true;
      return (
        th.customerName.toLowerCase().includes(q) ||
        (th.customerPhone || '').toLowerCase().includes(q) ||
        th.lastMessage.toLowerCase().includes(q)
      );
    });
  }, [threads, filter, search]);

  const selectedThread = useMemo(
    () => threads.find((th) => th.id === selectedId) || null,
    [threads, selectedId]
  );

  // Auto-select first thread if none selected
  useEffect(() => {
    if (!selectedId && filteredThreads.length > 0) {
      setSelectedId(filteredThreads[0].id);
    }
  }, [filteredThreads, selectedId]);

  // Subscribe to selected thread's messages
  useEffect(() => {
    if (!selectedId) {
      setMessages([]);
      return;
    }
    const unsub = subscribeSupportMessages(
      selectedId,
      (rows) => setMessages(rows),
      () => null
    );
    return () => unsub();
  }, [selectedId]);

  // Clear admin unread count when viewing thread
  useEffect(() => {
    if (selectedThread && (selectedThread.unreadByAdmin || 0) > 0) {
      void markSupportThreadRead(selectedThread.id, 'admin');
    }
  }, [selectedThread?.id, selectedThread?.unreadByAdmin]);

  useEffect(() => {
    requestAnimationFrame(() => {
      if (scrollRef.current) {
        scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
      }
    });
  }, [messages.length, selectedId]);

  const counts = useMemo(() => {
    return {
      all: threads.length,
      waiting_agent: threads.filter((x) => x.status === 'waiting_agent').length,
      agent_active: threads.filter((x) => x.status === 'agent_active').length,
      resolved: threads.filter((x) => x.status === 'resolved').length,
      unread: threads.reduce((s, x) => s + (x.unreadByAdmin || 0), 0),
    };
  }, [threads]);

  const handleSendReply = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!selectedThread || !reply.trim() || sending) return;
    setSending(true);
    try {
      await sendSupportMessage({
        threadId: selectedThread.id,
        sender: 'agent',
        senderName: lang === 'bn' ? settings.businessNameBn || settings.businessName : settings.businessName,
        text: reply.trim(),
        nextStatus: 'agent_active',
        incrementCustomerUnread: true,
      });
      setReply('');
      onStatus?.(t(lang, 'রিপ্লাই পাঠানো হয়েছে।', 'Reply sent.'));
    } catch {
      onStatus?.(t(lang, 'রিপ্লাই পাঠাতে সমস্যা হয়েছে।', 'Failed to send reply.'));
    } finally {
      setSending(false);
    }
  };

  const handleChangeStatus = async (status: SupportThreadStatus) => {
    if (!selectedThread) return;
    await updateSupportThreadStatus(selectedThread.id, status);
    onStatus?.(
      status === 'resolved'
        ? t(lang, 'চ্যাটটি সমাধান হিসেবে চিহ্নিত হয়েছে।', 'Marked as resolved.')
        : t(lang, 'চ্যাটটি পুনরায় খোলা হয়েছে।', 'Conversation reopened.')
    );
  };

  const handleDeleteThread = async (threadId: string) => {
    await deleteSupportThread(threadId);
    setConfirmDeleteId(null);
    if (selectedId === threadId) {
      setSelectedId(null);
      setMessages([]);
    }
    onStatus?.(t(lang, 'কথোপকথন মুছে ফেলা হয়েছে।', 'Conversation deleted.'));
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingCfg(true);
    try {
      const next: BusinessSettings = {
        ...settings,
        supportConfig: {
          enabled: cfgEnabled,
          welcomeMessageBn: cfgWelcomeBn.trim(),
          welcomeMessageEn: cfgWelcomeEn.trim(),
          officeHoursBn: cfgHoursBn.trim(),
          officeHoursEn: cfgHoursEn.trim(),
          agentAwayNoteBn: cfgAwayBn.trim(),
          agentAwayNoteEn: cfgAwayEn.trim(),
          cannedReplies: cfgCanned,
        },
        updatedAt: new Date().toISOString(),
      };
      await onSaveSettings(next);
      onStatus?.(t(lang, 'লাইভ সাপোর্ট সেটিংস সেভ হয়েছে।', 'Support chat settings saved.'));
    } finally {
      setSavingCfg(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0F1F1A] flex items-center gap-2">
            <Headphones className="w-6 h-6 text-[#0B6E52]" />
            {t(lang, 'নিজস্ব লাইভ কাস্টমার সাপোর্ট', 'Private Live Support Inbox')}
          </h1>
          <p className="text-xs text-[#4C635A] mt-0.5">
            {t(
              lang,
              'সম্পূর্ণ বিনামূল্যে ও ব্যক্তিগত — স্মার্ট অটো-রিপ্লাই (ওয়েবসাইটের তথ্যসহ) + সরাসরি লাইভ এজেন্ট চ্যাট।',
              '100% private & free — instant website-data auto-replies plus live agent chat.'
            )}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setView('inbox')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors ${
              view === 'inbox'
                ? 'bg-[#0B6E52] text-white border-[#0B6E52]'
                : 'bg-white text-[#0F1F1A] border-[#D8E3DE] hover:bg-[#F3F7F5]'
            }`}
          >
            {t(lang, `ইনবক্স (${counts.unread})`, `Inbox (${counts.unread})`)}
          </button>
          <button
            type="button"
            onClick={() => setView('config')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors ${
              view === 'config'
                ? 'bg-[#0B6E52] text-white border-[#0B6E52]'
                : 'bg-white text-[#0F1F1A] border-[#D8E3DE] hover:bg-[#F3F7F5]'
            }`}
          >
            <Settings2 className="w-4 h-4" />
            {t(lang, 'বট ও দ্রুত রিপ্লাই সেটিংস', 'Bot & Quick Replies')}
          </button>
        </div>
      </div>

      {/* KPI Summary */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 tabular-nums">
        <div className="bg-white border border-[#D8E3DE] rounded-xl p-4">
          <p className="text-xs text-[#4C635A]">{t(lang, 'অপঠিত মেসেজ', 'Unread')}</p>
          <p className="text-2xl font-bold text-red-600 mt-1">{counts.unread}</p>
        </div>
        <div className="bg-white border border-[#D8E3DE] rounded-xl p-4">
          <p className="text-xs text-[#4C635A]">{t(lang, 'এজেন্টের অপেক্ষায়', 'Waiting Agent')}</p>
          <p className="text-2xl font-bold text-amber-600 mt-1">{counts.waiting_agent}</p>
        </div>
        <div className="bg-white border border-[#D8E3DE] rounded-xl p-4">
          <p className="text-xs text-[#4C635A]">{t(lang, 'সক্রিয় চ্যাট', 'Active Chats')}</p>
          <p className="text-2xl font-bold text-[#0B6E52] mt-1">{counts.agent_active}</p>
        </div>
        <div className="bg-white border border-[#D8E3DE] rounded-xl p-4">
          <p className="text-xs text-[#4C635A]">{t(lang, 'মোট কথোপকথন', 'Total Threads')}</p>
          <p className="text-2xl font-bold text-[#0F1F1A] mt-1">{counts.all}</p>
        </div>
      </div>

      {view === 'inbox' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 min-h-[560px]">
          {/* Thread List Panel */}
          <div className="lg:col-span-4 bg-white border border-[#D8E3DE] rounded-2xl flex flex-col overflow-hidden">
            <div className="p-3 border-b border-[#EDF2F0] space-y-2.5">
              <div className="relative">
                <Search className="w-4 h-4 text-[#6E857C] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={t(lang, 'নাম, ফোন বা মেসেজ খুঁজুন...', 'Search name, phone, message...')}
                  className="w-full pl-9 pr-3 py-2 text-xs border border-[#D8E3DE] rounded-lg focus:outline-none focus:border-[#0B6E52]"
                />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    ['all', t(lang, 'সব', 'All')],
                    ['waiting_agent', t(lang, 'অপেক্ষমান', 'Waiting')],
                    ['agent_active', t(lang, 'সক্রিয়', 'Active')],
                    ['resolved', t(lang, 'সমাধান', 'Resolved')],
                  ] as [StatusFilter, string][]
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setFilter(key)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors ${
                      filter === key
                        ? 'bg-[#064030] text-white border-[#064030]'
                        : 'bg-white text-[#4C635A] border-[#D8E3DE] hover:bg-[#F3F7F5]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-[#EDF2F0] max-h-[500px]">
              {filteredThreads.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#6E857C]">
                  <MessageCircle className="w-8 h-8 mx-auto mb-2 opacity-40" />
                  {t(lang, 'কোনো কাস্টমার চ্যাট পাওয়া যায়নি।', 'No support chats yet.')}
                </div>
              ) : (
                filteredThreads.map((th) => {
                  const meta = STATUS_META[th.status] || STATUS_META.bot;
                  const active = th.id === selectedId;
                  return (
                    <button
                      key={th.id}
                      type="button"
                      onClick={() => setSelectedId(th.id)}
                      className={`w-full text-left p-3.5 transition-colors ${
                        active ? 'bg-[#E5F4EE]/70' : 'hover:bg-[#F6FAF8]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <p className="text-sm font-bold text-[#0F1F1A] truncate">
                              {th.customerName}
                            </p>
                            {th.authMethod === 'guest' && (
                              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                                {t(lang, 'গেস্ট', 'Guest')}
                              </span>
                            )}
                            {th.authMethod === 'phone' && (
                              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-50 text-[#0B6E52]">
                                {t(lang, 'ফোন', 'Phone')}
                              </span>
                            )}
                          </div>
                          {th.customerPhone && (
                            <p className="text-[11px] text-[#4C635A] mt-0.5">{th.customerPhone}</p>
                          )}
                        </div>
                        <div className="flex flex-col items-end gap-1 shrink-0">
                          <span className={`text-[10px] font-semibold px-2 py-0.5 rounded border ${meta.cls}`}>
                            {lang === 'bn' ? meta.bn : meta.en}
                          </span>
                          {(th.unreadByAdmin || 0) > 0 && (
                            <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center">
                              {th.unreadByAdmin}
                            </span>
                          )}
                        </div>
                      </div>
                      <p className="text-xs text-[#4C635A] truncate mt-1.5">{th.lastMessage}</p>
                      <p className="text-[10px] text-[#6E857C] mt-1">{formatShortTime(th.updatedAt)}</p>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Active Conversation Panel */}
          <div className="lg:col-span-8 bg-white border border-[#D8E3DE] rounded-2xl flex flex-col overflow-hidden min-h-[540px]">
            {!selectedThread ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center p-8 text-[#6E857C]">
                <Headphones className="w-10 h-10 mb-3 opacity-40" />
                <p className="text-sm font-semibold text-[#0F1F1A]">
                  {t(lang, 'বাম পাশ থেকে একটি চ্যাট নির্বাচন করুন', 'Select a conversation from the left')}
                </p>
                <p className="text-xs mt-1 max-w-sm">
                  {t(
                    lang,
                    'কোনো কাস্টমার ওয়েবসাইটের চ্যাট বক্স থেকে "লাইভ এজেন্ট" নির্বাচন করলে সাথে সাথে এখানে দেখা যাবে।',
                    'When a customer requests a Live Agent from the storefront chat widget, their conversation appears here in real time.'
                  )}
                </p>
              </div>
            ) : (
              <>
                {/* Conversation Header */}
                <div className="px-4 py-3 border-b border-[#D8E3DE] bg-[#F6FAF8] flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold text-[#0F1F1A] flex items-center gap-2">
                      {selectedThread.customerName}
                      <span
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded border ${
                          (STATUS_META[selectedThread.status] || STATUS_META.bot).cls
                        }`}
                      >
                        {lang === 'bn'
                          ? (STATUS_META[selectedThread.status] || STATUS_META.bot).bn
                          : (STATUS_META[selectedThread.status] || STATUS_META.bot).en}
                      </span>
                    </p>
                    {selectedThread.customerPhone && (
                      <a
                        href={`tel:${selectedThread.customerPhone.replace(/[^\d+]/g, '')}`}
                        className="inline-flex items-center gap-1 text-xs text-[#0B6E52] hover:underline mt-0.5"
                      >
                        <Phone className="w-3.5 h-3.5" />
                        {selectedThread.customerPhone}
                      </a>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    {selectedThread.status !== 'resolved' ? (
                      <button
                        type="button"
                        onClick={() => void handleChangeStatus('resolved')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-50 text-[#0B6E52] border border-[#B9D4C8] text-xs font-semibold hover:bg-[#E5F4EE]"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {t(lang, 'সমাধান', 'Resolve')}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void handleChangeStatus('agent_active')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white text-[#0F1F1A] border border-[#D8E3DE] text-xs font-semibold hover:bg-[#F3F7F5]"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        {t(lang, 'পুনরায় খুলুন', 'Reopen')}
                      </button>
                    )}

                    {confirmDeleteId === selectedThread.id ? (
                      <div className="inline-flex items-center gap-1 bg-red-50 border border-red-200 rounded-lg px-2 py-1">
                        <button
                          type="button"
                          onClick={() => void handleDeleteThread(selectedThread.id)}
                          className="text-[11px] font-bold text-red-700 hover:underline px-1"
                        >
                          {t(lang, 'হ্যাঁ, মুছুন', 'Confirm')}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="text-[#4C635A] hover:text-[#0F1F1A]"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(selectedThread.id)}
                        title={t(lang, 'কথোপকথন মুছুন', 'Delete thread')}
                        className="p-1.5 rounded-lg border border-[#D8E3DE] text-red-600 hover:bg-red-50"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Messages Feed */}
                <div
                  ref={scrollRef}
                  className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#F9FCFB] max-h-[380px]"
                >
                  {messages.length === 0 ? (
                    <p className="text-xs text-[#6E857C] text-center py-10">
                      {t(lang, 'এখনো কোনো মেসেজ নেই।', 'No messages yet.')}
                    </p>
                  ) : (
                    messages.map((m) => {
                      const isAgent = m.sender === 'agent';
                      const isBot = m.sender === 'bot';
                      return (
                        <div
                          key={m.id}
                          className={`flex flex-col ${isAgent ? 'items-end' : 'items-start'}`}
                        >
                          <span className="text-[10px] text-[#6E857C] mb-1 px-1 flex items-center gap-1">
                            {isBot && <Bot className="w-3 h-3 text-[#0B6E52]" />}
                            {isAgent && <Headphones className="w-3 h-3 text-[#0B6E52]" />}
                            {m.senderName} · {formatShortTime(m.createdAt)}
                          </span>
                          <div
                            className={`max-w-[80%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-line break-words ${
                              isAgent
                                ? 'bg-[#0B6E52] text-white rounded-br-sm'
                                : isBot
                                  ? 'bg-[#EDF5F1] border border-[#D8E3DE] text-[#0F1F1A] rounded-bl-sm'
                                  : 'bg-white border border-[#D8E3DE] text-[#0F1F1A] rounded-bl-sm shadow-sm'
                            }`}
                          >
                            {m.text}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                {/* 1-click Canned Quick Replies */}
                <div className="px-3 pt-2.5 pb-1.5 border-t border-[#EDF2F0] bg-white flex flex-wrap gap-1.5">
                  {cannedReplies.map((q, idx) => (
                    <button
                      key={`${q.labelBn}-${idx}`}
                      type="button"
                      onClick={() => setReply(q.textBn)}
                      className="px-2.5 py-1 rounded-md text-[11px] font-semibold bg-[#F3F7F5] text-[#064030] border border-[#D8E3DE] hover:bg-[#E5F4EE]"
                    >
                      {q.labelBn}
                    </button>
                  ))}
                </div>

                {/* Reply Composer */}
                <form
                  onSubmit={(e) => void handleSendReply(e)}
                  className="p-3 bg-white flex items-center gap-2"
                >
                  <input
                    value={reply}
                    onChange={(e) => setReply(e.target.value)}
                    placeholder={t(lang, 'কাস্টমারকে সরাসরি উত্তর লিখুন...', 'Write your reply to the customer...')}
                    className="flex-1 px-3.5 py-2.5 text-sm border border-[#D8E3DE] rounded-xl focus:outline-none focus:border-[#0B6E52]"
                  />
                  <button
                    type="submit"
                    disabled={!reply.trim() || sending}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#0B6E52] hover:bg-[#064030] disabled:opacity-40 text-white text-sm font-semibold"
                  >
                    <Send className="w-4 h-4" />
                    {t(lang, 'পাঠান', 'Send')}
                  </button>
                </form>
              </>
            )}
          </div>
        </div>
      ) : (
        /* Bot & Quick Reply Settings View */
        <form
          onSubmit={(e) => void handleSaveConfig(e)}
          className="bg-white border border-[#D8E3DE] rounded-2xl p-5 space-y-5"
        >
          <div className="flex items-center justify-between gap-3 border-b border-[#EDF2F0] pb-4">
            <div>
              <h2 className="text-base font-bold text-[#0F1F1A]">
                {t(lang, 'কাস্টমার সাপোর্ট চ্যাট সেটিংস', 'Support Chat Settings')}
              </h2>
              <p className="text-xs text-[#4C635A] mt-0.5">
                {t(
                  lang,
                  'স্বাগতম মেসেজ, খোলা থাকার সময় ও আপনার এক-ক্লিক দ্রুত রিপ্লাই পরিবর্তন করুন।',
                  'Customize welcome message, office hours, away note, and 1-click canned replies.'
                )}
              </p>
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#0F1F1A] cursor-pointer">
              <input
                type="checkbox"
                checked={cfgEnabled}
                onChange={(e) => setCfgEnabled(e.target.checked)}
                className="accent-[#0B6E52] w-4 h-4"
              />
              {t(lang, 'ওয়েবসাইটে চালু রাখুন', 'Show on storefront')}
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="space-y-1">
              <span className="text-xs font-semibold text-[#0F1F1A]">
                {t(lang, 'স্বাগতম মেসেজ (বাংলা)', 'Welcome Message (BN)')}
              </span>
              <textarea
                rows={3}
                value={cfgWelcomeBn}
                onChange={(e) => setCfgWelcomeBn(e.target.value)}
                placeholder="আসসালামু আলাইকুম! রুবাইয়া ফার্মেসিতে স্বাগতম..."
                className="w-full px-3 py-2 text-xs border border-[#D8E3DE] rounded-lg focus:outline-none focus:border-[#0B6E52]"
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-semibold text-[#0F1F1A]">
                {t(lang, 'Welcome Message (English)', 'Welcome Message (EN)')}
              </span>
              <textarea
                rows={3}
                value={cfgWelcomeEn}
                onChange={(e) => setCfgWelcomeEn(e.target.value)}
                placeholder="Welcome to Rubaiya Pharmacy..."
                className="w-full px-3 py-2 text-xs border border-[#D8E3DE] rounded-lg focus:outline-none focus:border-[#0B6E52]"
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-semibold text-[#0F1F1A]">
                {t(lang, 'খোলা থাকার সময় (বাংলা)', 'Office Hours (BN)')}
              </span>
              <input
                value={cfgHoursBn}
                onChange={(e) => setCfgHoursBn(e.target.value)}
                placeholder="প্রতিদিন সকাল ৯টা – রাত ১০টা"
                className="w-full px-3 py-2 text-xs border border-[#D8E3DE] rounded-lg focus:outline-none focus:border-[#0B6E52]"
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-semibold text-[#0F1F1A]">
                {t(lang, 'Office Hours (English)', 'Office Hours (EN)')}
              </span>
              <input
                value={cfgHoursEn}
                onChange={(e) => setCfgHoursEn(e.target.value)}
                placeholder="Daily 9:00 AM – 10:00 PM"
                className="w-full px-3 py-2 text-xs border border-[#D8E3DE] rounded-lg focus:outline-none focus:border-[#0B6E52]"
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-semibold text-[#0F1F1A]">
                {t(lang, 'লাইভ এজেন্ট অপেক্ষার বার্তা (বাংলা)', 'Waiting for Agent Note (BN)')}
              </span>
              <textarea
                rows={2}
                value={cfgAwayBn}
                onChange={(e) => setCfgAwayBn(e.target.value)}
                placeholder="আপনার বার্তাটি পৌঁছে গেছে, একটু পরই রিপ্লাই পাবেন।"
                className="w-full px-3 py-2 text-xs border border-[#D8E3DE] rounded-lg focus:outline-none focus:border-[#0B6E52]"
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-semibold text-[#0F1F1A]">
                {t(lang, 'Waiting for Agent Note (English)', 'Waiting for Agent Note (EN)')}
              </span>
              <textarea
                rows={2}
                value={cfgAwayEn}
                onChange={(e) => setCfgAwayEn(e.target.value)}
                placeholder="Our pharmacy agent will reply shortly."
                className="w-full px-3 py-2 text-xs border border-[#D8E3DE] rounded-lg focus:outline-none focus:border-[#0B6E52]"
              />
            </label>
          </div>

          <div className="space-y-3 pt-2 border-t border-[#EDF2F0]">
            <h3 className="text-sm font-bold text-[#0F1F1A]">
              {t(lang, 'এজেন্টের ১-ক্লিক দ্রুত রিপ্লাই', 'Agent 1-Click Canned Replies')}
            </h3>
            <div className="space-y-2">
              {cfgCanned.map((item, idx) => (
                <div
                  key={idx}
                  className="flex flex-col sm:flex-row sm:items-center gap-2 bg-[#F6FAF8] border border-[#D8E3DE] rounded-xl p-2.5"
                >
                  <span className="text-xs font-bold text-[#064030] sm:w-36 shrink-0">
                    {item.labelBn}
                  </span>
                  <span className="text-xs text-[#4C635A] flex-1">{item.textBn}</span>
                  <button
                    type="button"
                    onClick={() => setCfgCanned((prev) => prev.filter((_, i) => i !== idx))}
                    className="text-red-600 hover:bg-red-50 p-1.5 rounded-lg self-end sm:self-auto"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              <input
                value={newQuickLabel}
                onChange={(e) => setNewQuickLabel(e.target.value)}
                placeholder={t(lang, 'বাটনের নাম (যেমন: স্টকে আছে)', 'Short label')}
                className="sm:col-span-3 px-3 py-2 text-xs border border-[#D8E3DE] rounded-lg"
              />
              <input
                value={newQuickText}
                onChange={(e) => setNewQuickText(e.target.value)}
                placeholder={t(lang, 'সম্পূর্ণ রিপ্লাই টেক্সট...', 'Full reply text...')}
                className="sm:col-span-7 px-3 py-2 text-xs border border-[#D8E3DE] rounded-lg"
              />
              <button
                type="button"
                onClick={() => {
                  if (!newQuickLabel.trim() || !newQuickText.trim()) return;
                  setCfgCanned((prev) => [
                    ...prev,
                    { labelBn: newQuickLabel.trim(), textBn: newQuickText.trim() },
                  ]);
                  setNewQuickLabel('');
                  setNewQuickText('');
                }}
                className="sm:col-span-2 inline-flex items-center justify-center gap-1 rounded-lg bg-[#064030] text-white text-xs font-semibold py-2"
              >
                <Plus className="w-4 h-4" />
                {t(lang, 'যোগ', 'Add')}
              </button>
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={savingCfg}
              className="px-5 py-2.5 rounded-xl bg-[#0B6E52] hover:bg-[#064030] disabled:opacity-60 text-white text-sm font-semibold"
            >
              {savingCfg
                ? t(lang, 'সেভ হচ্ছে...', 'Saving...')
                : t(lang, 'সেটিংস সেভ করুন', 'Save Settings')}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
