import express from 'express';
import { createClient } from '@supabase/supabase-js';
import ws from 'ws';
import dotenv from 'dotenv';
import { requireMPPAdmin } from '../middleware/auth.js';

dotenv.config();

const router = express.Router();

const supabase = createClient(
  process.env.SUPABASE_URL?.replace(/\/rest\/v1\/?$/, ''),
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  {
    auth: { persistSession: false, autoRefreshToken: false },
    realtime: { transport: ws },
  },
);

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const OPENING_HOUR = 8;
const CLOSING_HOUR = 24;
const MAX_REASON_LENGTH = 500;
const HOUR_MS = 3600000;

// Same statuses that hold a slot in bookings.js.
const ACTIVE_BOOKING_STATUSES = [
  'pending',
  'pending_approval',
  'confirmed',
  'approved_awaiting_payment',
  'refunded',
];

// Requests an MPP admin has not decided on yet.
const PENDING_STATUSES = ['pending', 'pending_approval'];

const BLOCK_FIELDS = 'block_id, venue_id, start_time, end_time, reason, created_at, venues (venue_name), profiles!venue_blocks_blocked_by_fkey (full_name)';

const ALREADY_BLOCKED = 'This time is already blocked for this venue.';

const fail = (res, status, error, extra = {}) =>
  res.status(status).json({ success: false, error, ...extra });

// Midnight in Malaysia (UTC+8) for a YYYY-MM-DD date, or null if there is no such date.
function malaysiaMidnight(date) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const utc = new Date(`${date}T00:00:00Z`);
  if (!Number.isFinite(utc.getTime()) || utc.toISOString().slice(0, 10) !== date) return null;
  return utc.getTime() - 8 * HOUR_MS;
}

// Whole-hour slots within opening hours, sorted, with slots that touch joined into one.
// Null when any of them is invalid or two of them overlap.
function mergeSlots(slots) {
  if (!Array.isArray(slots) || slots.length === 0 || slots.length > CLOSING_HOUR - OPENING_HOUR) return null;
  const valid = slots.every((slot) =>
    Number.isInteger(slot?.startHour) &&
    Number.isInteger(slot?.endHour) &&
    slot.startHour >= OPENING_HOUR &&
    slot.endHour <= CLOSING_HOUR &&
    slot.startHour < slot.endHour);
  if (!valid) return null;

  const merged = [];
  for (const { startHour, endHour } of [...slots].sort((a, b) => a.startHour - b.startHour)) {
    const last = merged[merged.length - 1];
    if (last && startHour < last.endHour) return null;
    if (last && startHour === last.endHour) last.endHour = endHour;
    else merged.push({ startHour, endHour });
  }
  return merged;
}

// GET /api/venue-blocks
// Blocks that have not been reopened, soonest first.
// With ?start and ?end: those inside that range (for the calendar), optionally for one venue_id.
// Without them: those that have not ended yet.
router.get('/', requireMPPAdmin, async (req, res) => {
  const { start, end, venue_id: venueId } = req.query;
  const hasRange = start !== undefined || end !== undefined;
  const rangeStart = new Date(start);
  const rangeEnd = new Date(end);
  // Also false when either date is invalid.
  if (hasRange && !(rangeStart < rangeEnd)) {
    return fail(res, 400, 'Valid start and end dates are required.');
  }
  if (venueId !== undefined && !UUID_PATTERN.test(venueId)) {
    return fail(res, 400, 'Valid venue ID is required.');
  }

  try {
    let query = supabase
      .from('venue_blocks')
      .select(BLOCK_FIELDS)
      .is('reopened_at', null)
      .gt('end_time', (hasRange ? rangeStart : new Date()).toISOString());
    if (hasRange) query = query.lt('start_time', rangeEnd.toISOString());
    if (venueId) query = query.eq('venue_id', venueId);

    const { data: blocks, error } = await query.order('start_time', { ascending: true });
    if (error) throw error;

    return res.status(200).json({ success: true, blocks: blocks || [] });
  } catch (error) {
    console.error('Blocked slots error:', error?.message || error);
    return fail(res, 500, 'Unable to load blocked slots.');
  }
});

// GET /api/venue-blocks/schedule?venue_id&start&end
// Everything that holds a slot at one venue: active bookings (pending ones too) and blocks.
router.get('/schedule', requireMPPAdmin, async (req, res) => {
  const { start, end, venue_id: venueId } = req.query;
  const rangeStart = new Date(start);
  const rangeEnd = new Date(end);
  if (typeof venueId !== 'string' || !UUID_PATTERN.test(venueId)) {
    return fail(res, 400, 'Valid venue ID is required.');
  }
  if (!(rangeStart < rangeEnd)) {
    return fail(res, 400, 'Valid start and end dates are required.');
  }

  try {
    const [bookings, blocks] = await Promise.all([
      supabase
        .from('bookings')
        .select('booking_id, booking_ref, event_name, purpose, status, start_time, end_time, profiles!bookings_profile_id_fkey (full_name, matric_no)')
        .eq('venue_id', venueId)
        .in('status', ACTIVE_BOOKING_STATUSES)
        .lt('start_time', rangeEnd.toISOString())
        .gt('end_time', rangeStart.toISOString())
        .order('start_time', { ascending: true }),
      supabase
        .from('venue_blocks')
        .select(BLOCK_FIELDS)
        .eq('venue_id', venueId)
        .is('reopened_at', null)
        .lt('start_time', rangeEnd.toISOString())
        .gt('end_time', rangeStart.toISOString())
        .order('start_time', { ascending: true }),
    ]);
    if (bookings.error) throw bookings.error;
    if (blocks.error) throw blocks.error;

    return res.status(200).json({ success: true, bookings: bookings.data || [], blocks: blocks.data || [] });
  } catch (error) {
    console.error('Venue schedule error:', error?.message || error);
    return fail(res, 500, 'Unable to load this venue\'s schedule.');
  }
});

