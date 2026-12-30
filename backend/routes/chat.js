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
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-3.6-flash',
  'gemini-3.8-flash',
];
const MODEL_TIMEOUT_MS = 8000;

const rawSupabaseUrl =
  process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '';
const cleanSupabaseUrl = rawSupabaseUrl.replace(/\/rest\/v1\/?$/, '');

const serviceKey =
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.SUPABASE_SERVICE_KEY ||
  '';

const supabase =
  cleanSupabaseUrl && serviceKey
    ? createClient(cleanSupabaseUrl, serviceKey)
    : null;

console.log(
  '[chat] supabase client:',
  supabase ? `connected (${cleanSupabaseUrl})` : 'NOT configured',
  '| url set:', !!cleanSupabaseUrl,
  '| key set:', !!serviceKey
);

const CACHE = new Map();
const CACHE_TTL = 60 * 60 * 1000;

// ── Consistent date/time formatting (MYT) ─────────────────────────
const MY_TZ = 'Asia/Kuala_Lumpur';
const DATE_FMT = new Intl.DateTimeFormat('en-MY', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: MY_TZ,
});
const TIME_FMT = new Intl.DateTimeFormat('en-MY', {
  hour: 'numeric', minute: '2-digit', hour12: true, timeZone: MY_TZ,
});

function todayMY() {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: MY_TZ,
    year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date());
  const v = Object.fromEntries(
    parts.filter((p) => p.type !== 'literal').map((p) => [p.type, p.value])
  );
  return `${v.year}-${v.month}-${v.day}`;
}

function formatBookingWindow(startIso, endIso, bookingType) {
  if (!startIso) return '?';
  const start = new Date(startIso);
  if (Number.isNaN(start.getTime())) return '?';

  const dateLabel = DATE_FMT.format(start);
  if (bookingType === 'daily') return `${dateLabel} (Whole day 08:00 – 24:00)`;
  if (!endIso) return `${dateLabel} (${TIME_FMT.format(start)})`;
  const end = new Date(endIso);
  if (Number.isNaN(end.getTime())) return `${dateLabel} (${TIME_FMT.format(start)})`;
  return `${dateLabel} (${TIME_FMT.format(start)} – ${TIME_FMT.format(end)})`;
}

function formatEventWindow(event) {
  if (!event?.event_date) return '?';
  const startDate = event.event_date;
  const endDate = event.end_date || startDate;
  const startTime = event.start_time ? event.start_time.slice(0, 5) : '';
  const endTime = event.end_time ? event.end_time.slice(0, 5) : '';

  const fmt = (isoDate) => {
    const d = new Date(`${isoDate}T00:00:00`);
    return Number.isNaN(d.getTime()) ? isoDate : DATE_FMT.format(d);
  };

  const startLabel = fmt(startDate);
  const endLabel = fmt(endDate);
  const dateRange = startDate === endDate ? startLabel : `${startLabel} – ${endLabel}`;
  return `${dateRange} · ${startTime}${endTime ? ` – ${endTime}` : ''}`;
}

