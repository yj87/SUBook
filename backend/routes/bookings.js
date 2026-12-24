import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { createClient } from '@supabase/supabase-js';
import { requireMPPAdmin } from '../middleware/auth.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../.env') });
dotenv.config();

const router = express.Router();

const supabaseUrl = process.env.SUPABASE_URL
  ?.replace(/\/rest\/v1\/?$/, '');

const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const supabaseAnonKey = process.env.SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseKey) {
  throw new Error(
    'Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY'
  );
}

if (!supabaseAnonKey) {
  throw new Error('Missing SUPABASE_ANON_KEY');   // ← add this
}

const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
  },
});

function userScopedClient(accessToken) {
  return createClient(
    supabaseUrl,
    supabaseAnonKey,
    {
      global: { headers: { Authorization: `Bearer ${accessToken}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    }
  );
}

const ACTIVE_BOOKING_STATUSES = [
  'pending',
  'pending_approval',
  'confirmed',
  'approved_awaiting_payment',
  'refunded',
];

// True when an MPP admin has blocked any part of this time and not reopened it.
async function isVenueBlocked(venueId, startTime, endTime) {
  const { data, error } = await supabase
    .from('venue_blocks')
    .select('block_id')
    .eq('venue_id', venueId)
    .is('reopened_at', null)
    .lt('start_time', new Date(endTime).toISOString())
    .gt('end_time', new Date(startTime).toISOString())
    .limit(1);
  if (error) throw error;
  return (data || []).length > 0;
}

const CALENDAR_BOOKING_STATUSES = ['confirmed','refunded'];

const BOOKING_FIELDS = `
  booking_id,
  booking_ref,
  event_name,
  purpose,
  booking_type,
  start_time,
  end_time,
  date,
  updated_at,
  status,
  venue_id
`;

// The MPP All Bookings popup lists everything known about a booking.
const MANAGEMENT_BOOKING_SELECT = `${BOOKING_FIELDS},
  expected_attendees,
  approval_letter_url,
  submitted_at,
  quoted_rate,
  quoted_deposit,
  payment_deadline,
  paid_at,
  rejection_reason,
  venues (venue_name, capacity),
  profiles!bookings_profile_id_fkey (full_name, matric_no, role, email, phone_no)
`;

// Adds each booking's payment records (newest first) as `payments`.
// Payments are extra detail: if they cannot be read, the bookings are still returned without them.
async function attachPayments(bookings) {
  const byBooking = new Map();
  try {
    const { data: payments, error } = await supabase
      .from('payments')
      .select('booking_id, payment_status, payment_method, amount, transaction_reference, payment_date, created_at')
      .order('created_at', { ascending: false });
    if (error) throw error;

    [...(payments || [])]
      .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))
      .forEach((p) => {
        const list = byBooking.get(p.booking_id) || [];
        list.push(p);
        byBooking.set(p.booking_id, list);
      });
  } catch (paymentsReadError) {
    console.error('Booking payments read error:', paymentsReadError);
  }

  return bookings.map((b) => ({ ...b, payments: byBooking.get(b.booking_id) || [] }));
}

// GET /api/bookings/calendar
// Return every visible booking intersecting the requested Malaysia-time week.
router.get('/calendar', requireMPPAdmin, async (req, res) => {
  const { start, end, venue_id: venueId } = req.query;
  const startDate = new Date(start);
  const endDate = new Date(end);

  if (!start || !end || !Number.isFinite(startDate.getTime()) || !Number.isFinite(endDate.getTime()) || startDate >= endDate) {
    return res.status(400).json({ success: false, error: 'Valid start and end dates are required' });
  }

  try {
    const requestedStart = startDate.toISOString();
    const requestedEnd = endDate.toISOString();

    // Fetch the full date-overlap set first. Status filtering is kept here so
    // diagnostics can distinguish an empty Supabase result from bookings that
    // were intentionally excluded because they are not confirmed.
    let query = supabase
      .from('bookings')
      .select(MANAGEMENT_BOOKING_SELECT)
      .lt('start_time', requestedEnd)
      .gt('end_time', requestedStart);
    if (venueId) query = query.eq('venue_id', venueId);
    const { data, error } = await query.order('start_time', { ascending: true });

    if (error) {
      console.error('[Calendar] Supabase query failed:', {
        code: error.code || null,
        message: error.message,
      });
      throw error;
    }

    const rawBookings = data || [];
    const bookings = await attachPayments(
      rawBookings.filter((booking) =>
        CALENDAR_BOOKING_STATUSES.includes(String(booking.status || '').trim().toLowerCase())
      )
    );

    console.log('[Calendar Debug]', {
      'Query Status': 'Success',
      'Raw Record Count': rawBookings.length,
      'Filtered Record Count': bookings.length,
      'Returned Booking Count': bookings.length,
    });

    return res.status(200).json({ success: true, bookings });
  } catch (error) {
    console.error('Calendar bookings error:', error.message || error);
    return res.status(500).json({ success: false, error: 'Unable to retrieve calendar bookings' });
  }
});

// GET /api/bookings/management
// Return all booking lifecycle records for the MPP management list.
router.get('/management', requireMPPAdmin, async (req, res) => {
  const { scope = 'all', search = '', venue_id: venueId, confirmed_only: confirmedOnly } = req.query;
  if (!['active', 'past', 'all'].includes(scope)) {
    return res.status(400).json({ success: false, error: 'scope must be active, past, or all' });
  }

  try {
    let query = supabase
      .from('bookings')
      .select(MANAGEMENT_BOOKING_SELECT)
      .order('updated_at', { ascending: false, nullsFirst: false })
      .order('booking_id', { ascending: false });

    if (scope === 'active') query = query.gt('end_time', new Date().toISOString());
    else if (scope === 'past') query = query.lte('end_time', new Date().toISOString());
    if (confirmedOnly === 'true') query = query.eq('status', 'confirmed');
    if (venueId) query = query.eq('venue_id', venueId);
    if (search.trim()) query = query.ilike('booking_ref', `%${search.trim()}%`);

    const { data, error } = await query;
    if (error) throw error;

    const bookings = await attachPayments(data || []);
    return res.status(200).json({ success: true, bookings });
  } catch (error) {
    console.error('Booking management error:', error);
    return res.status(500).json({ success: false, error: 'Unable to retrieve bookings' });
  }
});

const MAX_DAILY_DAYS = 7;

// Bookings must start 3 days after today.
const MIN_ADVANCE_DAYS = 3;

// Return date and hour in Malaysia time.
function malaysiaParts(date) {
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kuala_Lumpur',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
    minute: '2-digit',
  });

  const parts = Object.fromEntries(
    formatter.formatToParts(date)
      .filter((p) => p.type !== 'literal')
      .map((p) => [p.type, p.value])
  );

  return {
    day: `${parts.year}-${parts.month}-${parts.day}`,
    hour: Number(parts.hour),
    minute: Number(parts.minute),
  };
}

// Returns true if the start date is >= today + MIN_ADVANCE_DAYS (Malaysia time).
function meetsMinAdvance(startValue) {
  const start = new Date(startValue);
  if (!Number.isFinite(start.getTime())) return false;

  const startDay = malaysiaParts(start).day;
  const today = malaysiaParts(new Date()).day;

  const todayDate = new Date(`${today}T00:00:00+08:00`);
  const startDate = new Date(`${startDay}T00:00:00+08:00`);

  const diffDays = (startDate - todayDate) / 86400000;
  return diffDays >= MIN_ADVANCE_DAYS;
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const isUUID = (value) =>
  typeof value === 'string' && UUID_REGEX.test(value);

// Validate one-hour slots between 8 AM and midnight.
// Multiple consecutive hours are supported.
function validateBookingTime(startValue, endValue) {
  const start = new Date(startValue);
  const end = new Date(endValue);

  if (
    !Number.isFinite(start.getTime()) ||
    !Number.isFinite(end.getTime())
  ) {
    return 'Invalid booking date or time';
  }

  if (start.getTime() <= Date.now()) {
    return 'Booking must be in the future';
  }

  const durationHours =
    (end.getTime() - start.getTime()) / 3600000;

  if (
    !Number.isInteger(durationHours) ||
    durationHours < 1 ||
    durationHours > 16
  ) {
    return 'Duration must be 1 to 16 whole hours';
  }

  const startLocal = malaysiaParts(start);
  const endLocal = malaysiaParts(end);

  if (
    startLocal.minute !== 0 ||
    endLocal.minute !== 0 ||
    startLocal.hour < 8 ||
    startLocal.hour > 23
  ) {
    return 'Slots must use whole hours starting from 8 AM';
  }

  // Enforce a continuous booking within one
  // Malaysia operating day, ending by midnight.
  const midnight = new Date(
    start.getTime() +
    (24 - startLocal.hour) * 3600000
  );

  if (end.getTime() > midnight.getTime()) {
    return 'Bookings cannot extend past midnight';
  }

  return null;
}

// Validate daily booking span: 8 AM day 1 → midnight after day N.
// `dates` is an array of YYYY-MM-DD strings (must be consecutive).
function validateDailyRange(dates, startValue, endValue) {
  if (!Array.isArray(dates) || dates.length < 1) {
    return 'Daily booking requires at least one date';
  }
  if (dates.length > MAX_DAILY_DAYS) {
    return `Daily booking cannot exceed ${MAX_DAILY_DAYS} days`;
  }

  const sorted = [...dates].sort();

  for (let i = 0; i < sorted.length; i++) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(sorted[i])) {
      return 'Invalid date format in daily booking';
    }
    if (i > 0) {
      const prev = new Date(`${sorted[i - 1]}T00:00:00+08:00`);
      const curr = new Date(`${sorted[i]}T00:00:00+08:00`);
      if ((curr - prev) / 86400000 !== 1) {
        return 'Daily booking dates must be consecutive';
      }
    }
  }

  const expectedStart = new Date(
    `${sorted[0]}T08:00:00+08:00`
  );
  const lastMidnight = new Date(
    `${sorted[sorted.length - 1]}T00:00:00+08:00`
  );
  const expectedEnd = new Date(
    lastMidnight.getTime() + 24 * 3600000
  );

  const start = new Date(startValue);
  const end = new Date(endValue);

  if (
    !Number.isFinite(start.getTime()) ||
    !Number.isFinite(end.getTime())
  ) {
    return 'Invalid daily booking time';
  }
  if (start.getTime() !== expectedStart.getTime()) {
    return 'Daily booking must start at 8 AM on the first date';
  }
  if (end.getTime() !== expectedEnd.getTime()) {
    return 'Daily booking must end at midnight after the last date';
  }
  if (start.getTime() <= Date.now()) {
    return 'Booking must be in the future';
  }

  return null;
}

// Authenticate Supabase Auth access token.
// Do not accept profile_id from the request body.
async function requireBookingUser(req, res, next) {
  try {
    const authorization = req.headers.authorization || '';
    const match = authorization.match(/^Bearer (.+)$/i);

    if (!match) {
      return res.status(401).json({
        success: false,
        error: 'Authentication required',
      });
    }

    const { data, error } =
      await supabase.auth.getUser(match[1]);

    if (error || !data?.user) {
      return res.status(401).json({
        success: false,
        error: 'Invalid or expired session',
      });
    }

    const { data: profile, error: profileError } =
      await supabase
        .from('profiles')
        .select('profile_id, role')
        .eq('profile_id', data.user.id)
        .maybeSingle();

    if (profileError) throw profileError;

    if (!profile) {
      return res.status(403).json({
        success: false,
        error: 'User profile not found',
      });
    }

    let clubId = null;
    if (profile.role === 'club_representative') {
      const { data: club, error: clubErr } = await supabase
        .from('clubs')
        .select('club_id')
        .eq('representative_id', profile.profile_id)
        .maybeSingle();

      if (clubErr) throw clubErr;
      clubId = club?.club_id ?? null;
    }

    req.bookingProfile = { ...profile, club_id: clubId };
    next();
  } catch (error) {
    console.error('Booking authentication error:', error);

    return res.status(500).json({
      success: false,
      error: 'Unable to verify user',
    });
  }
}

// ========================================
// POST /api/bookings/create-booking
// Supports hourly and daily bookings.
// Category A (is_shared=false): exclusive room.
// Category B (is_shared=true): capacity-sum.
// ========================================

router.post(
  '/create-booking',
  requireBookingUser,
  async (req, res) => {
    try {
        const {
        venueId,
        clubId = null,
        bookingType = 'hourly',
        dates = [],
        event_name,
        purpose,
        phone_no,
        expected_attendees,
        start_time,
        end_time,
        approval_letter_url, // <--- ADDED HERE
      } = req.body || {};

      // ---------- Basic field validation ----------
      if (
        !isUUID(venueId) ||
        (clubId !== null && !isUUID(clubId)) ||
        typeof purpose !== 'string' || !purpose.trim()
      ) {
        return res.status(400).json({
          success: false,
          error: 'Invalid or missing booking information',
        });
      }

      if (purpose.length > 2000) {
        return res.status(400).json({
          success: false,
          error: 'Purpose is too long',
        });
      }

      if (
        event_name != null &&
        (typeof event_name !== 'string' || event_name.length > 200)
      ) {
        return res.status(400).json({
          success: false,
          error: 'Event name is too long',
        });
      }

      if (!['hourly', 'daily'].includes(bookingType)) {
        return res.status(400).json({
          success: false,
          error: 'Invalid booking type',
        });
      }

      if (clubId && !isUUID(clubId)) {
        return res.status(400).json({
          success: false,
          error: 'Invalid clubId',
        });
      }

      if (req.bookingProfile.role === 'club_representative' && !req.bookingProfile.club_id) {
        return res.status(400).json({
          success: false,
          error: 'No club is linked to your account. Please contact an MPP admin.',
        });
      }

      // ---------- Fetch venue ----------
      const { data: venue, error: venueError } =
        await supabase
          .from('venues')
          .select(`
            venue_id,
            capacity,
            venue_status,
            hourly_rate,
            hourly_deposit,
            daily_rate,
            daily_deposit,
            is_shared
          `)
          .eq('venue_id', venueId)
          .maybeSingle();

      if (venueError) throw venueError;

      if (!venue) {
        return res.status(404).json({
          success: false,
          error: 'Venue not found',
        });
      }

      if (venue.venue_status !== 'available') {
        return res.status(409).json({
          success: false,
          error: 'Venue is currently unavailable',
        });
      }

      const isShared = venue.is_shared === true;
      const capacity = Math.max(
        1,
        Number(venue.capacity) || 1
      );

      // ---------- Attendees ----------
      // Category A: forced to 1.
      // Category B: required, 1..capacity.
      let attendees;
      if (isShared) {
        if (
          !Number.isInteger(expected_attendees) ||
          expected_attendees < 1
        ) {
          return res.status(400).json({
            success: false,
            error:
              'Expected attendees is required for this venue',
          });
        }
        if (expected_attendees > capacity) {
          return res.status(400).json({
            success: false,
            error: `Expected attendees exceed venue capacity (${capacity})`,
          });
        }
        attendees = expected_attendees;
      } else {
        attendees = isNaN(Number(expected_attendees))
          ? 1
          : Math.max(1, Number(expected_attendees));
      }

      // ---------- Time + pricing ----------
      let quotedRate;
      let quotedDeposit;
      let durationHours;

      if (bookingType === 'hourly') {
        const timeError = validateBookingTime(
          start_time,
          end_time
        );
        if (timeError) {
          return res.status(400).json({
            success: false,
            error: timeError,
          });
        }

        if (!meetsMinAdvance(start_time)) {
          return res.status(400).json({
            success: false,
            error: `Bookings must be made at least ${MIN_ADVANCE_DAYS} calendar days in advance.`,
          });
        }

        durationHours =
          (new Date(end_time) - new Date(start_time)) /
          3600000;

        quotedRate =
          Number(venue.hourly_rate) * durationHours;
        quotedDeposit = Number(venue.hourly_deposit);
      } else {
        const rangeError = validateDailyRange(
          dates,
          start_time,
          end_time
        );
        if (rangeError) {
          return res.status(400).json({
            success: false,
            error: rangeError,
          });
        }
        if (!meetsMinAdvance(start_time)) {
          return res.status(400).json({
            success: false,
            error: `Bookings must be made at least ${MIN_ADVANCE_DAYS} calendar days in advance.`,
          });
        }

        durationHours = dates.length * 16;
        quotedRate =
          Number(venue.daily_rate) * dates.length;
        quotedDeposit = Number(venue.daily_deposit);
      }

      if (
        !Number.isFinite(quotedRate) ||
        !Number.isFinite(quotedDeposit) ||
        quotedRate < 0 ||
        quotedDeposit < 0
      ) {
        return res.status(500).json({
          success: false,
          error: 'Venue pricing is not configured',
        });
      }

      // ---------- Blocked by MPP ----------
      if (await isVenueBlocked(venueId, start_time, end_time)) {
        return res.status(409).json({
          success: false,
          error: 'This time has been blocked by MPP. Please choose another time.',
        });
      }

      // ---------- Overlap / capacity check ----------
      const { data: overlaps, error: overlapError } =
        await supabase
          .from('bookings')
          .select(
            'start_time, end_time, expected_attendees'
          )
          .eq('venue_id', venueId)
          .lt('start_time', new Date(end_time).toISOString())
          .gt('end_time', new Date(start_time).toISOString())
          .in('status', ACTIVE_BOOKING_STATUSES);

      if (overlapError) throw overlapError;

      const active = overlaps || [];

      if (isShared) {
        for (
          let hour = 0;
          hour < durationHours;
          hour++
        ) {
          const slotStart =
            new Date(start_time).getTime() +
            hour * 3600000;
          const slotEnd = slotStart + 3600000;

          const occupied = active
            .filter(
              (b) =>
                new Date(b.start_time).getTime() <
                  slotEnd &&
                new Date(b.end_time).getTime() >
                  slotStart
            )
            .reduce(
              (sum, b) =>
                sum + (Number(b.expected_attendees) || 1),
              0
            );

          if (occupied + attendees > capacity) {
            const remaining = Math.max(0, capacity - occupied);
            return res.status(409).json({
              success: false,
              error:
                remaining === 0
                ? `This slot is fully booked (${capacity} of ${capacity} places taken). Please choose another time.`
                : `Only ${remaining} place${remaining === 1 ? '' : 's'} left in this slot. Please reduce your attendees or choose another time.`,
            });
          }
        }
      } else {
        if (active.length > 0) {
          return res.status(409).json({
            success: false,
            error:
              'One or more requested slots are already booked',
          });
        }
      }

      // ---------- Insert ----------
      const { data: booking, error: insertError } =
        await supabase
          .from('bookings')
          .insert({
            profile_id: req.bookingProfile.profile_id,
            club_id: req.bookingProfile.club_id,
            venue_id: venueId,
            booking_type: bookingType,
            event_name:
              typeof event_name === 'string' && event_name.trim()
                ? event_name.trim()
                : null,
            purpose: purpose.trim(),
            expected_attendees: attendees,
            start_time: new Date(start_time).toISOString(),
            end_time: new Date(end_time).toISOString(),
            date: new Date(start_time).toISOString(),
            status: 'pending_approval',
            quoted_rate: quotedRate.toFixed(2),
            quoted_deposit: quotedDeposit.toFixed(2),
            approval_letter_url: approval_letter_url || null, // <--- ADDED HERE
          })
          .select(
            'booking_id, venue_id, booking_type, status, start_time, end_time, quoted_rate, quoted_deposit'
          )
          .single();

      if (insertError) throw insertError;

      return res.status(201).json({
        success: true,
        message: 'Booking request submitted successfully',
        booking,
      });
    } catch (error) {
      console.error('Create booking error:', error);

      return res.status(500).json({
        success: false,
        error: 'Unable to create booking request',
      });
    }
  }
);

// ========================================
// POST /api/bookings/approve-booking
// MPP admin approves a pending booking
// ========================================

router.post(
  '/approve-booking',
  requireMPPAdmin,
  async (req, res) => {
    const { bookingId } = req.body || {};

    if (!isUUID(bookingId)) {
      return res.status(400).json({
        success: false,
        error: 'Valid bookingId is required',
      });
    }

    const token = (req.headers.authorization || '').match(/^Bearer (.+)$/i)?.[1];
    if (!token) {
      return res.status(401).json({
        success: false,
        error: 'Missing auth token',
      });
    }

    try {
      const { data: row, error: fetchErr } = await supabase
        .from('bookings')
        .select('booking_id, venue_id, status, booking_type, start_time, end_time')
        .eq('booking_id', bookingId)
        .maybeSingle();

      if (fetchErr) throw fetchErr;

      if (!row) {
        return res.status(404).json({
          success: false,
          error: 'Booking not found',
        });
      }

      if (row.status !== 'pending_approval') {
        return res.status(409).json({
          success: false,
          error: `Booking is "${row.status}", not pending approval`,
        });
      }

      const cutoff =
        row.booking_type === 'daily'
          ? new Date(row.end_time)
          : new Date(row.start_time);

      if (!Number.isFinite(cutoff.getTime()) || cutoff.getTime() <= Date.now()) {
        return res.status(400).json({
          success: false,
          error: 'This booking date has already passed and can no longer be approved.',
        });
      }

      if (await isVenueBlocked(row.venue_id, row.start_time, row.end_time)) {
        return res.status(409).json({
          success: false,
          error: 'This slot is blocked. Reopen it in Venue Management first, or reject this request.',
        });
      }
    } catch (guardErr) {
      console.error('Approve pre-check error:', guardErr);
      return res.status(500).json({
        success: false,
        error: 'Unable to verify booking before approval',
      });
    }

    try {
      // ⬇️ THE FIX: use user-scoped client so auth.uid() resolves
      const userScoped = userScopedClient(token);

      const { data, error } = await userScoped.rpc(
        'approve_booking_with_capacity',
        { p_booking_id: bookingId }
      );

      if (error) {
        console.error('Approval RPC error:', error);

        if (error.code === 'P0001') {
          return res.status(409).json({
            success: false,
            error: error.message,
          });
        }

        return res.status(503).json({
          success: false,
          error: 'Booking approval service unavailable',
        });
      }

      if (data?.payment_deadline) {
        scheduleExpiryForBooking({
          booking_id: bookingId,
          status: 'approved_awaiting_payment',
          payment_deadline: data.payment_deadline,
        });
      }

      // Audit log stays on service role — user_id comes from req.user
      const { error: logError } = await supabase
        .from('audit_logs')
        .insert({
          user_id: req.user.id,
          action: 'APPROVE_BOOKING',
          details: {
            bookingId,
            approved_at: new Date().toISOString(),
            ...(data?.payment_free ? { payment_free: true } : {}),
          },
        });

      if (logError) {
        console.error('Approval audit log error:', logError);
        return res.status(200).json({
          success: true,
          message: 'Booking approved, but audit logging failed',
          booking: data,
          audit_logged: false,
        });
      }

      return res.status(200).json({
        success: true,
        message: 'Booking approved successfully',
        booking: data,
        audit_logged: true,
      });
    } catch (error) {
      console.error('Approve booking error:', error);
      return res.status(500).json({
        success: false,
        error: 'Internal server error',
      });
    }
  }
);

// ========================================
// POST /api/bookings/reject-booking
// MPP admin rejects a pending booking
// ========================================

router.post(
  '/reject-booking',
  requireMPPAdmin,
  async (req, res) => {
    const { bookingId, reason } = req.body || {};

    if (!isUUID(bookingId)) {
      return res.status(400).json({
        success: false,
        error: 'Valid bookingId is required',
      });
    }

    const trimmed = String(reason ?? '').trim();
    if (trimmed.length < 10) {
      return res.status(400).json({
        success: false,
        error: 'Reason must be at least 10 characters',
      });
    }
    if (trimmed.length > 500) {
      return res.status(400).json({
        success: false,
        error: 'Reason must be at most 500 characters',
      });
    }

    const token = (req.headers.authorization || '').match(/^Bearer (.+)$/i)?.[1];
    if (!token) {
      return res.status(401).json({
        success: false,
        error: 'Missing auth token',
      });
    }

    try {
      // ⬇️ THE FIX: same user-scoped client
      const userScoped = userScopedClient(token);

      const { data, error } = await userScoped.rpc(
        'reject_booking',
        {
          p_booking_id: bookingId,
          p_reason: trimmed,
        }
      );

if (error) {
  console.error('Reject RPC error:', error);

  if (error.code === '42501') {
    return res.status(403).json({ success: false, error: error.message });
  }
  if (error.code === 'P0002') {
    return res.status(404).json({ success: false, error: error.message });
  }
  if (error.code === 'P0001') {
    return res.status(409).json({ success: false, error: error.message });
  }

  return res.status(503).json({
    success: false,
    error: 'Booking rejection service unavailable',
  });
}

      const { error: logError } = await supabase
        .from('audit_logs')
        .insert({
          user_id: req.user.id,
          action: 'REJECT_BOOKING',
          details: {
            bookingId,
            reason: trimmed,
            rejected_at: new Date().toISOString(),
          },
        });

      if (logError) {
        console.error('Rejection audit log error:', logError);
        return res.status(200).json({
          success: true,
          message: 'Booking rejected, but audit logging failed',
          booking: data,
          audit_logged: false,
        });
      }

      return res.status(200).json({
        success: true,
        message: 'Booking rejected successfully',
        booking: data,
        audit_logged: true,
      });
    } catch (error) {
      console.error('Reject booking error:', error);
      return res.status(500).json({
        success: false,
        error: 'Internal server error',
      });
    }
  }
);

// ========================================
// POST /api/bookings/remind-booking
// MPP admin sends a payment reminder to the applicant
// ========================================

router.post(
  '/remind-booking',
  requireMPPAdmin,
  async (req, res) => {
    const { bookingId } = req.body || {};

    if (!isUUID(bookingId)) {
      return res.status(400).json({
        success: false,
        error: 'Valid bookingId is required',
      });
    }

    try {
      // 1. Fetch the booking + applicant + venue
      const { data: booking, error: fetchError } = await supabase
        .from('bookings')
        .select(`
          booking_id,
          booking_ref,
          status,
          payment_deadline,
          start_time,
          profile_id,
          quoted_rate,
          quoted_deposit,
          venues ( venue_name )
        `)
        .eq('booking_id', bookingId)
        .maybeSingle();

      if (fetchError) throw fetchError;

      if (!booking) {
        return res.status(404).json({
          success: false,
          error: 'Booking not found',
        });
      }

      // 2. Only allow reminders for bookings awaiting payment
      if (booking.status !== 'approved_awaiting_payment') {
        return res.status(409).json({
          success: false,
          error: `Cannot send reminder: booking is "${booking.status}", not awaiting payment`,
        });
      }

      // 3. Rate limit: don't send more than one reminder per booking per 6 hours
      const sixHoursAgo = new Date(Date.now() - 6 * 60 * 60 * 1000).toISOString();
      const { data: recent, error: recentError } = await supabase
        .from('notifications')
        .select('notification_id')
        .eq('booking_id', bookingId)
        .eq('title', 'Payment Reminder')
        .gte('created_at', sixHoursAgo)
        .limit(1);

      if (recentError) throw recentError;

      if (recent && recent.length > 0) {
        return res.status(429).json({
          success: false,
          error: 'A reminder was already sent to this applicant in the last 6 hours',
        });
      }

      // 4. Build the message
      const deadlineText = booking.payment_deadline
        ? new Intl.DateTimeFormat('en-MY', {
            day: 'numeric', month: 'short', year: 'numeric',
            hour: 'numeric', minute: '2-digit', hour12: true,
            timeZone: 'Asia/Kuala_Lumpur',
          }).format(new Date(booking.payment_deadline))
        : 'the deadline';

      const venueName = booking.venues?.venue_name || 'the venue';

      // Add in cents so values like 0.10 + 0.20 stay exact.
      const toCents = (v) => Math.round(Number(v || 0) * 100);
      const totalDue = ((toCents(booking.quoted_rate) + toCents(booking.quoted_deposit)) / 100).toFixed(2);

      const message = `Reminder: your booking ${booking.booking_ref || ''} for ${venueName} is awaiting payment. Total due: RM${totalDue} (rental + refundable deposit). Please complete payment before ${deadlineText} to avoid automatic cancellation.`;

      // 5. Insert the notification
      const { data: notification, error: insertError } = await supabase
        .from('notifications')
        .insert({
          profile_id: booking.profile_id,
          booking_id: booking.booking_id,
          title: 'Payment Reminder',
          message,
        })
        .select('notification_id, profile_id, booking_id, title, message, created_at')
        .single();

      if (insertError) throw insertError;

      // 6. Audit log (best-effort, don't fail the request if it errors)
      const { error: logError } = await supabase
        .from('audit_logs')
        .insert({
          user_id: req.user.id,
          action: 'SEND_PAYMENT_REMINDER',
          details: {
            bookingId,
            notificationId: notification.notification_id,
            sent_at: new Date().toISOString(),
          },
        });

      if (logError) {
        console.error('Reminder audit log error:', logError);
      }

      return res.status(200).json({
        success: true,
        message: 'Reminder sent to applicant',
        notification,
      });
    } catch (error) {
      console.error('Send reminder error:', error);
      return res.status(500).json({
        success: false,
        error: 'Internal server error',
      });
    }
  }
);

// ========================================
// GET /api/bookings/last-reminder?bookingId=...
// MPP admin: when was the latest payment reminder sent for this booking?
// ========================================

router.get('/last-reminder', requireMPPAdmin, async (req, res) => {
  const { bookingId } = req.query;

  if (!isUUID(bookingId)) {
    return res.status(400).json({ success: false, error: 'Valid bookingId is required' });
  }

  try {
    const { data, error } = await supabase
      .from('notifications')
      .select('created_at')
      .eq('booking_id', bookingId)
      .eq('title', 'Payment Reminder')
      .order('created_at', { ascending: false })
      .limit(1);

    if (error) throw error;

    return res.status(200).json({
      success: true,
      lastReminderAt: data && data.length > 0 ? data[0].created_at : null,
    });
  } catch (error) {
    console.error('Last reminder error:', error);
    return res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

const EXPIRABLE_STATUS = 'approved_awaiting_payment';
const scheduledTimers = new Map();   

async function expireBookingIfDue(bookingId) {
  try {
    const { data: b, error } = await supabase
      .from('bookings')
      .select('booking_id, booking_ref, profile_id, status, payment_deadline')
      .eq('booking_id', bookingId)
      .maybeSingle();
    if (error) throw error;
    if (!b) return;

    if (b.status !== EXPIRABLE_STATUS) return;                        // already paid/expired
    if (!b.payment_deadline) return;
    if (new Date(b.payment_deadline).getTime() > Date.now()) return;  // not due yet

    const nowIso = new Date().toISOString();

    const { error: updErr } = await supabase
      .from('bookings')
      .update({ status: 'expired', updated_at: nowIso })
      .eq('booking_id', bookingId)
      .eq('status', EXPIRABLE_STATUS);  
    if (updErr) throw updErr;

    await supabase.from('notifications').insert({
      profile_id: b.profile_id,
      booking_id: b.booking_id,
      title: 'Booking Expired',
      message: `Your booking ${b.booking_ref || ''} has expired because payment was not completed before the deadline.`,
    });

    await supabase.from('audit_logs').insert({
      user_id: null,
      action: 'AUTO_EXPIRE_BOOKING',
      details: {
        bookingId: b.booking_id,
        payment_deadline: b.payment_deadline,
        expired_at: nowIso,
      },
    });

    console.log(`[auto-expire] booking ${b.booking_ref || b.booking_id} expired`);
  } catch (e) {
    console.error(`[auto-expire] failed for ${bookingId}:`, e);
  } finally {
    scheduledTimers.delete(bookingId);
  }
}

export function scheduleExpiryForBooking(booking) {
  if (!booking?.booking_id || !booking?.payment_deadline) return;
  if (booking.status !== EXPIRABLE_STATUS) return;
  if (scheduledTimers.has(booking.booking_id)) return;

  const delay = new Date(booking.payment_deadline).getTime() - Date.now();
  if (delay <= 0) {
    expireBookingIfDue(booking.booking_id);   // already due — expire now
    return;
  }

  const timer = setTimeout(() => expireBookingIfDue(booking.booking_id), delay);
  timer.unref?.();
  scheduledTimers.set(booking.booking_id, timer);
}

export async function resumeExpirySchedules() {
  try {
    const { data, error } = await supabase
      .from('bookings')
      .select('booking_id, status, payment_deadline')
      .eq('status', EXPIRABLE_STATUS)
      .not('payment_deadline', 'is', null);
    if (error) throw error;

    (data || []).forEach(scheduleExpiryForBooking);
    console.log(`[auto-expire] scheduled ${data?.length || 0} timer(s) on boot`);
  } catch (e) {
    console.error('[auto-expire] resume failed:', e);
  }
}

export default router;