// POST /api/venue-blocks
// MPP admin blocks a venue for whole hours within one day (8 AM to midnight, Malaysia time).
// Send slots: [{ startHour, endHour }, ...] for several with one reason (all are saved, or none),
// or just startHour and endHour for one.
// allowPending: the admin has seen the warning, so undecided requests don't stop the block.
// Those requests stay pending; they can't be approved while the slot is blocked.
router.post('/', requireMPPAdmin, async (req, res) => {
  const { venueId, date, slots, startHour, endHour, reason, allowPending } = req.body || {};

  if (typeof venueId !== 'string' || !UUID_PATTERN.test(venueId)) {
    return fail(res, 400, 'Choose a venue.');
  }

  const midnight = malaysiaMidnight(date);
  if (midnight === null) return fail(res, 400, 'Choose a valid date.');

  const merged = mergeSlots(slots === undefined ? [{ startHour, endHour }] : slots);
  if (!merged) {
    return fail(res, 400, 'Choose whole hours between 8 AM and midnight.');
  }

  const trimmedReason = typeof reason === 'string' ? reason.trim() : '';
  if (!trimmedReason) return fail(res, 400, 'Enter a reason.');
  if (trimmedReason.length > MAX_REASON_LENGTH) {
    return fail(res, 400, `Keep the reason under ${MAX_REASON_LENGTH} characters.`);
  }

  const times = merged.map((slot) => ({
    start: new Date(midnight + slot.startHour * HOUR_MS),
    end: new Date(midnight + slot.endHour * HOUR_MS),
  }));
  const { start } = times[0];
  const { end } = times[times.length - 1];
  // The queries below cover start to end; only what touches a chosen slot counts.
  const touchesSlot = (row) =>
    times.some((slot) => new Date(row.start_time) < slot.end && new Date(row.end_time) > slot.start);
  if (start.getTime() <= Date.now()) {
    return fail(res, 400, 'Choose a time that has not started yet.');
  }

  try {
    const { data: venue, error: venueError } = await supabase
      .from('venues')
      .select('venue_id')
      .eq('venue_id', venueId)
      .maybeSingle();
    if (venueError) throw venueError;
    if (!venue) return fail(res, 404, 'Venue not found.');

    // Never block over an approved or paid booking.
    const conflictStatuses = allowPending === true
      ? ACTIVE_BOOKING_STATUSES.filter((status) => !PENDING_STATUSES.includes(status))
      : ACTIVE_BOOKING_STATUSES;
    const { data: bookings, error: bookingError } = await supabase
      .from('bookings')
      .select('booking_id, booking_ref, event_name, status, start_time, end_time')
      .eq('venue_id', venueId)
      .lt('start_time', end.toISOString())
      .gt('end_time', start.toISOString())
      .in('status', conflictStatuses)
      .order('start_time', { ascending: true });
    if (bookingError) throw bookingError;
    const conflicts = (bookings || []).filter(touchesSlot);
    if (conflicts.length) {
      return fail(res, 409, 'This time has an active booking, so it was not blocked.', { conflicts });
    }

    const { data: existing, error: blockError } = await supabase
      .from('venue_blocks')
      .select('block_id, start_time, end_time')
      .eq('venue_id', venueId)
      .is('reopened_at', null)
      .lt('start_time', end.toISOString())
      .gt('end_time', start.toISOString());
    if (blockError) throw blockError;
    if ((existing || []).some(touchesSlot)) return fail(res, 409, ALREADY_BLOCKED);

    // One insert, so either every slot is saved or none is.
    const { data: blocks, error: insertError } = await supabase
      .from('venue_blocks')
      .insert(times.map((slot) => ({
        venue_id: venueId,
        start_time: slot.start.toISOString(),
        end_time: slot.end.toISOString(),
        reason: trimmedReason,
        blocked_by: req.user.id,
      })))
      .select('block_id, venue_id, start_time, end_time, reason, created_at');

    // 23P01: another admin blocked an overlapping time a moment earlier.
    if (insertError?.code === '23P01') return fail(res, 409, ALREADY_BLOCKED);
    if (insertError) throw insertError;

    return res.status(201).json({ success: true, blocks });
  } catch (error) {
    console.error('Block slot error:', error?.message || error);
    return fail(res, 500, 'Unable to block this slot. Please try again.');
  }
});

// POST /api/venue-blocks/:blockId/reopen
// MPP admin reopens a blocked slot. The row is kept as history, marked with who and when.
router.post('/:blockId/reopen', requireMPPAdmin, async (req, res) => {
  const { blockId } = req.params;
  if (!UUID_PATTERN.test(blockId)) return fail(res, 400, 'Valid block ID is required.');

  try {
    const now = new Date().toISOString();
    const { data: block, error } = await supabase
      .from('venue_blocks')
      .update({ reopened_at: now, reopened_by: req.user.id })
      .eq('block_id', blockId)
      .is('reopened_at', null)
      .gt('end_time', now)
      .select('block_id')
      .maybeSingle();
    if (error) throw error;
    if (!block) return fail(res, 404, 'This slot is already open, or the block has ended.');

    return res.status(200).json({ success: true });
  } catch (error) {
    console.error('Reopen slot error:', error?.message || error);
    return fail(res, 500, 'Unable to reopen this slot. Please try again.');
  }
});

export default router;
