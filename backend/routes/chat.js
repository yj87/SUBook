import express from 'express';
import { GoogleGenAI } from '@google/genai';
import { createClient } from '@supabase/supabase-js';

const router = express.Router();
console.log('[chat] chatRouter module loaded');

// ── Gemini client with faster retry ──────────────────────────────
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_CHAT_API_KEY,
  httpOptions: {
    retryOptions: {
      attempts: 2,
      initialDelay: 0.5,
      maxDelay: 2.0,
      httpStatusCodes: [503, 429],
    },
  },
});

// Try these models in order if one is overloaded
const MODEL_CANDIDATES = ['gemini-3.8-flash', 'gemini-2.5-flash', 'gemini-2.0-flash'];

// ── Supabase client ───────────────────────────────────────────────
const rawSupabaseUrl = process.env.SUPABASE_URL || '';
const cleanSupabaseUrl = rawSupabaseUrl.replace(/\/rest\/v1\/?$/, '');

const supabase =
  cleanSupabaseUrl && process.env.SUPABASE_SERVICE_ROLE_KEY
    ? createClient(cleanSupabaseUrl, process.env.SUPABASE_SERVICE_ROLE_KEY)
    : null;

const USE_DYNAMIC_VENUES = true;

// ── Approach A: Static SUBook Knowledge Base ─────────────────────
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
- Keep answers short, friendly, and specific.
`;

// ── Approach B: Live venue list from Supabase ────────────────────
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
    console.warn('[chat] Live venue fetch failed, using static knowledge only:', err.message);
    return '';
  }
}

// ── I2: Fallback response ────────────────────────────────────────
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

// ── POST /api/chat ───────────────────────────────────────────────
router.post('/api/chat', async (req, res) => {
  const { messages } = req.body;

  if (!Array.isArray(messages) || messages.length === 0) {
    return res.status(400).json({ error: 'messages array is required' });
  }

  if (!process.env.GEMINI_CHAT_API_KEY) {
    return res.status(500).json({ error: 'GEMINI_CHAT_API_KEY is not configured on the server' });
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

    // Try each model in order until one succeeds
    let result;
    let lastError;
    for (const modelName of MODEL_CANDIDATES) {
      try {
        result = await ai.models.generateContent({
          model: modelName,
          contents,
          config: { temperature: 0.1, maxOutputTokens: 400 },
        });
        break;
      } catch (err) {
        lastError = err;
        console.warn(`[chat] model ${modelName} failed:`, err.message);
        if (![429, 503].includes(err.status)) throw err;
      }
    }
    if (!result) throw lastError;

    let reply = result.text?.trim() || '';

    const isFallback =
      !reply ||
      reply.includes('[FALLBACK]') ||
      /i don'?t know|cannot answer|not sure|no information|outside my/i.test(reply);

    if (isFallback) {
      return res.json(buildFallbackResponse());
    }

    reply = reply.replace('[FALLBACK]', '').trim();
    return res.json({ reply, fallback: false });
  } catch (err) {
    console.error('[chat] Gemini error:', err);
    const isOverload = err.status === 503 || /high demand|overloaded/i.test(err.message || '');
    return res.status(500).json({
      error: isOverload
        ? 'The AI assistant is temporarily busy. Please try again in a few seconds.'
        : 'Chat service failed',
      details: err.message,
    });
  }
});

export default router;