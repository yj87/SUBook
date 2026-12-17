import express from 'express';
import { GoogleGenAI } from '@google/genai';
import { createClient } from '@supabase/supabase-js';

const router = express.Router();
console.log('[chat] chatRouter module loaded');

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_CHAT_API_KEY,
  httpOptions: {
    retryOptions: {
      attempts: 1,
    },
  },
});

// Fix 4: fastest / least overloaded models first
const MODEL_CANDIDATES = ['gemini-2.5-flash', 'gemini-2.0-flash'];

// Fix 3: 8 seconds per model
const MODEL_TIMEOUT_MS = 8000;

const rawSupabaseUrl = process.env.SUPABASE_URL || '';
const cleanSupabaseUrl = rawSupabaseUrl.replace(/\/rest\/v1\/?$/, '');

const supabase =
  cleanSupabaseUrl && process.env.SUPABASE_SERVICE_ROLE_KEY
    ? createClient(cleanSupabaseUrl, process.env.SUPABASE_SERVICE_ROLE_KEY)
    : null;

const USE_DYNAMIC_VENUES = true;

const CACHE = new Map();
const CACHE_TTL = 60 * 60 * 1000;

const STATIC_KNOWLEDGE = `
You are the SUBook assistant for Universiti Teknologi Malaysia (UTM).
SUBook is a venue booking system for students and club representatives.

SUPPORTED TOPICS (you can ONLY answer about these):
1. How to book a venue
2. Booking statuses (pending_approval, approved_awaiting_payment, payment_submitted, confirmed, rejected, cancelled, expired)
3. Payment and refund rules
4. Approval letters and AI OCR verification
5. Venue recommendations based on capacity and event type
6. Club events and student activities
7. FAQs about accounts, login (Google SSO with UTM email), feedback, and lost items

BOOKING RULES:
- Club events require an approval letter. The AI OCR extracts details (club name, event name, date, time, venue, attendees, signatory) and MPP reviews mismatches.
- After approval, you have 24 hours to complete payment or the booking is automatically cancelled.
- The deposit is refundable after the event, subject to venue condition.
- Shared venues do not need an approval letter.
- Hourly bookings use a standard rate; daily bookings use a whole-day rate (8:00 AM – 12:00 AM).
- SUBook does NOT offer club discounts. Standard rates apply to everyone.

HOW TO BOOK:
1. Go to Book Venue.
2. Select a venue, date, and time.
3. Fill in event details and upload the approval letter (clubs only).
4. Submit. MPP reviews and verifies via OCR.
5. Wait for approval, then pay within 24 hours.

CONTACT & HELP:
- FAQ page: /faq
- Feedback form: use the "Submit Feedback" link in your sidebar
- Lost item form: use the "Report Lost Item" link in your sidebar
- MPP contact: contact the MPP office via the student portal

STRICT RULES:
- If the user asks about ANYTHING outside SUBook (weather, news, general knowledge, coding help, other universities), you MUST reply with exactly: [FALLBACK]
- Do not make up venue capacities, prices, or booking statuses. If you do not have the info, reply [FALLBACK].
- Keep answers short, friendly, and specific. Max 3 sentences.
`;

async function getLiveVenuesContext() {
  if (!USE_DYNAMIC_VENUES || !supabase) return '';
  try {
    const { data, error } = await supabase
      .from('venues')
      .select('venue_name, capacity, is_shared')
      .order('venue_name');
    if (error) throw error;
    if (!data?.length) return '';
    return (
      '\nCURRENT VENUES (live from database):\n' +
      data
        .map(
          (v) =>
            `- ${v.venue_name} | capacity: ${v.capacity} | ${
              v.is_shared ? 'shared' : 'exclusive (club approval letter needed)'
            }`
        )
        .join('\n')
    );
  } catch (err) {
    console.warn('[chat] Live venue fetch failed:', err.message);
    return '';
  }
}

function buildFallbackResponse() {
  return {
    reply:
      "I'm sorry, I can't answer that question. I'm only able to help with SUBook venue bookings, events, and related topics.\n\n" +
      'Here are ways to get help:\n' +
      '1. Check the FAQ page: /faq\n' +
      '2. Use "Submit Feedback" in the sidebar\n' +
      '3. Use "Report Lost Item" in the sidebar\n' +
      '4. Contact the MPP office via your student portal',
    fallback: true,
    contact: {
      faqUrl: '/faq',
      feedbackLabel: 'Submit Feedback (sidebar link)',
      lostItemLabel: 'Report Lost Item (sidebar link)',
      mpp: 'MPP office via student portal',
    },
  };
}

// Fix 2: friendly fallback when all models fail
function buildServiceBusyResponse() {
  return {
    reply:
      "I'm having trouble reaching the AI right now (the service is temporarily busy).\n\n" +
      "Here's what I can help with instantly:\n" +
      '• Venue Recommendations\n• Find Upcoming Events\n• Ask About Booking Fees\n• Check Booking Status\n• Contact MPP\n• Report a Lost Item\n\n' +
      'You can also check the FAQ page: /faq',
    fallback: true,
    contact: { faqUrl: '/faq' },
  };
}

router.post('/api/chat', async (req, res) => {
  const { messages } = req.body;

  if (!Array.isArray(messages) || messages.length === 0) {
    return res.status(400).json({ error: 'messages array is required' });
  }

  if (!process.env.GEMINI_CHAT_API_KEY) {
    return res.status(500).json({ error: 'GEMINI_CHAT_API_KEY is not configured on the server' });
  }

  const lastMsg = messages[messages.length - 1].content.toLowerCase().trim();
  const cached = CACHE.get(lastMsg);
  if (cached && Date.now() - cached.ts < CACHE_TTL) {
    return res.json({ reply: cached.reply, fallback: false });
  }

  try {
    const liveContext = await getLiveVenuesContext();
    const systemPrompt = STATIC_KNOWLEDGE + liveContext;

    const contents = [
      {
        role: 'user',
        parts: [{ text: `SYSTEM INSTRUCTIONS:\n${systemPrompt}\n\nAcknowledge with "Ready".` }],
      },
      { role: 'model', parts: [{ text: 'Ready.' }] },
      ...messages.map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: String(m.content ?? '') }],
      })),
    ];

    let result;
    let lastError;

    for (const modelName of MODEL_CANDIDATES) {
      try {
        const timeoutPromise = new Promise((_, reject) =>
          setTimeout(() => reject(new Error('Model timeout')), MODEL_TIMEOUT_MS)
        );
        const generatePromise = ai.models.generateContent({
          model: modelName,
          contents,
          config: { temperature: 0.1, maxOutputTokens: 250 },
        });
        result = await Promise.race([generatePromise, timeoutPromise]);
        break;
      } catch (err) {
        lastError = err;
        console.warn(`[chat] model ${modelName} failed:`, err.message);
      }
    }

    if (!result) throw lastError;

    let reply = result.text?.trim() || '';

    const isFallback =
      !reply ||
      reply.includes('[FALLBACK]') ||
      /i don'?t know|cannot answer|not sure|no information|outside my/i.test(reply);

    if (isFallback) return res.json(buildFallbackResponse());

    reply = reply.replace('[FALLBACK]', '').trim();

    CACHE.set(lastMsg, { reply, ts: Date.now() });

    return res.json({ reply, fallback: false });
  } catch (err) {
    console.error('[chat] Gemini error:', err);
    // Fix 2: no more 500 — return friendly fallback
    return res.json(buildServiceBusyResponse());
  }
});

export default router;