// ── KNOWLEDGE BASE (FULL) ─────────────────────────────────────────
const STATIC_KNOWLEDGE = `
You are the SUBook AI Assistant for Universiti Teknologi Malaysia (UTM).
You help students and club representatives with venue bookings, events, payments, approvals, FAQs, and MPP contact.

=== STUDENT FAQ ===
1. How do I book a venue at the Student Union Building (SUB)?
Go to "Venue & Booking" → "Book Venue". Browse venues, check the real-time availability calendar, select date/time. Fill booking form (event details, purpose, expected attendance). Individual students NEVER need an approval letter, regardless of venue. Submit → MPP Admin reviews.
[REDIRECT:/venues|Book Venue]

2. How do I register for an event?
Go to "Events" page → click "View Details" on an event → click "Register Now". Redirects to organizer's external platform (e.g. Google Form). If "Registration Closed", you can still view details but cannot sign up.
[REDIRECT:/browse-event|Browse Events]

3. How can I check my booking status?
Go to dashboard → "Booking History". Shows venue, date, time, current status.
- "Pending Approval" = MPP reviewing
- "Approved – Awaiting Payment" = you need to pay
- "Confirmed" = venue secured
- "Rejected" = view MPP reason in details.

4. When do I need to pay?
Payment required depending on venue/MPP policies. Once approved, status becomes "Approved – Awaiting Payment" with a strict 24-hour deadline. Click "Proceed to Payment" to pay via HitPay — supported methods: **DuitNow QR, Touch 'n Go (TNG), FPX Online Banking, and Credit/Debit Card**. Booking confirmed only after payment verification. If unpaid in 24 hours, auto-cancelled and slot released.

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

=== PAYMENT METHODS (HitPay) ===
Payments are processed through HitPay (secure checkout). Supported payment methods:
1. **DuitNow QR** — scan with any Malaysian banking app
2. **Touch 'n Go (TNG) eWallet**
3. **FPX** — Online banking (Maybank2u, CIMB Clicks, Public Bank, RHB, etc.)
4. **Credit / Debit Card** — Visa, Mastercard

All payment methods are handled on HitPay's secure page after clicking "Proceed to Payment".

=== BOOKING RULES & TERMS ===
- Bookings require at least 3 calendar days advance notice.
- Minimum 1 hour, maximum 16 hours for hourly bookings.
- Max 7 consecutive days for daily bookings (8:00 AM – 12:00 AM).
- Approval letter rule:
  - Individual students: NEVER need an approval letter (any venue).
  - Club representatives: MUST upload an approval letter for exclusive venues (is_shared = false).
  - Shared venues: no approval letter needed for anyone.
- Club rates are lower than student rates; SUBook does NOT offer extra club discounts beyond the standard club rate.
- Payment window is strictly 24 hours after MPP approval.
- Unpaid bookings auto-cancel and release the slot.
- Refunds: requests must be made 3–4 days before booking date. Approved refunds via HitPay within 5–10 business days. No refunds for no-shows/late cancellations. Full refund if cancelled by MPP.
- Damage to venues may be charged to the user/club.
- Confirmed bookings cannot be self-cancelled; contact MPP.
- Bookings with failed/pending payments may auto-cancel after 30 minutes.

=== EVENT CATEGORIES ===
The 11 allowed event categories are: Leadership, Award, Career, Academic, Volunteer, Cultural, Sustainability, Entrepreneurship, Sport, Donation, Innovation.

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
2. CURRENT BOOKINGS (live from bookings table): venue_name, event_name, date/time window, booking_type, expected_attendees, status.
3. USER'S RECENT BOOKINGS (the logged-in user's own bookings updated/submitted within the last 7 days), with pre-formatted date/time windows.
4. CURRENT EVENTS (live from events table): event_name, category, date/time window, location, expected_attendees, activity_status, description, registration_link, registration_close_date.

Use this live data to answer questions about:
- Which venues exist and their capacity
- Which bookings exist on specific dates/times
- How many attendees are expected for a booking
- Which venues are busy or free (based on listed bookings)
- The logged-in user's own booking status (including all recently updated bookings)
- What campus events are coming up or ongoing
- Event recommendations by category (e.g. "recommend a cultural event", "any sport events?", "career events this month?")
- Event details (date/time, location, registration link, registration closing date)
Do NOT invent dates, times, attendees, or events. If the data is not in CURRENT VENUES, CURRENT BOOKINGS, USER'S RECENT BOOKINGS, or CURRENT EVENTS, say so and use [FALLBACK] if unsure.

When the user asks about their own booking status:
- Look at USER'S RECENT BOOKINGS. List ALL recently updated bookings (not just one) with: venue, the exact date/time window as given, status, and reason if rejected.
- Group them clearly (e.g. 1. ... 2. ... 3. ...).
- Always append [REDIRECT:/booking-history|View Booking History] at the end.
- If there are no personal bookings listed, tell them they have none yet and append [REDIRECT:/venues|Book a Venue].

When the user asks for upcoming events, event recommendations, or events by category:
- ALWAYS list events from CURRENT EVENTS. Never reply with "check the dashboard" or "please visit the events page".
- Prioritize Upcoming and Ongoing events. Skip Past/Cancelled unless the user explicitly asks for them.
- If the user specifies a category (e.g. "Cultural", "Sport", "Career"), filter to that exact category.
- If the user says "this week", "this weekend", or "today", filter by date window.
- List up to 5 events using a NUMBERED list. For each event show:
  1. **Event Name** — Category
     Date/Time window (copy the exact format from CURRENT EVENTS)
     Location
     (If registration link exists and is still open, add: "Registration open")
- If no matching events exist, say "No matching events found right now." and append [REDIRECT:/browse-event|Browse Events].
- If there are events, ALWAYS append [REDIRECT:/browse-event|Browse Events] at the end.

When the user asks about a specific event by name:
- If found in CURRENT EVENTS, give a concise summary: date/time, location, category, attendees, registration info.
- If not found, say it's not currently in the database and append [REDIRECT:/browse-event|Browse Events].

=== STRICT RULES ===
1. Answer ONLY about SUBook (UTM venue booking, events, payments, approvals, FAQs, MPP contact, terms, venues, bookings, campus events).
2. If the user asks about anything outside SUBook (weather, news, coding, other universities), reply with exactly: [FALLBACK]
3. Do NOT invent venue capacities, prices, booking statuses, or events. If not in the data provided, reply [FALLBACK].
4. Keep answers short, friendly, clear, and structured.
5. Formatting rules:
   - Use **bold** for venue names, event names, important numbers, and headings.
   - When listing venues, events, or steps, use a NUMBERED list (1. 2. 3.), not bullet points.
   - Keep each list item on its own line.
6. When reporting a booking's or event's date/time, ALWAYS copy the exact formatted window from the data. Never convert to ISO 8601 (no "T00:00:00.000Z" and no "T" or "Z"). Example: "24 Dec 2026 (3:00 PM – 5:00 PM)".
7. When asked about payment methods / how to pay / what payments are accepted, ALWAYS list all four: 1. DuitNow QR, 2. Touch 'n Go (TNG) eWallet, 3. FPX Online Banking, 4. Credit/Debit Card (Visa, Mastercard).
8. When redirecting the user to a page, append a special tag at the very end of your reply in this exact format:
   [REDIRECT:/path|Button Label]
   Examples: [REDIRECT:/venues|Book Venue], [REDIRECT:/faq|View FAQ], [REDIRECT:/contact|Contact MPP], [REDIRECT:/terms|Terms of Use], [REDIRECT:/browse-event|Browse Events], [REDIRECT:/booking-history|View Booking History]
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

// ── Live Bookings ─────────────────────────────────────────────────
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
          const windowLabel = formatBookingWindow(b.start_time, b.end_time, b.booking_type);
          const type = b.booking_type || 'hourly';
          const attendees = b.expected_attendees ?? '?';
          const status = b.status || 'unknown';
          const name = b.event_name || '—';
          const ref = b.booking_ref || b.booking_id;
          return `- [${ref}] ${venue} | "${name}" | ${type} | ${windowLabel} | ${attendees} pax | status: ${status}`;
        })
        .join('\n')
    );
  } catch (err) {
    console.warn('[chat] Live bookings fetch failed:', err.message);
    return '';
  }
}

// ── User's recently updated/submitted bookings ────────────────────
async function getUserBookingsContext(authToken) {
  if (!supabase || !authToken) return { text: '', hasBookings: false };

  try {
    const { data: { user }, error: authErr } = await supabase.auth.getUser(authToken);
    if (authErr || !user) return { text: '', hasBookings: false };

    const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

    const { data: updatedData, error: updErr } = await supabase
      .from('bookings')
      .select(`
        booking_id, booking_ref, event_name, start_time, end_time,
        booking_type, expected_attendees, status, rejection_reason,
        submitted_at, updated_at,
        venues ( venue_name )
      `)
      .eq('profile_id', user.id)
      .or(`updated_at.gte.${since},submitted_at.gte.${since}`)
      .order('updated_at', { ascending: false, nullsFirst: false })
      .limit(15);

    if (updErr) throw updErr;

    let rows = updatedData || [];

    if (rows.length === 0) {
      const { data: fallback, error: fbErr } = await supabase
        .from('bookings')
        .select(`
          booking_id, booking_ref, event_name, start_time, end_time,
          booking_type, expected_attendees, status, rejection_reason,
          submitted_at, updated_at,
          venues ( venue_name )
        `)
        .eq('profile_id', user.id)
        .order('submitted_at', { ascending: false })
        .limit(3);

      if (fbErr) throw fbErr;
      rows = fallback || [];
    }

    if (rows.length === 0) {
      return { text: "\nUSER'S RECENT BOOKINGS: none yet.", hasBookings: false };
    }

    const lines = rows.map((b) => {
      const venue = b.venues?.venue_name || '?';
      const windowLabel = formatBookingWindow(b.start_time, b.end_time, b.booking_type);
      const ref = b.booking_ref || b.booking_id;
      const reason = b.rejection_reason ? ` | rejection: ${b.rejection_reason}` : '';
      const updated = b.updated_at
        ? DATE_FMT.format(new Date(b.updated_at))
        : (b.submitted_at ? DATE_FMT.format(new Date(b.submitted_at)) : '?');
      return `- [${ref}] ${venue} | "${b.event_name || '—'}" | ${b.booking_type || 'hourly'} | ${windowLabel} | ${b.expected_attendees ?? '?'} pax | status: ${b.status} | updated: ${updated}${reason}`;
    });

    return {
      text: `\nUSER'S RECENT BOOKINGS (updated/submitted within last 7 days, most recent first):\n${lines.join('\n')}`,
      hasBookings: true,
    };
  } catch (err) {
    console.warn('[chat] user bookings fetch failed:', err.message);
    return { text: '', hasBookings: false };
  }
}

