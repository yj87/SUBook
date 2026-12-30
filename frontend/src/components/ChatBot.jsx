import { useState, useRef, useEffect } from 'react';
import { supabase } from '../supabaseClient';
import aiHead from '../assets/robot-head.png';

const API = 'https://subook.onrender.com';
const REQUEST_TIMEOUT_MS = 10000;

const HISTORY_KEY_PREFIX = 'subook_chat_history:';

const PAYMENT_METHODS_ANSWER = `We support the following **4 payment methods** via HitPay:\n\n1. **DuitNow QR** — scan with any Malaysian banking app\n2. **Touch 'n Go (TNG) eWallet**\n3. **FPX Online Banking** (Maybank2u, CIMB Clicks, Public Bank, RHB, etc.)\n4. **Credit / Debit Card** (Visa, Mastercard)\n\nYou will be redirected to HitPay's secure checkout page after clicking **Proceed to Payment**.`;

const PRESET_ANSWERS = {
  'Venue Recommendations': `Here are the 7 available venues:\n\n1. **Activity Hall** (capacity 20, shared — no approval letter needed)\n2. **Open Space** (capacity 20, shared — no approval letter needed)\n3. **Union Parliament Committee** (capacity 6, shared — no approval letter needed)\n4. **Common Meeting Room** (capacity 13, exclusive — club approval letter needed)\n5. **Dance Studio** (capacity 30, exclusive — club approval letter needed)\n6. **Seminar Hall** (capacity 100, exclusive — club approval letter needed)\n7. **Small Meeting Room** (capacity 13, exclusive — club approval letter needed)\n\nGo to /venues to see details and book.`,
  'Find Upcoming Events': `Check the "Upcoming & ongoing events" section on your dashboard for the latest campus events. You can also click "Events" in the top navigation bar.`,
  'Ask About Booking Fees': `Booking fees depend on venue and duration:\n\n1. **Hourly bookings** use the standard rate (min 1 hr, max 16 hrs)\n2. **Daily bookings** use the whole-day rate (8:00 AM – 12:00 AM, max 7 consecutive days)\n3. A **refundable deposit** is required\n\nClub rates are lower than student rates. SUBook does not offer extra club discounts.`,
  'Check Booking Status': `To check your booking status, open your dashboard → **Booking History**.\n\nStatuses:\n\n1. **Pending Approval** — waiting for MPP\n2. **Approved – Awaiting Payment** — pay within 24 hours\n3. **Payment Submitted** — MPP verifying\n4. **Confirmed** — all done ✅\n5. **Rejected** — view MPP reason in details`,
  'Contact MPP': `You can reach MPP via:\n\n1. **Email:** mpp@utm.my\n2. **Telegram:** t.me/mpputm\n3. **Instagram / X / TikTok:** @mpputm\n4. **Facebook / LinkedIn:** Majlis Perwakilan Pelajar UTM\n\nResponse time: 2 working days. For urgent matters during office hours, use Telegram or Email.`,
  'Report a Lost Item': `To report a lost item, click **"Report Lost Item"** in the sidebar. It opens the official Google Form.`,
};

const PRESET_REDIRECTS = {
  'Venue Recommendations': [{ path: '/venues', label: 'Book Venue' }],
  'Find Upcoming Events': [{ path: '/browse-event', label: 'Browse Events' }],
  'Check Booking Status': [{ path: '/booking-history', label: 'View Booking History' }],
  'Contact MPP': [{ path: '/contact', label: 'Contact MPP' }],
};

const SKIP_PRESET = new Set(['Check Booking Status']);
const PERSONAL_QUERY = /booking status|my booking|check booking|recent booking|my recent|status of my/i;
const FOLLOW_UP = '\n\nIs there anything else I can help you with?';

