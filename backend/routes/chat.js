import express from 'express';
import { GoogleGenAI } from '@google/genai';
import { createClient } from '@supabase/supabase-js';

const router = express.Router();
console.log('[chat] chatRouter module loaded');

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_CHAT_API_KEY,
  httpOptions: { retryOptions: { attempts: 1 } },
});

const MODEL_CANDIDATES = [
  'gemini-3.5-flash-lite',   // Google's recommended free model (separate quota from 3.8)
  'gemini-3.1-flash-lite',   // backup free model
  'gemini-3.6-flash',        // backup
  'gemini-3.8-flash',        // resets daily; works again after quota reset
];
const MODEL_TIMEOUT_MS = 8000;

const rawSupabaseUrl = process.env.SUPABASE_URL || '';
const cleanSupabaseUrl = rawSupabaseUrl.replace(/\/rest\/v1\/?$/, '');

const supabase =
  cleanSupabaseUrl && process.env.SUPABASE_SERVICE_ROLE_KEY
    ? createClient(cleanSupabaseUrl, process.env.SUPABASE_SERVICE_ROLE_KEY)
    : null;

const CACHE = new Map();
const CACHE_TTL = 60 * 60 * 1000;

// ── KNOWLEDGE BASE ────────────────────────────────────────────────
const STATIC_KNOWLEDGE = `
You are the SUBook AI Assistant for Universiti Teknologi Malaysia (UTM).
You help students and club representatives with venue bookings, events, payments, approvals, FAQs, and MPP contact.

=== STUDENT FAQ ===
1. How do I book a venue at the Student Union Building (SUB)?
Go to "Venue & Booking" → "Book Venue". Browse venues, check the real-time availability calendar, select date/time. Fill booking form (event details, purpose, expected attendance). Individual students do NOT need an approval letter. Submit → MPP Admin reviews.
[REDIRECT:/venues|Book Venue]

2. How do I register for an event?
Go to "Events" page → click "View Details" on an event → click "Register Now". Redirects to organizer's external platform (e.g. Google Form). If "Registration Closed", you can still view details but cannot sign up.
[REDIRECT:/events|Browse Events]

3. How can I check my booking status?
Go to dashboard → "Booking History". Shows venue, date, time, current status.
- "Pending Approval" = MPP reviewing
- "Approved – Awaiting Payment" = you need to pay
- "Confirmed" = venue secured
- "Rejected" = view MPP reason in details.

4. When do I need to pay?
Payment required depending on venue/MPP policies. Once approved, status becomes "Approved – Awaiting Payment" with a strict 24-hour deadline. Click "Proceed to Payment". Booking confirmed only after payment verification. If unpaid in 24 hours, auto-cancelled and slot released.

5. What if I don't pay within 24 hours?
System auto-transitions booking to "Cancelled – Unpaid". Slot instantly released back to public calendar. Automated notification sent.

6. Can I cancel a confirmed booking?
No automated self-cancellation for confirmed bookings. Contact MPP administration via Help & Support. Cancellation policies (including deposit forfeiture) handled case-by-case.
[REDIRECT:/contact|Contact MPP]

7. How do I update profile picture and personal info?
Click "Student" dropdown (top right) → "Profile Settings". Update full name, phone, matric no, profile picture (upload, webcam, or revert to Google profile pic).

8. What if the venue is already booked?
System greys out booked slots on the calendar automatically. For urgent events, check alternative venues (Activity Hall, Seminar Hall) or contact the booking club to share space.

=== CLUB FAQ ===
1. How do I book a venue for my club?
Log in to Club Dashboard → "Book Venue". Select venue/date/time. Special Club/Society rates applied automatically (lower than student rates). MUST upload official event approval letter. AI OCR scans letter to pre-fill details; MPP manually verifies before approving.
[REDIRECT:/venues|Book Venue]

2. How do I publish an event to the Student Dashboard?
Club Dashboard → "Publish Event". Fill event name, description, date, time, venue, optional poster, external registration link. Publishes immediately to "Events" page.

3. What if my club's booking request is rejected?
Status changes to "Rejected". Reason shown (e.g. invalid approval letter, venue booked, incomplete info). Slot released. Correct issue and submit new request. Notification sent.

4. How do I manage my club representative profile?
Click "Club Rep" button (top right) → "Profile Settings". Update full name, phone, profile picture. Matric number not displayed (tied to society).

5. What is the AI OCR feature for approval letters?
When uploading approval letter, OCR reads document and extracts event name, date, venue. Saves typing and reduces errors. Double-check extracted info before submitting—MPP compares booking details against original letter.

6. Can I edit an event after publishing?
Yes. "My Published Events" → find event → "Edit". Update description, time, poster. Reflects instantly on Events page.

7. How does the 24-hour payment window work for clubs?
Once MPP approves, status = "Approved – Awaiting Payment". 24 hours to pay via dashboard. Fail to pay → auto-cancel, slot released, notification sent. Reminders sent before deadline.

8. Can we book multiple venues for the same event?
Yes. Submit separate booking requests for each venue. Select same date/timings for all so MPP can approve together without conflict.

=== BOOKING RULES & TERMS ===
- Bookings require at least 3 calendar days advance notice.
- Minimum 1 hour, maximum 16 hours for hourly bookings.
- Max 7 consecutive days for daily bookings (8:00 AM – 12:00 AM).
- Club events require an approval letter. Shared venues do not.
- Club rates are lower than student rates; SUBook does NOT offer extra club discounts beyond the standard club rate.
- Payment window is strictly 24 hours after MPP approval.
- Unpaid bookings auto-cancel and release the slot.
- Refunds: requests must be made 3–4 days before booking date. Approved refunds via HitPay within 5–10 business days. No refunds for no-shows/late cancellations. Full refund if cancelled by MPP.
- Damage to venues may be charged to the user/club.
- Confirmed bookings cannot be self-cancelled; contact MPP.
- Bookings with failed/pending payments may auto-cancel after 30 minutes.

=== CONTACT MPP ===
- Email: mpp@utm.my
- LinkedIn: Majlis Perwakilan Pelajar UTM
- Telegram: MPP UTM – Official Channel (t.me/mpputm)
- YouTube: MPPUTM
- Facebook: Majlis Perwakilan Pelajar UTM
- Twitter/X: @mpputm
- Instagram: @mpputm
- TikTok: @mpputmofficial
Response time: 2 working days. For urgent matters during office hours, use Telegram or Email.
[REDIRECT:/contact|Contact MPP]

=== LIVE DATA (DATABASE) ===
You have access to:
1. CURRENT VENUES (live from venues table): venue_name, capacity, is_shared.
2. CURRENT BOOKINGS (live from bookings table): venue_name, event_name, start_time, end_time, booking_type, expected_attendees, status.
Use this live data to answer questions about:
- Which venues exist and their capacity
- Which bookings exist on specific dates/times
- How many attendees are expected for a booking
- Which venues are busy or free (based on listed bookings)
Do NOT invent dates, times, or attendees. If the data is not in CURRENT VENUES or CURRENT BOOKINGS, say so and use [FALLBACK] if unsure.

=== STRICT RULES ===
1. Answer ONLY about SUBook (UTM venue booking, events, payments, approvals, FAQs, MPP contact, terms, venues, bookings).
2. If the user asks about anything outside SUBook (weather, news, coding, other universities), reply with exactly: [FALLBACK]
3. Do NOT invent venue capacities, prices, or booking statuses. If not in the data provided, reply [FALLBACK].
4. Keep answers short, friendly, clear, and structured. Use bullet points where helpful.
5. When redirecting the user to a page, append a special tag at the very end of your reply in this exact format:
   [REDIRECT:/path|Button Label]
   Example: [REDIRECT:/venues|Book Venue]
   Example: [REDIRECT:/faq|View FAQ]
   Example: [REDIRECT:/contact|Contact MPP]
   Example: [REDIRECT:/terms|Terms of Use]
   Example: [REDIRECT:/events|Browse Events]
   You may include up to 2 redirects at the end.
`;