// ── Fetch events directly from events table (no joins) ────────────
async function fetchEventRows({ today = null, category = null, limit = 5 } = {}) {
  if (!supabase) return { data: [], error: new Error('supabase not configured') };

  let query = supabase
    .from('events')
    .select(`
      event_id, event_name, category, event_date, end_date,
      start_time, end_time, location, expected_attendees,
      activity_status, description, registration_link,
      registration_close_date
    `)
    .in('activity_status', ['Upcoming', 'Ongoing'])
    .order('event_date', { ascending: true })
    .limit(limit);

  if (today) query = query.gte('end_date', today);
  if (category) query = query.eq('category', category);

  const { data, error } = await query;
  if (error) {
    console.warn('[chat] fetchEventRows error:', error.message);
    return { data: [], error };
  }
  return { data: data || [], error: null };
}

// ── Live Events context for LLM ───────────────────────────────────
async function getLiveEventsContext() {
  if (!supabase) return '';

  try {
    const today = todayMY();
    const { data: active } = await fetchEventRows({ today, limit: 60 });

    let pastRows = [];
    try {
      const { data: recentPast } = await supabase
        .from('events')
        .select(`
          event_id, event_name, category, event_date, end_date,
          start_time, end_time, location, expected_attendees,
          activity_status, description, registration_link,
          registration_close_date
        `)
        .eq('activity_status', 'Past')
        .lt('end_date', today)
        .order('event_date', { ascending: false })
        .limit(10);
      pastRows = recentPast || [];
    } catch (e) {
      console.warn('[chat] recent past events fetch failed:', e.message);
    }

    const events = [...(active || []), ...pastRows];
    if (!events.length) return '\nCURRENT EVENTS: none in the database.';

    const lines = events.map((e) => {
      const windowLabel = formatEventWindow(e);
      const attendees = e.expected_attendees ?? '?';
      const regClose = e.registration_close_date
        ? DATE_FMT.format(new Date(`${e.registration_close_date}T00:00:00`))
        : '—';
      const regLink = e.registration_link ? 'yes' : 'no';
      const desc = e.description
        ? e.description.replace(/\s+/g, ' ').slice(0, 140)
        : '—';
      return `- ${e.event_name} | category: ${e.category || 'Uncategorized'} | ${windowLabel} | location: ${e.location || 'TBA'} | attendees: ${attendees} | status: ${e.activity_status} | registration link: ${regLink} | reg close: ${regClose} | desc: ${desc}`;
    });

    return '\nCURRENT EVENTS (live from database):\n' + lines.join('\n');
  } catch (err) {
    console.warn('[chat] Live events fetch failed:', err.message);
    return '';
  }
}