const QUICK_KEYWORDS = {
  refund: 'Refunds are processed for confirmed bookings after the event, subject to venue condition. Requests must be made **3–4 days** before the booking date. Approved refunds are returned via HitPay within **5–10 business days**. No refunds for no-shows or late cancellations.',
  deposit: 'A **refundable deposit** is required with every booking. It is returned after the event if the venue is in good condition.',
  pay: 'After MPP approves your booking, you have **24 hours** to complete payment. Go to your booking details page and click **"Proceed to Payment"**.',
  payment: 'After MPP approves your booking, you have **24 hours** to complete payment. Go to your booking details page and click **"Proceed to Payment"**.',
  fee: PRESET_ANSWERS['Ask About Booking Fees'],
  fees: PRESET_ANSWERS['Ask About Booking Fees'],
  price: 'Booking fees depend on venue and duration. **Hourly bookings** use the standard rate; **daily bookings** use the whole-day rate (8:00 AM – 12:00 AM).',
  cost: 'Booking fees depend on venue and duration. **Hourly bookings** use the standard rate; **daily bookings** use the whole-day rate (8:00 AM – 12:00 AM).',
  discount: 'SUBook does not currently offer extra club discounts beyond the standard club rate. Standard rates apply: hourly standard rate or whole-day rate (8:00 AM – 12:00 AM), plus a refundable deposit.',
  'club discount': 'SUBook does not currently offer extra club discounts beyond the standard club rate. Standard rates apply.',
  'can have club discount?': 'SUBook does not currently offer extra club discounts beyond the standard club rate. Standard rates apply.',
  book: 'To book a venue:\n\n1. Go to **/venues**\n2. Select a venue, date & time\n3. Upload approval letter (clubs only)\n4. Submit and wait for MPP approval\n5. Pay within 24 hours after approval\n\nBookings require at least **3 calendar days** advance notice.',
  booking: 'To book a venue:\n\n1. Go to **/venues**\n2. Select a venue, date & time\n3. Upload approval letter (clubs only)\n4. Submit and wait for MPP approval\n5. Pay within 24 hours after approval',
  event: PRESET_ANSWERS['Find Upcoming Events'],
  events: PRESET_ANSWERS['Find Upcoming Events'],
  venue: PRESET_ANSWERS['Venue Recommendations'],
  venues: PRESET_ANSWERS['Venue Recommendations'],
  mpp: PRESET_ANSWERS['Contact MPP'],
  contact: PRESET_ANSWERS['Contact MPP'],
  lost: PRESET_ANSWERS['Report a Lost Item'],

  'payment method': PAYMENT_METHODS_ANSWER,
  'payment methods': PAYMENT_METHODS_ANSWER,
  'what payment method': PAYMENT_METHODS_ANSWER,
  'what payment methods': PAYMENT_METHODS_ANSWER,
  'what payment method is supported': PAYMENT_METHODS_ANSWER,
  'what payment methods are supported': PAYMENT_METHODS_ANSWER,
  'what payment methods do you support': PAYMENT_METHODS_ANSWER,
  'what payment do you support': PAYMENT_METHODS_ANSWER,
  'supported payment methods': PAYMENT_METHODS_ANSWER,
  'supported payment method': PAYMENT_METHODS_ANSWER,
  'which payment methods': PAYMENT_METHODS_ANSWER,
  'payment options': PAYMENT_METHODS_ANSWER,
  'payment option': PAYMENT_METHODS_ANSWER,
  'how to pay': 'Click **"Proceed to Payment"** on your booking details page → you\'ll be redirected to HitPay\'s secure checkout. Supported methods: **DuitNow QR, Touch \'n Go (TNG), FPX Online Banking, Credit/Debit Card**.',
  duitnow: 'We accept **DuitNow QR** — scan the QR code on HitPay\'s checkout page using any Malaysian banking app.',
  tng: 'We accept **Touch \'n Go (TNG) eWallet** via HitPay\'s secure checkout page.',
  fpx: 'We accept **FPX Online Banking** (Maybank2u, CIMB Clicks, Public Bank, RHB, etc.) via HitPay.',
  'credit card': 'We accept **Credit / Debit Card** (Visa, Mastercard) via HitPay\'s secure checkout page.',
  'debit card': 'We accept **Credit / Debit Card** (Visa, Mastercard) via HitPay\'s secure checkout page.',

  'activity hall': '**Activity Hall** — capacity 20, shared venue (no approval letter needed). Book at /venues.',
  'open space': '**Open Space** — capacity 20, shared venue (no approval letter needed). Book at /venues.',
  'union parliament committee': '**Union Parliament Committee** — capacity 6, shared venue (no approval letter needed). Book at /venues.',
  'common meeting room': '**Common Meeting Room** — capacity 13, exclusive venue (club approval letter needed). Book at /venues.',
  'dance studio': '**Dance Studio** — capacity 30, exclusive venue (club approval letter needed). Book at /venues.',
  'seminar hall': '**Seminar Hall** — capacity 100, exclusive venue (club approval letter needed). Book at /venues.',
  'small meeting room': '**Small Meeting Room** — capacity 13, exclusive venue (club approval letter needed). Book at /venues.',

  cultural: 'Cultural events — ask me "recommend a cultural event" and I\'ll list matching events from the database.',
  sport: 'Sport events — ask me "recommend a sport event" and I\'ll list matching events from the database.',
  academic: 'Academic events — ask me "recommend an academic event" and I\'ll list matching events from the database.',
  career: 'Career events — ask me "recommend a career event" and I\'ll list matching events from the database.',
  leadership: 'Leadership events — ask me "recommend a leadership event" and I\'ll list matching events from the database.',
  volunteer: 'Volunteer events — ask me "recommend a volunteer event" and I\'ll list matching events from the database.',
  sustainability: 'Sustainability events — ask me "recommend a sustainability event" and I\'ll list matching events from the database.',
  entrepreneurship: 'Entrepreneurship events — ask me "recommend an entrepreneurship event" and I\'ll list matching events from the database.',
  innovation: 'Innovation events — ask me "recommend an innovation event" and I\'ll list matching events from the database.',
  donation: 'Donation events — ask me "recommend a donation event" and I\'ll list matching events from the database.',
  award: 'Award events — ask me "recommend an award event" and I\'ll list matching events from the database.',
};

