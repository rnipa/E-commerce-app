import { useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Bot,
  Headphones,
  MessageCircle,
  Phone,
  Send,
  ShoppingCart,
  X,
} from 'lucide-react';
import {
  bengaliToAsciiDigits,
  continueAsGuest,
  formatAuthError,
  getFriendlyUserInfo,
} from '../lib/customerAuth';
import { formatBDT, t } from '../lib/i18n';
import {
  generateSupportBotReply,
  getStarterSuggestions,
  getWelcomeMessage,
  type BotSuggestion,
} from '../lib/supportBot';
import {
  ensureCustomerSupportThread,
  markSupportThreadRead,
  sendSupportMessage,
  subscribeCustomerThread,
  subscribeSupportMessages,
  supportThreadIdForUid,
} from '../lib/supportStore';
import type {
  BusinessSettings,
  Coupon,
  DeliveryZone,
  Language,
  Order,
  Product,
  SupportMessage,
  SupportThread,
} from '../lib/types';

interface SupportChatWidgetProps {
  lang: Language;
  settings: BusinessSettings;
  products: Product[];
  zones: DeliveryZone[];
  coupons: Coupon[];
  customerOrders: Order[];
  user: User | null;
  onAuthChanged?: () => void;
  onAddToCart: (product: Product, qty?: number) => void;
  onOpenProduct: (product: Product) => void;
  onNavigatePage: (page: 'track' | 'offers') => void;
}

interface LocalDisplayMessage {
  id: string;
  sender: 'customer' | 'bot' | 'agent';
  senderName: string;
  text: string;
  createdAt: string;
  matchedProducts?: Product[];
  suggestions?: BotSuggestion[];
}