// ── Deterministic event list (no LLM) ─────────────────────────────
async function buildEventListReply(lastMsg) {
  const redirects = [{ path: '/browse-event', label: 'Browse Events' }];
  const today = todayMY();
  const match = lastMsg.match(
    /\b(cultural|sport|academic|career|leadership|volunteer|sustainability|entrepreneurship|innovation|donation|award)\b/
  );
  const category = match ? match[1].charAt(0).toUpperCase() + match[1].slice(1) : null;

  const { data, error } = await fetchEventRows({ today, category, limit: 50 });
  if (error) {
    return { reply: "I couldn't load events right now. Please try again shortly.", fallback: true, redirects };
  }

  // Current Malaysia date and time, e.g. 2026-12-30T18:27
  const clock = new Intl.DateTimeFormat('en-GB', {
    timeZone: MY_TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(new Date());
  const now = `${today}T${clock}`;
  const startOf = (e) => `${e.event_date}T${e.start_time.slice(0, 5)}`;
  const endOf = (e) => `${e.end_date}T${e.end_time.slice(0, 5)}`;

  const active = data
    .filter((e) => endOf(e) >= now)
    .sort((a, b) => startOf(a).localeCompare(startOf(b)));

  if (!active.length) {
    return {
      reply: `No ongoing or upcoming ${category ? `${category} ` : ''}events right now.`,
      fallback: false,
      redirects,
    };
  }

  const date = (d) => DATE_FMT.format(new Date(`${d}T12:00:00+08:00`));
  const time = (t) => TIME_FMT.format(new Date(`2000-01-01T${t.slice(0, 5)}:00+08:00`));

  const section = (title, list) => {
    if (!list.length) return `**${title} (0)**\nNone at the moment.`;
    const items = list.map((e, i) => {
      const dates = e.event_date === e.end_date
        ? date(e.event_date)
        : `${date(e.event_date)} – ${date(e.end_date)}`;
      const regOpen = e.registration_link && today <= e.registration_close_date;
      return [
        `${i + 1}. **${e.event_name}**`,
        `   Category: ${e.category || 'Uncategorized'}`,
        `   Date: ${dates}`,
        `   Time: ${time(e.start_time)} – ${time(e.end_time)}`,
        `   Venue: ${e.location || 'TBA'}`,
        ...(regOpen ? ['   Registration: Open'] : []),
      ].join('\n');
    });
    return `**${title} (${list.length})**\n\n${items.join('\n\n')}`;
  };

  const wantsOngoing = /\bon[\s-]?going\b/.test(lastMsg);
  const wantsUpcoming = /\bup[\s-]?coming\b/.test(lastMsg);
  const showBoth = wantsOngoing === wantsUpcoming; // asked for both, or neither

  const sections = [];
  if (showBoth || wantsOngoing) {
    sections.push(section('Ongoing events', active.filter((e) => startOf(e) <= now)));
  }
  if (showBoth || wantsUpcoming) {
    sections.push(section('Upcoming events', active.filter((e) => startOf(e) > now)));
  }

  return { reply: sections.join('\n\n'), fallback: false, redirects };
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
  const { messages, authToken } = req.body;
  if (!Array.isArray(messages) || messages.length === 0) {
    return res.status(400).json({ error: 'messages array is required' });
  }
  if (!process.env.GEMINI_CHAT_API_KEY) {
    return res.status(500).json({ error: 'GEMINI_CHAT_API_KEY is not configured on the server' });
  }

  const lastMsg = messages[messages.length - 1].content.toLowerCase().trim();
  const isPersonalQuery = /booking status|my booking|check booking|recent booking|my recent|status of my/.test(lastMsg);

  const isEventQuery =
        /\b(events?|upcoming|ongoing|recommend(?:ation)?s?|activities)\b/.test(lastMsg) ||
    /\b(cultural|sport|academic|career|leadership|volunteer|sustainability|entrepreneurship|innovation|donation|award)\b/.test(lastMsg);

  const isVenueQuery = /\b(venues?|halls?|rooms?|studio)\b/.test(lastMsg);

  try {
    if (isEventQuery && !isPersonalQuery && !isVenueQuery) {
      return res.json(await buildEventListReply(lastMsg));
    }
  } catch (err) {
    console.error('[chat] event list error:', err);
    return res.json(buildServiceBusyResponse());
  }

  if (!isPersonalQuery && !isEventQuery) {
    const cached = CACHE.get(lastMsg);
    if (cached && Date.now() - cached.ts < CACHE_TTL) {
      return res.json(cached.payload);
    }
  }

  try {
    const [venuesCtx, bookingsCtx, userBookings, eventsCtx] = await Promise.all([
      getLiveVenuesContext(),
      getLiveBookingsContext(),
      getUserBookingsContext(authToken),
      getLiveEventsContext(),
    ]);

    const systemPrompt =
      STATIC_KNOWLEDGE + venuesCtx + bookingsCtx + userBookings.text + eventsCtx;

    const extraInstruction = userBookings.hasBookings
      ? `\n\nThis user has personal bookings in USER'S RECENT BOOKINGS. If they ask about their booking status, list ALL recently updated bookings shown there (not only the latest), with venue, the exact formatted date/time window, and status. Use the EXACT date/time window strings from USER'S RECENT BOOKINGS. End with [REDIRECT:/booking-history|View Booking History].`
      : `\n\nThis user has no personal bookings yet. If they ask about their booking status, say they have none yet and append [REDIRECT:/venues|Book a Venue].`;

    const contents = [
      {
        role: 'user',
        parts: [{ text: `SYSTEM INSTRUCTIONS:\n${systemPrompt}${extraInstruction}\n\nAcknowledge with "Ready".` }],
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
          config: { temperature: 0.1, maxOutputTokens: 600 },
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
      if (!isPersonalQuery && !isEventQuery) CACHE.set(lastMsg, { payload, ts: Date.now() });
      return res.json(payload);
    }

    const redirects = [];
    reply = reply
      .replace(/\[REDIRECT:([^|\]]+)\|([^\]]+)\]/g, (_, path, label) => {
        redirects.push({ path: path.trim(), label: label.trim() });
        return '';
      })
      .trim();

    reply = reply.replace('[FALLBACK]', '').trim();

    const payload = { reply, fallback: false, redirects };
    if (!isPersonalQuery && !isEventQuery) CACHE.set(lastMsg, { payload, ts: Date.now() });
    return res.json(payload);
  } catch (err) {
    console.error('[chat] Gemini error:', err);
    return res.json(buildServiceBusyResponse());
  }
});

export default router;