const CATEGORY_KEYWORDS = new Set([
  'cultural', 'sport', 'academic', 'career', 'leadership', 'volunteer',
  'sustainability', 'entrepreneurship', 'innovation', 'donation', 'award',
]);

const SUGGESTIONS = Object.keys(PRESET_ANSWERS);
const CACHE_TTL = 24 * 60 * 60 * 1000;

const KEYWORD_MAP = {
  venue: ['Venue Recommendations'],
  hall: ['Venue Recommendations'],
  room: ['Venue Recommendations'],
  studio: ['Venue Recommendations'],
  recommend: ['Venue Recommendations'],
  event: ['Find Upcoming Events'],
  activity: ['Find Upcoming Events'],
  club: ['Find Upcoming Events'],
  fee: ['Ask About Booking Fees'],
  price: ['Ask About Booking Fees'],
  cost: ['Ask About Booking Fees'],
  discount: ['Ask About Booking Fees'],
  pay: ['Ask About Booking Fees', 'Check Booking Status'],
  payment: ['Ask About Booking Fees', 'Check Booking Status'],
  refund: ['Ask About Booking Fees'],
  deposit: ['Ask About Booking Fees'],
  status: ['Check Booking Status'],
  booking: ['Check Booking Status', 'Venue Recommendations'],
  approve: ['Check Booking Status'],
  approval: ['Check Booking Status'],
  contact: ['Contact MPP'],
  mpp: ['Contact MPP'],
  help: ['Contact MPP'],
  lost: ['Report a Lost Item'],
  find: ['Report a Lost Item', 'Venue Recommendations'],
  cultural: ['Find Upcoming Events'],
  sport: ['Find Upcoming Events'],
  academic: ['Find Upcoming Events'],
  career: ['Find Upcoming Events'],
  leadership: ['Find Upcoming Events'],
  volunteer: ['Find Upcoming Events'],
  sustainability: ['Find Upcoming Events'],
  entrepreneurship: ['Find Upcoming Events'],
  innovation: ['Find Upcoming Events'],
  donation: ['Find Upcoming Events'],
  award: ['Find Upcoming Events'],

  'payment method': ['Ask About Booking Fees'],
  'payment methods': ['Ask About Booking Fees'],
  'what payment': ['Ask About Booking Fees'],
  'how to pay': ['Ask About Booking Fees'],
  duitnow: ['Ask About Booking Fees'],
  tng: ['Ask About Booking Fees'],
  fpx: ['Ask About Booking Fees'],
  'credit card': ['Ask About Booking Fees'],
  'debit card': ['Ask About Booking Fees'],
};