export function SupportChatWidget({
  lang,
  settings,
  products,
  zones,
  coupons,
  customerOrders,
  user,
  onAuthChanged,
  onAddToCart,
  onOpenProduct,
  onNavigatePage,
}: SupportChatWidgetProps) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [thread, setThread] = useState<SupportThread | null>(null);
  const [remoteMessages, setRemoteMessages] = useState<SupportMessage[]>([]);
  const [localMessages, setLocalMessages] = useState<LocalDisplayMessage[]>([]);
  const [localExtras, setLocalExtras] = useState<
    Record<string, { matchedProducts?: Product[]; suggestions?: BotSuggestion[] }>
  >({});
  const [handoffOpen, setHandoffOpen] = useState(false);
  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [unreadBadge, setUnreadBadge] = useState(0);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const enabled = settings.supportConfig?.enabled !== false;
  const userInfo = useMemo(() => (user ? getFriendlyUserInfo(user) : null), [user]);
  const threadId = user ? supportThreadIdForUid(user.uid) : null;

  // Prefill handoff form from profile
  useEffect(() => {
    if (userInfo) {
      if (!guestName && userInfo.name && !userInfo.isGuest) {
        setGuestName(userInfo.name);
      }
      if (!guestPhone && userInfo.phone) {
        setGuestPhone(userInfo.phone);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.uid]);

  // Real-time subscription when signed in
  useEffect(() => {
    if (!threadId) {
      setThread(null);
      setRemoteMessages([]);
      setUnreadBadge(0);
      return;
    }
    const unsubThread = subscribeCustomerThread(
      threadId,
      (tDoc) => {
        setThread(tDoc);
        if (tDoc) {
          setUnreadBadge(tDoc.unreadByCustomer || 0);
          if (open && (tDoc.unreadByCustomer || 0) > 0) {
            void markSupportThreadRead(threadId, 'customer');
          }
        } else {
          setUnreadBadge(0);
        }
      },
      () => {
        // Ignore offline/uncreated thread errors silently
      }
    );
    return () => unsubThread();
  }, [threadId, open]);

  useEffect(() => {
    if (!threadId || !thread) {
      setRemoteMessages([]);
      return;
    }
    const unsubMsgs = subscribeSupportMessages(
      threadId,
      (msgs) => setRemoteMessages(msgs),
      () => null
    );
    return () => unsubMsgs();
  }, [threadId, thread?.id]);

  // Clear customer unread when opening widget
  useEffect(() => {
    if (open && threadId && thread && (thread.unreadByCustomer || 0) > 0) {
      void markSupportThreadRead(threadId, 'customer');
    }
  }, [open, threadId, thread?.unreadByCustomer]);

  // Welcome message seeded locally on first open when no remote history
  const displayMessages: LocalDisplayMessage[] = useMemo(() => {
    const welcome: LocalDisplayMessage = {
      id: 'welcome-static',
      sender: 'bot',
      senderName: lang === 'bn' ? 'স্মার্ট অ্যাসিস্ট্যান্ট' : 'Smart Assistant',
      text: getWelcomeMessage(settings, lang),
      createdAt: '',
      suggestions: getStarterSuggestions(lang),
    };
    if (thread && remoteMessages.length > 0) {
      const merged = remoteMessages.map((m) => ({
        id: m.id,
        sender: m.sender,
        senderName: m.senderName,
        text: m.text,
        createdAt: m.createdAt,
        matchedProducts: localExtras[m.id]?.matchedProducts,
        suggestions: localExtras[m.id]?.suggestions,
      }));
      return [welcome, ...merged, ...localMessages];
    }
    return [welcome, ...localMessages];
  }, [thread, remoteMessages, localMessages, localExtras, settings, lang]);

  // Auto-scroll on new messages
  useEffect(() => {
    if (!open) return;
    requestAnimationFrame(() => {
      if (scrollRef.current) {
        scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
      }
    });
  }, [displayMessages.length, handoffOpen, open]);

  if (!enabled) return null;

  const isLiveMode = thread?.status === 'waiting_agent' || thread?.status === 'agent_active';

  const handleSendText = async (rawText: string) => {
    const text = rawText.trim();
    if (!text || busy) return;
    setErrorMsg('');
    setInput('');

    // If live agent conversation is active/waiting and synced in Firestore, send straight to Admin Inbox!
    if (thread && user && threadId && isLiveMode) {
      setBusy(true);
      try {
        await sendSupportMessage({
          threadId,
          sender: 'customer',
          senderName: guestName.trim() || userInfo?.name || (lang === 'bn' ? 'গ্রাহক' : 'Customer'),
          customerPhone: guestPhone.trim() || userInfo?.phone || undefined,
          text,
          nextStatus: thread.status,
          incrementAdminUnread: true,
        });
      } catch {
        setErrorMsg(
          lang === 'bn'
            ? 'মেসেজ পাঠাতে সমস্যা হয়েছে। অনুগ্রহ করে ইন্টারনেট সংযোগ যাচাই করুন।'
            : 'Could not send message. Please check your internet connection.'
        );
      } finally {
        setBusy(false);
      }
      return;
    }

    // Otherwise run the instant ZERO-COST website-data smart bot!
    const now = new Date().toISOString();
    const userMsgId = `loc-u-${Date.now()}`;
    const botReply = generateSupportBotReply(text, {
      lang,
      settings,
      products,
      zones,
      coupons,
      customerOrders,
    });
    const botMsgId = `loc-b-${Date.now() + 1}`;

    setLocalMessages((prev) => [
      ...prev,
      {
        id: userMsgId,
        sender: 'customer',
        senderName: lang === 'bn' ? 'আপনি' : 'You',
        text,
        createdAt: now,
      },
      {
        id: botMsgId,
        sender: 'bot',
        senderName: lang === 'bn' ? 'স্মার্ট অ্যাসিস্ট্যান্ট' : 'Smart Assistant',
        text: botReply.text,
        createdAt: now,
        matchedProducts: botReply.matchedProducts,
        suggestions: botReply.suggestions,
      },
    ]);

    if (botReply.triggerLiveAgent) {
      setHandoffOpen(true);
    }
  };

  const handleSuggestionClick = (s: BotSuggestion) => {
    if (s.action === 'live_agent') {
      setHandoffOpen(true);
      return;
    }
    if (s.action === 'open_track') {
      setOpen(false);
      onNavigatePage('track');
      return;
    }
    if (s.action === 'open_offers') {
      setOpen(false);
      onNavigatePage('offers');
      return;
    }
    if (s.value) {
      void handleSendText(s.value);
    }
  };

  const handleConnectLiveAgent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setErrorMsg('');

    const finalName = guestName.trim() || userInfo?.name || (lang === 'bn' ? 'গ্রাহক' : 'Customer');
    const cleanPhone = bengaliToAsciiDigits(guestPhone).replace(/[^\d+]/g, '');

    setBusy(true);
    try {
      let activeUser = user;
      if (!activeUser) {
        activeUser = await continueAsGuest();
        onAuthChanged?.();
      }
      const info = getFriendlyUserInfo(activeUser);
      const tId = supportThreadIdForUid(activeUser.uid);

      // Build brief summary of recent local bot Q&A so the admin has full context
      const recentCustomerNotes = localMessages
        .filter((m) => m.sender === 'customer')
        .slice(-3)
        .map((m) => m.text)
        .join(' | ');

      const firstMsg = recentCustomerNotes
        ? lang === 'bn'
          ? `লাইভ এজেন্ট সাপোর্ট অনুরোধ। পূর্ববর্তী প্রশ্ন: ${recentCustomerNotes}`
          : `Live agent requested. Previous questions: ${recentCustomerNotes}`
        : lang === 'bn'
          ? 'লাইভ এজেন্টের সাথে সরাসরি কথা বলতে চাই।'
          : 'I would like to chat with a live pharmacy agent.';

      const ensured = await ensureCustomerSupportThread({
        threadId: tId,
        customerUid: activeUser.uid,
        customerName: finalName,
        customerPhone: cleanPhone || info.phone || undefined,
        authMethod: info.method || undefined,
        initialStatus: 'waiting_agent',
        initialMessage: firstMsg,
        initialSender: 'customer',
      });

      await sendSupportMessage({
        threadId: tId,
        sender: 'customer',
        senderName: finalName,
        customerName: finalName,
        customerPhone: cleanPhone || info.phone || undefined,
        authMethod: info.method || undefined,
        text: firstMsg,
        nextStatus: 'waiting_agent',
        incrementAdminUnread: true,
      });

      const awayNote =
        lang === 'bn'
          ? settings.supportConfig?.agentAwayNoteBn?.trim() ||
            'আপনার বার্তাটি আমাদের এডমিন প্যানেলে পৌঁছে গেছে! আমাদের ফার্মেসি এজেন্ট কিছুক্ষণের মধ্যেই এখানে রিপ্লাই দেবেন। এখন চাইলে আপনার বিস্তারিত প্রশ্ন লিখে রাখতে পারেন।'
          : settings.supportConfig?.agentAwayNoteEn?.trim() ||
            'Your request has been sent to our admin team! A pharmacy agent will reply right here shortly. Feel free to type your detailed question now.';

      await sendSupportMessage({
        threadId: tId,
        sender: 'bot',
        senderName: lang === 'bn' ? 'স্মার্ট অ্যাসিস্ট্যান্ট' : 'Smart Assistant',
        text: awayNote,
        nextStatus: 'waiting_agent',
      });

      setThread(ensured);
      setLocalMessages([]);
      setLocalExtras({});
      setHandoffOpen(false);
    } catch (err) {
      setErrorMsg(formatAuthError(err, lang));
    } finally {
      setBusy(false);
    }
  };

  const storeName =
    lang === 'bn' ? settings.businessNameBn || settings.businessName : settings.businessName;

  return (
    <div className="fixed left-4 bottom-20 md:bottom-6 z-40 no-print">
      {/* Floating Launcher Button */}
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={t(lang, 'কাস্টমার সাপোর্ট চ্যাট', 'Customer Support Chat')}
          className="relative inline-flex items-center gap-2 rounded-2xl bg-[#0B6E52] hover:bg-[#064030] text-white px-4 py-3 shadow-xl shadow-[#064030]/25 transition-all active:scale-95"
        >
          <MessageCircle className="w-5 h-5" />
          <span className="text-sm font-semibold hidden sm:inline">
            {t(lang, 'লাইভ সাপোর্ট', 'Live Support')}
          </span>
          {unreadBadge > 0 && (
            <span className="absolute -top-1.5 -right-1.5 min-w-[20px] h-5 px-1 rounded-full bg-red-600 text-white text-[11px] font-bold flex items-center justify-center shadow">
              {unreadBadge > 9 ? '9+' : unreadBadge}
            </span>
          )}
        </button>
      )}

      {/* Expanded Chat Panel */}
      {open && (
        <div className="w-[calc(100vw-2rem)] max-w-[380px] h-[520px] max-h-[calc(100vh-7rem)] bg-white border border-[#D8E3DE] rounded-2xl shadow-2xl shadow-[#064030]/20 flex flex-col overflow-hidden">
          {/* Header */}
          <div className="bg-[#064030] text-white px-4 py-3 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-[#0B6E52] flex items-center justify-center shrink-0">
                {isLiveMode ? (
                  <Headphones className="w-5 h-5 text-white" />
                ) : (
                  <Bot className="w-5 h-5 text-white" />
                )}
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold truncate">{storeName}</p>
                <p className="text-[11px] text-[#C8E8DC] flex items-center gap-1.5">
                  <span
                    className={`w-2 h-2 rounded-full ${
                      thread?.status === 'agent_active'
                        ? 'bg-emerald-400'
                        : thread?.status === 'waiting_agent'
                          ? 'bg-amber-300'
                          : 'bg-emerald-300'
                    }`}
                  />
                  {thread?.status === 'agent_active'
                    ? t(lang, 'লাইভ এজেন্ট যুক্ত আছেন', 'Live Agent connected')
                    : thread?.status === 'waiting_agent'
                      ? t(lang, 'এজেন্টের অপেক্ষায়...', 'Waiting for agent...')
                      : t(lang, 'অটো সাপোর্ট ও লাইভ এজেন্ট', 'Instant Support & Live Agent')}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label={t(lang, 'বন্ধ করুন', 'Close chat')}
              className="w-8 h-8 rounded-lg hover:bg-white/15 flex items-center justify-center transition-colors shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Messages Feed */}
          <div
            ref={scrollRef}
            className="flex-1 overflow-y-auto px-3.5 py-3 space-y-3 bg-[#F6FAF8]"
          >
            {displayMessages.map((msg) => {
              const isCustomer = msg.sender === 'customer';
              const isAgent = msg.sender === 'agent';
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isCustomer ? 'items-end' : 'items-start'}`}
                >
                  {!isCustomer && (
                    <span className="text-[10px] font-semibold text-[#4C635A] mb-1 px-1 flex items-center gap-1">
                      {isAgent ? (
                        <Headphones className="w-3 h-3 text-[#0B6E52]" />
                      ) : (
                        <Bot className="w-3 h-3 text-[#0B6E52]" />
                      )}
                      {isAgent
                        ? t(lang, 'ফার্মেসি এজেন্ট', 'Pharmacy Agent')
                        : msg.senderName}
                    </span>
                  )}
                  <div
                    className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed whitespace-pre-line break-words ${
                      isCustomer
                        ? 'bg-[#0B6E52] text-white rounded-br-sm'
                        : isAgent
                          ? 'bg-[#E5F4EE] border border-[#0B6E52]/30 text-[#064030] rounded-bl-sm'
                          : 'bg-white border border-[#D8E3DE] text-[#0F1F1A] rounded-bl-sm shadow-sm'
                    }`}
                  >
                    {msg.text}
                  </div>

                  {/* Inline Live Product Cards from Store Catalog */}
                  {msg.matchedProducts && msg.matchedProducts.length > 0 && (
                    <div className="mt-2 w-full max-w-[92%] space-y-1.5">
                      {msg.matchedProducts.map((p) => {
                        const sellable = Math.max(0, p.availableStock - p.reservedStock);
                        const price =
                          p.discountPrice && p.discountPrice < p.sellingPrice
                            ? p.discountPrice
                            : p.sellingPrice;
                        return (
                          <div
                            key={p.id}
                            className="bg-white border border-[#D8E3DE] rounded-xl p-2 flex items-center justify-between gap-2 shadow-sm"
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setOpen(false);
                                onOpenProduct(p);
                              }}
                              className="text-left min-w-0 flex-1"
                            >
                              <p className="text-xs font-semibold text-[#0F1F1A] truncate">
                                {lang === 'bn' && p.bnName ? p.bnName : p.name}
                              </p>
                              <p className="text-[11px] text-[#4C635A] tabular-nums">
                                {formatBDT(price)} ·{' '}
                                <span
                                  className={
                                    sellable > 0 ? 'text-[#0B6E52] font-semibold' : 'text-red-600'
                                  }
                                >
                                  {sellable > 0
                                    ? t(lang, `স্টক: ${sellable}`, `In stock: ${sellable}`)
                                    : t(lang, 'স্টক শেষ', 'Out of stock')}
                                </span>
                              </p>
                            </button>
                            {sellable > 0 && (
                              <button
                                type="button"
                                onClick={() => onAddToCart(p, 1)}
                                className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-[#0B6E52] hover:bg-[#064030] text-white px-2.5 py-1.5 text-[11px] font-semibold"
                              >
                                <ShoppingCart className="w-3.5 h-3.5" />
                                {t(lang, 'যোগ', 'Add')}
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Quick Suggestions */}
                  {msg.suggestions && msg.suggestions.length > 0 && !isLiveMode && (
                    <div className="mt-2 flex flex-wrap gap-1.5 max-w-[96%]">
                      {msg.suggestions.map((s, idx) => (
                        <button
                          key={`${msg.id}-s-${idx}`}
                          type="button"
                          onClick={() => handleSuggestionClick(s)}
                          className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold border transition-colors ${
                            s.action === 'live_agent'
                              ? 'bg-[#064030] text-white border-[#064030] hover:bg-[#0B6E52]'
                              : 'bg-white text-[#0B6E52] border-[#B9D4C8] hover:bg-[#E5F4EE]'
                          }`}
                        >
                          {s.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}

            {/* Live Agent Escalation Inline Card */}
            {handoffOpen && (
              <form
                onSubmit={handleConnectLiveAgent}
                className="bg-white border border-[#0B6E52]/40 rounded-xl p-3 space-y-2.5 shadow-sm"
              >
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold text-[#064030] flex items-center gap-1.5">
                    <Headphones className="w-4 h-4 text-[#0B6E52]" />
                    {t(lang, 'লাইভ এজেন্টের সাথে যুক্ত হোন', 'Connect to Live Agent')}
                  </p>
                  <button
                    type="button"
                    onClick={() => setHandoffOpen(false)}
                    className="text-[#6E857C] hover:text-[#0F1F1A]"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <input
                  type="text"
                  required
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  placeholder={t(lang, 'আপনার নাম *', 'Your name *')}
                  className="w-full px-3 py-2 text-xs border border-[#D8E3DE] rounded-lg focus:outline-none focus:border-[#0B6E52]"
                />
                <input
                  type="tel"
                  value={guestPhone}
                  onChange={(e) => setGuestPhone(e.target.value)}
                  placeholder={t(lang, 'মোবাইল নম্বর (ঐচ্ছিক)', 'Phone number (optional)')}
                  className="w-full px-3 py-2 text-xs border border-[#D8E3DE] rounded-lg focus:outline-none focus:border-[#0B6E52]"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full rounded-lg bg-[#0B6E52] hover:bg-[#064030] disabled:opacity-60 text-white py-2 text-xs font-semibold transition-colors"
                >
                  {busy
                    ? t(lang, 'যুক্ত হচ্ছে...', 'Connecting...')
                    : t(lang, 'লাইভ এজেন্টকে জানান', 'Notify Live Agent')}
                </button>
                {settings.phone && (
                  <a
                    href={`tel:${settings.phone.replace(/[^\d+]/g, '')}`}
                    className="flex items-center justify-center gap-1.5 text-[11px] font-medium text-[#0B6E52] hover:underline pt-0.5"
                  >
                    <Phone className="w-3 h-3" />
                    {t(lang, `জরুরি কল: ${settings.phone}`, `Urgent Call: ${settings.phone}`)}
                  </a>
                )}
              </form>
            )}

            {errorMsg && (
              <div className="bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl px-3 py-2">
                {errorMsg}
              </div>
            )}
          </div>

          {/* Sticky Live Agent Switch Strip */}
          {!isLiveMode && !handoffOpen && (
            <div className="px-3 py-1.5 bg-[#EDF5F1] border-t border-[#D8E3DE] flex items-center justify-between gap-2 shrink-0">
              <span className="text-[11px] text-[#4C635A] truncate">
                {t(lang, 'সরাসরি কথা বলতে চান?', 'Need a human?')}
              </span>
              <button
                type="button"
                onClick={() => setHandoffOpen(true)}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-[#064030] hover:text-[#0B6E52] whitespace-nowrap"
              >
                <Headphones className="w-3.5 h-3.5" />
                {t(lang, 'লাইভ এজেন্ট', 'Live Agent')}
              </button>
            </div>
          )}

          {/* Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSendText(input);
            }}
            className="p-2.5 bg-white border-t border-[#D8E3DE] flex items-center gap-2 shrink-0"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                isLiveMode
                  ? t(lang, 'এজেন্টকে মেসেজ লিখুন...', 'Write a message to agent...')
                  : t(lang, 'ওষুধের নাম বা প্রশ্ন লিখুন...', 'Type medicine name or question...')
              }
              className="flex-1 min-w-0 px-3 py-2 text-sm border border-[#D8E3DE] rounded-xl focus:outline-none focus:border-[#0B6E52]"
            />
            <button
              type="submit"
              disabled={!input.trim() || busy}
              aria-label={t(lang, 'পাঠান', 'Send')}
              className="w-10 h-10 rounded-xl bg-[#0B6E52] hover:bg-[#064030] disabled:opacity-40 text-white flex items-center justify-center shrink-0 transition-colors"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