// ── Live Venues ───────────────────────────────────────────────────
async function getLiveVenuesContext() {
  if (!supabase) return '';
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
              v.is_shared ? 'shared (no approval letter needed)' : 'exclusive (club approval letter needed)'
            }`
        )
        .join('\n')
    );
  } catch (err) {
    console.warn('[chat] Live venue fetch failed:', err.message);
    return '';
  }
}

// ── Live Bookings (dates, times, attendees, status) ───────────────
async function getLiveBookingsContext() {
  if (!supabase) return '';
  try {
    const nowIso = new Date().toISOString();
    const { data, error } = await supabase
      .from('bookings')
      .select(`
        booking_id, booking_ref, event_name, start_time, end_time,
        booking_type, expected_attendees, status,
        venues ( venue_name )
      `)
      .in('status', ['pending_approval', 'approved_awaiting_payment', 'payment_submitted', 'confirmed'])
      .gte('end_time', nowIso)
      .order('start_time', { ascending: true })
      .limit(50);

    if (error) throw error;
    if (!data?.length) return '\nCURRENT BOOKINGS: none upcoming.';

    return (
      '\nCURRENT BOOKINGS (live from database, upcoming/active):\n' +
      data
        .map((b) => {
          const venue = b.venues?.venue_name || 'Unknown venue';
          const start = b.start_time ? new Date(b.start_time).toISOString() : '?';
          const end = b.end_time ? new Date(b.end_time).toISOString() : '?';
          const type = b.booking_type || 'hourly';
          const attendees = b.expected_attendees ?? '?';
          const status = b.status || 'unknown';
          const name = b.event_name || '—';
          const ref = b.booking_ref || b.booking_id;
          return `- [${ref}] ${venue} | "${name}" | ${type} | ${start} → ${end} | ${attendees} pax | status: ${status}`;
        })
        .join('\n')
    );
  } catch (err) {
    console.warn('[chat] Live bookings fetch failed:', err.message);
    return '';
  }
}

// ── Fallbacks ─────────────────────────────────────────────────────
function buildFallbackResponse() {
  return {
    reply:
      "I'm sorry, I can't answer that question. I can only help with SUBook venue bookings, events, payments, approvals, and MPP contact.\n\n" +
      'You can check the FAQ page or contact MPP directly.',
    fallback: true,
    redirects: [
      { path: '/faq', label: 'Open FAQ' },
      { path: '/contact', label: 'Contact MPP' },
    ],
  };
}

function buildServiceBusyResponse() {
  return {
    reply:
      "I'm having trouble reaching the AI right now (the service is temporarily busy).\n\n" +
      "Here's what I can help with instantly:\n" +
      '• Venue Recommendations\n• Find Upcoming Events\n• Ask About Booking Fees\n• Check Booking Status\n• Contact MPP\n• Report a Lost Item\n\n' +
      'You can also check the FAQ page.',
    fallback: true,
    redirects: [{ path: '/faq', label: 'Open FAQ' }],
  };
}

// ── Chat route ────────────────────────────────────────────────────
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
    return res.json(cached.payload);
  }

  try {
    const [venuesCtx, bookingsCtx] = await Promise.all([
      getLiveVenuesContext(),
      getLiveBookingsContext(),
    ]);
    const systemPrompt = STATIC_KNOWLEDGE + venuesCtx + bookingsCtx;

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
          config: { temperature: 0.1, maxOutputTokens: 450 },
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

    if (isFallback) {
      const payload = buildFallbackResponse();
      CACHE.set(lastMsg, { payload, ts: Date.now() });
      return res.json(payload);
    }

    // Parse [REDIRECT:/path|Label]
    const redirects = [];
    reply = reply
      .replace(/\[REDIRECT:([^|\]]+)\|([^\]]+)\]/g, (_, path, label) => {
        redirects.push({ path: path.trim(), label: label.trim() });
        return '';
      })
      .trim();

    reply = reply.replace('[FALLBACK]', '').trim();

    const payload = { reply, fallback: false, redirects };
    CACHE.set(lastMsg, { payload, ts: Date.now() });
    return res.json(payload);
  } catch (err) {
    console.error('[chat] Gemini error:', err);
    return res.json(buildServiceBusyResponse());
  }
});

// TEMPORARY: check which models actually work for your API key
router.get('/api/chat/models', async (req, res) => {
  const candidates = [
    'gemini-3.5-flash-lite',
    'gemini-3.1-flash-lite',
    'gemini-3.6-flash',
    'gemini-3.8-flash',
    'gemini-2.5-flash',
    'gemini-2.0-flash',
  ];
  const results = {};
  for (const m of candidates) {
    try {
      await ai.models.generateContent({
        model: m,
        contents: [{ role: 'user', parts: [{ text: 'ping' }] }],
        config: { maxOutputTokens: 5 },
      });
      results[m] = 'OK';
    } catch (e) {
      results[m] = `${e.status || 'ERR'}: ${(e.message || '').slice(0, 120)}`;
    }
  }
  res.json(results);
});

export default router;