const DOMAIN_PHRASES = [
  ...SUGGESTIONS,
  'venue', 'venues',
  'Activity Hall', 'Open Space', 'Union Parliament Committee',
  'Common Meeting Room', 'Dance Studio', 'Seminar Hall', 'Small Meeting Room',
  'booking', 'book', 'booking fees', 'booking status',
  'approval letter', 'approval', 'MPP', 'refund', 'deposit',
  'event', 'events', 'upcoming events', 'club', 'club discount', 'discount',
  'feedback', 'lost item', 'contact',
  'shared venue', 'exclusive venue', 'capacity',
  'duitnow', 'tng', 'touch n go', 'fpx', 'credit card', 'debit card',
  'payment method', 'payment methods', 'how to pay',
  'cultural', 'sport', 'academic', 'career', 'leadership',
  'volunteer', 'sustainability', 'entrepreneurship', 'innovation',
  'donation', 'award',
  'recommend event', 'recommend an event', 'recommend a cultural event',
  'recommend a sport event', 'recommend a career event',
];

const CORRECTIONS = [
  [/\bwhen new\b/gi, 'venue'],
  [/\bwhen you\b/gi, 'venue'],
  [/\bvenu\b/gi, 'venue'],
  [/\bvenyu\b/gi, 'venue'],
  [/\bbooking fee\b/gi, 'booking fees'],
  [/\bem p p\b/gi, 'MPP'],
  [/\bempty\b/gi, 'MPP'],
  [/\bsemi nar\b/gi, 'Seminar'],
  [/\bdance studioo\b/gi, 'Dance Studio'],
];

function applyCorrections(text) {
  let out = text;
  CORRECTIONS.forEach(([regex, replacement]) => {
    out = out.replace(regex, replacement);
  });
  return out;
}

function FormattedText({ text }) {
  if (!text) return null;

  const renderInline = (line) => {
    const parts = line.split(/(\*\*[^*]+\*\*)/g);
    return parts.map((part, i) => {
      if (part.startsWith('**') && part.endsWith('**')) {
        return <strong key={i} className="font-semibold">{part.slice(2, -2)}</strong>;
      }
      return <span key={i}>{part}</span>;
    });
  };

  const lines = text.split('\n');
  const elements = [];

  lines.forEach((raw, idx) => {
    const line = raw.trimEnd();

    const numMatch = line.match(/^\s*(\d+)\.\s+(.*)$/);
    if (numMatch) {
      elements.push(
        <div key={idx} className="flex gap-2 pl-1">
          <span className="font-semibold text-[#7A1F3D] shrink-0">{numMatch[1]}.</span>
          <span>{renderInline(numMatch[2])}</span>
        </div>
      );
      return;
    }

    const bulletMatch = line.match(/^\s*[-*•]\s+(.*)$/);
    if (bulletMatch) {
      elements.push(
        <div key={idx} className="flex gap-2 pl-1">
          <span className="text-[#7A1F3D] shrink-0">•</span>
          <span>{renderInline(bulletMatch[1])}</span>
        </div>
      );
      return;
    }

    if (line.trim() === '') {
      elements.push(<div key={idx} className="h-2" />);
      return;
    }

    elements.push(<p key={idx} className="m-0">{renderInline(line)}</p>);
  });

  return <div className="space-y-1">{elements}</div>;
}

