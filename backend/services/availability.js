// The one place that decides whether a venue is free.
// The availability calendar, booking submission, approval and slot blocking all use it.

const HOUR_MS = 3600000;
const MALAYSIA_OFFSET_MS = 8 * HOUR_MS;
const OPENING_HOUR = 8; // Open until midnight.

// Bookings with these statuses hold their slot.
export const ACTIVE_BOOKING_STATUSES = [
  'pending',
  'pending_approval',
  'confirmed',
  'approved_awaiting_payment',
  'refunded',
];

const overlaps = (row, start, end) =>
  new Date(row.start_time).getTime() < end && new Date(row.end_time).getTime() > start;

// Blocks at a venue between two times that MPP has not reopened.
export async function getActiveBlocks(supabase, venueId, start, end) {
  const { data, error } = await supabase
    .from('venue_blocks')
    .select('start_time, end_time')
    .eq('venue_id', venueId)
    .is('reopened_at', null)
    .lt('start_time', new Date(end).toISOString())
    .gt('end_time', new Date(start).toISOString());
  if (error) throw error;
  return data || [];
}

// Everything that holds time at a venue between two times.
export async function getOccupancy(supabase, venueId, start, end) {
  const [bookings, blocks] = await Promise.all([
    supabase
      .from('bookings')
      .select('start_time, end_time, status, expected_attendees')
      .eq('venue_id', venueId)
      .lt('start_time', new Date(end).toISOString())
      .gt('end_time', new Date(start).toISOString())
      .in('status', ACTIVE_BOOKING_STATUSES),
    getActiveBlocks(supabase, venueId, start, end),
  ]);
  if (bookings.error) throw bookings.error;
  return { bookings: bookings.data || [], blocks };
}

// Availability of each one-hour slot within opening hours between two times.
export function getHourlySlots(venue, { bookings, blocks }, startValue, endValue) {
  const isShared = venue.is_shared === true;
  const capacity = Math.max(1, Number(venue.capacity) || 1);
  const slots = [];

  for (let start = new Date(startValue).getTime(); start < new Date(endValue).getTime(); start += HOUR_MS) {
    if (new Date(start + MALAYSIA_OFFSET_MS).getUTCHours() < OPENING_HOUR) continue;
    const end = start + HOUR_MS;
    const held = bookings.filter((booking) => overlaps(booking, start, end));
    const isBlocked = blocks.some((block) => overlaps(block, start, end));

    let status = 'available';
    let remaining = 1;
    if (isShared) {
      const occupied = held.reduce((sum, booking) => sum + (Number(booking.expected_attendees) || 1), 0);
      remaining = Math.max(0, capacity - occupied);
      if (remaining === 0) status = 'fully booked';
      else if (occupied > 0) status = 'partially booked';
    } else if (held.length > 0) {
      status = 'fully booked';
      remaining = 0;
    }
    // A blocked slot can't be booked, whatever its bookings are.
    if (isBlocked) {
      status = 'unavailable';
      remaining = 0;
    }

    slots.push({
      start: new Date(start).toISOString(),
      end: new Date(end).toISOString(),
      bookingsCount: held.length,
      status,
      isShared,
      capacity,
      remaining,
    });
  }
  return slots;
}
