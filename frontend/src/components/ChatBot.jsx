import { useState, useRef, useEffect } from 'react';

const API = 'https://subook.onrender.com';

const PRESET_ANSWERS = {
  'Venue Recommendations': `Here are the available venues:\n\n• Seminar Hall (up to 100 pax, exclusive — approval letter needed)\n• Dance Studio (up to 30 pax, exclusive — approval letter needed)\n• Union Parliament Committee (capacity 6, shared)\n• Common Meeting Room (capacity 13, exclusive)\n• Small Meeting Room (capacity 13, exclusive)\n\nGo to /venues to see details and book.`,
  'Find Upcoming Events': `Check the "Upcoming & ongoing events" section on your dashboard for the latest campus events. You can also click "Events" in the top navigation bar.`,
  'Ask About Booking Fees': `Booking fees depend on venue and duration:\n• Hourly bookings use the standard rate\n• Daily bookings use the whole-day rate (8:00 AM – 12:00 AM)\n• A refundable deposit is required\n\nFull fee details appear on each venue's booking page.`,
  'Check Booking Status': `To check your booking status, open your dashboard (Home → My Bookings).\n\nStatuses:\n• Pending Approval — waiting for MPP\n• Approved – Awaiting Payment — pay within 24 hours\n• Payment Submitted — MPP verifying\n• Confirmed — all done ✅`,
  'Contact MPP': `You can reach MPP via:\n• FAQ page: /faq\n• "Submit Feedback" in the sidebar\n• "Report Lost Item" in the sidebar\n• MPP office via the UTM student portal`,
  'Report a Lost Item': `To report a lost item, click "Report Lost Item" in the sidebar. It opens the official Google Form.`,
};

const SUGGESTIONS = Object.keys(PRESET_ANSWERS);

const CACHE_TTL = 24 * 60 * 60 * 1000; // 24 hours

export default function ChatBot({ isOpen, onClose }) {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [slow, setSlow] = useState(false);
  const messagesEndRef = useRef(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading, slow]);

  useEffect(() => {
    setSlow(false);
  }, [isOpen]);

  const sendMessage = async (textToSend) => {
    const content = (textToSend ?? input).trim();
    if (!content || loading) return;

    const userMsg = { role: 'user', content };
    const next = [...messages, userMsg];
    setMessages(next);
    setInput('');

    // 1. Hardcoded preset (instant)
    if (PRESET_ANSWERS[content]) {
      setMessages([...next, { role: 'assistant', content: PRESET_ANSWERS[content], fallback: false }]);
      return;
    }

    // 2. localStorage cache (instant)
    const cacheKey = `chat_cache:${content.toLowerCase()}`;
    try {
      const raw = localStorage.getItem(cacheKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Date.now() - parsed.ts < CACHE_TTL) {
          setMessages([...next, { role: 'assistant', content: parsed.reply, fallback: false }]);
          return;
        }
        localStorage.removeItem(cacheKey);
      }
    } catch { /* ignore storage errors */ }

    // 3. Call backend
    setLoading(true);
    setSlow(false);
    const slowTimer = setTimeout(() => setSlow(true), 5000);

    try {
      const res = await fetch(`${API}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: next }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Request failed');

      setMessages([
        ...next,
        {
          role: 'assistant',
          content: data.reply,
          fallback: !!data.fallback,
          contact: data.contact || null,
        },
      ]);

      // Save to localStorage if not a fallback
      if (!data.fallback && data.reply) {
        try {
          localStorage.setItem(cacheKey, JSON.stringify({ reply: data.reply, ts: Date.now() }));
        } catch { /* ignore quota errors */ }
      }
    } catch (err) {
      setMessages([
        ...next,
        {
          role: 'assistant',
          content: `Sorry, I couldn't reach the server. (${err.message})`,
          fallback: true,
        },
      ]);
    } finally {
      clearTimeout(slowTimer);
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
        <div className="bg-gradient-to-r from-[#7A1F3D] to-[#5c162d] px-5 py-4 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-full bg-white/15 flex items-center justify-center text-lg">✨</div>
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

        <div className="flex-1 overflow-y-auto p-4 bg-[#FAF8F9] space-y-3">
          {messages.length === 0 ? (
            <div className="flex flex-col items-center text-center mt-4 px-2">
              <div className="w-16 h-16 rounded-2xl bg-[#F6E9EE] border border-[#E3DEE0] flex items-center justify-center mb-3 shadow-sm">
                <span className="text-3xl">🤖</span>
              </div>
              <p className="text-sm font-semibold text-[#1F1A1C] mb-1">Hi! How can I help you today?</p>
              <p className="text-xs text-[#6B6468] mb-5 max-w-[260px]">
                I can help you find venues, discover campus events, check booking rules, or answer FAQs.
              </p>
              <div className="w-full">
                <p className="text-[11px] font-semibold text-[#6B6468] uppercase tracking-wider mb-2 text-left">
                  Suggested questions
                </p>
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
                    <div className="w-7 h-7 rounded-full bg-[#7A1F3D] text-white text-xs flex items-center justify-center mr-2 shrink-0 mt-1">
                      ✨
                    </div>
                  )}
                  <div
                    className={`max-w-[80%] rounded-2xl px-4 py-2.5 text-sm whitespace-pre-wrap leading-relaxed ${
                      m.role === 'user'
                        ? 'bg-[#7A1F3D] text-white rounded-br-sm'
                        : m.fallback
                          ? 'bg-[#FFF8E6] text-[#7A5C00] border border-[#F2B705] rounded-bl-sm'
                          : 'bg-white text-[#1F1A1C] border border-[#E3DEE0] rounded-bl-sm shadow-sm'
                    }`}
                  >
                    {m.content}
                    {m.fallback && (
                      <div className="mt-3 pt-2 border-t border-[#F2B705]/40 flex flex-wrap gap-2">
                        <a href="/faq" className="text-xs font-semibold bg-[#7A1F3D] text-white px-3 py-1.5 rounded-lg hover:bg-[#651830] transition-colors">
                          Open FAQ →
                        </a>
                        <a href="/venues" className="text-xs font-semibold bg-white border border-[#7A1F3D] text-[#7A1F3D] px-3 py-1.5 rounded-lg hover:bg-[#F6E9EE] transition-colors">
                          Browse Venues
                        </a>
                      </div>
                    )}
                  </div>
                </div>
              ))}

              {loading && (
                <div className="flex justify-start items-center">
                  <div className="w-7 h-7 rounded-full bg-[#7A1F3D] text-white text-xs flex items-center justify-center mr-2 shrink-0">✨</div>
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

        <div className="p-3 bg-white border-t border-[#E3DEE0] shrink-0">
          <div className="flex items-center gap-2 bg-[#F6F4F5] border border-[#E3DEE0] rounded-full px-4 py-1.5 focus-within:border-[#7A1F3D] focus-within:bg-white transition-colors">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && sendMessage()}
              placeholder="Ask me a question..."
              className="flex-1 bg-transparent text-sm text-[#1F1A1C] outline-none py-1.5 placeholder:text-[#6B6468]"
            />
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