export default function ChatBot({ isOpen, onClose }) {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [slow, setSlow] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [voiceSupported, setVoiceSupported] = useState(true);
  const [userId, setUserId] = useState(null);

  const messagesEndRef = useRef(null);
  const recognitionRef = useRef(null);
  const inputRef = useRef(null);
  const baseTranscriptRef = useRef('');
  const interimRef = useRef('');

  useEffect(() => {
    let mounted = true;

    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!mounted) return;

      if (user?.id) {
        setUserId(user.id);
        try {
          const raw = localStorage.getItem(`${HISTORY_KEY_PREFIX}${user.id}`);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) setMessages(parsed);
          }
        } catch { /* ignore */ }
      }
    })();

    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') {
        try {
          const keys = Object.keys(localStorage).filter((k) => k.startsWith(HISTORY_KEY_PREFIX));
          keys.forEach((k) => localStorage.removeItem(k));
        } catch { /* ignore */ }
        setMessages([]);
        setUserId(null);
      } else if (event === 'SIGNED_IN' && session?.user?.id) {
        setUserId(session.user.id);
        try {
          const raw = localStorage.getItem(`${HISTORY_KEY_PREFIX}${session.user.id}`);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) setMessages(parsed);
          }
        } catch { /* ignore */ }
      }
    });

    return () => {
      mounted = false;
      sub?.subscription?.unsubscribe?.();
    };
  }, []);

  useEffect(() => {
    if (!userId) return;
    try {
      localStorage.setItem(`${HISTORY_KEY_PREFIX}${userId}`, JSON.stringify(messages));
    } catch { /* ignore */ }
  }, [messages, userId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading, slow]);

  useEffect(() => {
    setSlow(false);
    if (!isOpen && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsListening(false);
    }
  }, [isOpen]);

  useEffect(() => {
    const SpeechRecognition =
      window.SpeechRecognition || window.webkitSpeechRecognition;

    if (!SpeechRecognition) {
      setVoiceSupported(false);
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = 'en-MY';
    recognition.maxAlternatives = 3;

    if (window.SpeechGrammarList) {
      try {
        const SpeechGrammarList = window.SpeechGrammarList;
        const grammar =
          '#JSGF V1.0; grammar subook; public <phrase> = ' +
          DOMAIN_PHRASES.map((p) => p.toLowerCase()).join(' | ') +
          ';';
        const grammarList = new SpeechGrammarList();
        grammarList.addFromString(grammar, 1);
        recognition.grammars = grammarList;
      } catch (e) { /* ignore */ }
    }

    recognition.onresult = (event) => {
      let interim = '';
      let final = '';

      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        let best = result[0].transcript;
        let bestConfidence = result[0].confidence ?? 0;
        for (let j = 1; j < result.length; j++) {
          const alt = result[j];
          if ((alt.confidence ?? 0) > bestConfidence) {
            best = alt.transcript;
            bestConfidence = alt.confidence ?? 0;
          }
        }
        if (result.isFinal) final += best;
        else interim += best;
      }

      if (final) {
        const corrected = applyCorrections(final);
        baseTranscriptRef.current = `${baseTranscriptRef.current}${corrected}`.trim() + ' ';
      }
      interimRef.current = applyCorrections(interim);

      const combined = `${baseTranscriptRef.current}${interimRef.current}`.trimStart();
      setInput(combined);
    };

    recognition.onerror = (event) => {
      console.warn('[voice] error:', event.error);
      setIsListening(false);
      if (event.error === 'not-allowed') {
        setInput('Microphone permission denied. Please allow mic access in your browser.');
      }
    };

    recognition.onend = () => {
      setIsListening(false);
      if (interimRef.current) {
        const corrected = applyCorrections(interimRef.current);
        baseTranscriptRef.current = `${baseTranscriptRef.current}${corrected}`.trim() + ' ';
        interimRef.current = '';
      }
      setInput(baseTranscriptRef.current.trim());
    };

    recognitionRef.current = recognition;

    return () => {
      recognition.stop();
    };
  }, []);

  const toggleVoice = () => {
    if (!voiceSupported || !recognitionRef.current) return;
    if (isListening) {
      recognitionRef.current.stop();
      setIsListening(false);
    } else {
      baseTranscriptRef.current = input ? `${input.trim()} ` : '';
      interimRef.current = '';
      try {
        recognitionRef.current.start();
        setIsListening(true);
        inputRef.current?.focus();
      } catch (err) {
        console.warn('[voice] start failed:', err);
        setIsListening(false);
      }
    }
  };

  const getLiveSuggestions = () => {
    const q = input.trim().toLowerCase();
    if (!q) return SUGGESTIONS;
    const direct = SUGGESTIONS.filter((s) => s.toLowerCase().includes(q));
    if (direct.length > 0) return direct;
    const matched = new Set();
    Object.entries(KEYWORD_MAP).forEach(([kw, items]) => {
      if (q.includes(kw)) items.forEach((it) => matched.add(it));
    });
    if (matched.size > 0) return Array.from(matched);
    const tokens = q.split(/\s+/);
    return SUGGESTIONS.filter((s) =>
      tokens.some((t) => t.length >= 2 && s.toLowerCase().includes(t))
    );
  };

  const liveSuggestions = getLiveSuggestions();

  const sendMessage = async (textToSend) => {
    const content = (textToSend ?? input).trim();
    if (!content || loading) return;

    if (recognitionRef.current && isListening) {
      recognitionRef.current.stop();
      setIsListening(false);
    }
    baseTranscriptRef.current = '';
    interimRef.current = '';

    const userMsg = { role: 'user', content };
    const next = [...messages, userMsg];
    setMessages(next);
    setInput('');

    const isPersonal = PERSONAL_QUERY.test(content);

    const addAssistant = (text, opts = {}) => {
      const finalText = text + FOLLOW_UP;
      setMessages([
        ...next,
        {
          role: 'assistant',
          content: finalText,
          fallback: !!opts.fallback,
          redirects: opts.redirects || [],
        },
      ]);
    };

    if (PRESET_ANSWERS[content] && !SKIP_PRESET.has(content)) {
      addAssistant(PRESET_ANSWERS[content], { redirects: PRESET_REDIRECTS[content] || [] });
      return;
    }

    const lower = content.toLowerCase().trim();
    if (!isPersonal) {
      const cleaned = lower.replace(/[?.!]+$/g, '').trim();

      if (QUICK_KEYWORDS[cleaned]) {
        const isCategory = CATEGORY_KEYWORDS.has(cleaned);
        addAssistant(QUICK_KEYWORDS[cleaned], {
          redirects: isCategory ? [{ path: '/browse-event', label: 'Browse Events' }] : [],
        });
        return;
      }

      if (/payment/.test(cleaned) && /method|support|option|accept/.test(cleaned)) {
        addAssistant(PAYMENT_METHODS_ANSWER);
        return;
      }
    }

    const cacheKey = `chat_cache:${lower}`;
    if (!isPersonal) {
      try {
        const raw = localStorage.getItem(cacheKey);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Date.now() - parsed.ts < CACHE_TTL) {
            addAssistant(parsed.reply, { fallback: parsed.fallback, redirects: parsed.redirects });
            return;
          }
          localStorage.removeItem(cacheKey);
        }
      } catch { /* ignore */ }
    }

    setLoading(true);
    setSlow(false);
    const slowTimer = setTimeout(() => setSlow(true), 4000);
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    let authToken = null;
    try {
      const { data: { session } } = await supabase.auth.getSession();
      authToken = session?.access_token || null;
    } catch { /* ignore */ }

    try {
      const res = await fetch(`${API}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: next, authToken }),
        signal: controller.signal,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Request failed');

      addAssistant(data.reply, {
        fallback: !!data.fallback,
        redirects: data.redirects || [],
      });

      if (!data.fallback && data.reply && !isPersonal) {
        try {
          localStorage.setItem(
            cacheKey,
            JSON.stringify({ reply: data.reply, fallback: false, redirects: data.redirects || [], ts: Date.now() })
          );
        } catch { /* ignore */ }
      }
    } catch (err) {
      const isTimeout = err.name === 'AbortError';
      addAssistant(
        isTimeout
          ? 'The AI took too long to respond (over 10 seconds). The server may be waking up. Please try again in a moment.'
          : `Sorry, I couldn't reach the server. (${err.message})`,
        { fallback: true, redirects: [{ path: '/faq', label: 'Open FAQ' }] }
      );
    } finally {
      clearTimeout(slowTimer);
      clearTimeout(timeoutId);
      setSlow(false);
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <>
      <div
        onClick={onClose}
        className="fixed inset-0 bg-black/20 backdrop-blur-[1px] z-30 transition-opacity"
      />

      <div className="fixed bottom-24 right-4 sm:right-8 w-[calc(100vw-2rem)] sm:w-[400px] h-[580px] max-h-[80vh] bg-white rounded-2xl shadow-2xl border border-[#E3DEE0] flex flex-col z-50 overflow-hidden animate-chat-in">
        {/* Header */}
        <div className="bg-gradient-to-r from-[#7A1F3D] to-[#5c162d] px-5 py-4 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-full bg-white flex items-center justify-center overflow-hidden ring-2 ring-[#F2B705]/70">
              <img
                src={aiHead}
                alt="SUBook AI"
                className="w-full h-full object-contain"
              />
            </div>
            <div>
              <h3 className="text-white font-bold text-sm leading-tight">SUBook AI Assistant</h3>
              <p className="text-[#F3DCE4] text-[11px]">Venue & Event Recommendations</p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close chat"
            className="text-white/80 hover:text-white hover:bg-white/10 w-8 h-8 rounded-full flex items-center justify-center transition-colors cursor-pointer"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
              <path d="M18 6L6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Messages Area */}
        <div className="flex-1 overflow-y-auto p-4 bg-[#FAF8F9] space-y-3">
          {messages.length === 0 ? (
            <div className="flex flex-col items-center text-center mt-4 px-2">
              <div className="w-16 h-16 rounded-2xl bg-[#F6E9EE] border border-[#E3DEE0] flex items-center justify-center mb-3 shadow-sm overflow-hidden">
                <img
                  src={aiHead}
                  alt="SUBook AI"
                  className="w-full h-full object-contain p-1"
                />
              </div>
              <p className="text-sm font-semibold text-[#1F1A1C] mb-1">Hi! How can I help you today?</p>
              <p className="text-xs text-[#6B6468] mb-5 max-w-[260px]">
                I can help you find venues, discover campus events, check booking rules, or answer FAQs.
              </p>
              <div className="w-full">
                <div className="flex flex-wrap gap-2 justify-start">
                  {SUGGESTIONS.map((s) => (
                    <button
                      key={s}
                      onClick={() => sendMessage(s)}
                      className="text-xs font-medium text-[#7A1F3D] bg-white border border-[#D8B4C2] hover:bg-[#F6E9EE] hover:border-[#7A1F3D] px-3 py-1.5 rounded-full transition-colors cursor-pointer"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <>
              {messages.map((m, i) => (
                <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                  {m.role === 'assistant' && (
                    <div className="w-7 h-7 rounded-full bg-white border border-[#E3DEE0] flex items-center justify-center mr-2 shrink-0 mt-1 overflow-hidden ring-1 ring-[#F2B705]/70">
                      <img
                        src={aiHead}
                        alt="SUBook AI"
                        className="w-full h-full object-contain"
                      />
                    </div>
                  )}
                  <div
                    className={`max-w-[80%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                      m.role === 'user'
                        ? 'bg-[#7A1F3D] text-white rounded-br-sm whitespace-pre-wrap'
                        : m.fallback
                          ? 'bg-[#FFF8E6] text-[#7A5C00] border border-[#F2B705] rounded-bl-sm whitespace-pre-wrap'
                          : 'bg-white text-[#1F1A1C] border border-[#E3DEE0] rounded-bl-sm shadow-sm'
                    }`}
                  >
                    {m.role === 'assistant' && !m.fallback ? (
                      <FormattedText text={m.content} />
                    ) : (
                      m.content
                    )}

                    {m.redirects && m.redirects.length > 0 && (
                      <div className="mt-3 pt-2 border-t border-black/10 flex flex-wrap gap-2">
                        {m.redirects.map((r, idx) => (
                          <a
                            key={idx}
                            href={r.path}
                            className="text-xs font-semibold bg-[#7A1F3D] text-white px-3 py-1.5 rounded-lg hover:bg-[#651830] transition-colors"
                          >
                            {r.label} →
                          </a>
                        ))}
                      </div>
                    )}

                    {m.fallback && (!m.redirects || m.redirects.length === 0) && (
                      <div className="mt-3 pt-2 border-t border-[#F2B705]/40 flex flex-wrap gap-2">
                        <a href="/faq" className="text-xs font-semibold bg-[#7A1F3D] text-white px-3 py-1.5 rounded-lg hover:bg-[#651830] transition-colors">Open FAQ →</a>
                        <a href="/contact" className="text-xs font-semibold bg-white border border-[#7A1F3D] text-[#7A1F3D] px-3 py-1.5 rounded-lg hover:bg-[#F6E9EE] transition-colors">Contact MPP</a>
                      </div>
                    )}
                  </div>
                </div>
              ))}

              {loading && (
                <div className="flex justify-start items-center">
                  <div className="w-7 h-7 rounded-full bg-white border border-[#E3DEE0] flex items-center justify-center mr-2 shrink-0 overflow-hidden ring-1 ring-[#F2B705]/70">
                    <img
                      src={aiHead}
                      alt="SUBook AI"
                      className="w-full h-full object-contain"
                    />
                  </div>
                  <div className="bg-white border border-[#E3DEE0] rounded-2xl rounded-bl-sm px-4 py-3 shadow-sm flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 bg-[#7A1F3D]/60 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                    <span className="w-1.5 h-1.5 bg-[#7A1F3D]/60 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                    <span className="w-1.5 h-1.5 bg-[#7A1F3D]/60 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
                  </div>
                  {slow && <span className="ml-2 text-[11px] text-[#6B6468] italic">Server waking up…</span>}
                </div>
              )}
            </>
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Real-time Suggestion Bar */}
        {liveSuggestions.length > 0 && (messages.length > 0 || input.trim().length > 0) && (
          <div className="bg-white border-t border-[#E3DEE0] px-3 py-2 shrink-0">
            <div className="flex gap-1.5 overflow-x-auto scrollbar-thin">
              {liveSuggestions.map((s) => (
                <button
                  key={s}
                  onClick={() => sendMessage(s)}
                  disabled={loading}
                  className="shrink-0 text-[11px] font-medium text-[#7A1F3D] bg-[#FAF8F9] border border-[#D8B4C2] hover:bg-[#F6E9EE] hover:border-[#7A1F3D] px-2.5 py-1 rounded-full transition-colors cursor-pointer disabled:opacity-50"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Input Footer */}
        <div className="p-3 bg-white border-t border-[#E3DEE0] shrink-0">
          <div className="flex items-center gap-2 bg-[#F6F4F5] border border-[#E3DEE0] rounded-full px-4 py-1.5 focus-within:border-[#7A1F3D] focus-within:bg-white transition-colors">
            <input
              ref={inputRef}
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                if (!isListening) {
                  baseTranscriptRef.current = '';
                  interimRef.current = '';
                }
              }}
              onKeyDown={(e) => e.key === 'Enter' && sendMessage()}
              placeholder={isListening ? 'Listening…' : 'Ask me a question...'}
              className="flex-1 bg-transparent text-sm text-[#1F1A1C] outline-none py-1.5 placeholder:text-[#6B6468]"
            />

            <button
              type="button"
              onClick={toggleVoice}
              disabled={!voiceSupported || loading}
              aria-label={isListening ? 'Stop voice input' : 'Start voice input'}
              title={!voiceSupported ? 'Voice input not supported in this browser' : isListening ? 'Stop listening' : 'Speak your question'}
              className={`w-8 h-8 rounded-full flex items-center justify-center transition-all shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                isListening
                  ? 'bg-[#A12632] text-white ring-4 ring-[#A12632]/30 animate-pulse'
                  : 'bg-white border border-[#E3DEE0] text-[#7A1F3D] hover:bg-[#F6E9EE]'
              }`}
            >
              {isListening ? (
                <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="6" width="12" height="12" rx="2" /></svg>
              ) : (
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
                  <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                  <line x1="12" y1="19" x2="12" y2="23" />
                  <line x1="8" y1="23" x2="16" y2="23" />
                </svg>
              )}
            </button>

            <button
              onClick={() => sendMessage()}
              disabled={loading || !input.trim()}
              aria-label="Send message"
              className="w-8 h-8 rounded-full bg-[#7A1F3D] text-white flex items-center justify-center hover:bg-[#651830] disabled:opacity-40 disabled:cursor-not-allowed transition-colors shrink-0 cursor-pointer"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z" />
              </svg>
            </button>
          </div>
          <p className="text-[10px] text-center text-[#6B6468] mt-2">
            Powered by SUBook AI · Verify important booking details with MPP
          </p>
        </div>
      </div>
    </>
  );
}