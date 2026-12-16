// Builds the grouped rows for the booking details popup (All Bookings page).
// Anything a booking does not have is left out, so the popup lists as much as exists and no empty rows.
import { dateKey, formatDate, formatTime } from './bookingCalendar';

const DATE_TIME = new Intl.DateTimeFormat('en-MY', {
  day: 'numeric', month: 'short', year: 'numeric',
  hour: 'numeric', minute: '2-digit', hour12: true,
  timeZone: 'Asia/Kuala_Lumpur',
});

const has = (v) => v !== null && v !== undefined && v !== '';
const toCents = (v) => Math.round(Number(v || 0) * 100);
const money = (cents) => `RM${(cents / 100).toFixed(2)}`;
const dateTime = (v) => DATE_TIME.format(new Date(v));
const capitalise = (t) => t.charAt(0).toUpperCase() + t.slice(1);

const METHOD_LABELS = { card: 'Card', fpx: 'FPX', touch_n_go: "Touch 'n Go", duitnow: 'DuitNow' };
const methodLabel = (m) => METHOD_LABELS[m] || capitalise(String(m).replace(/_/g, ' '));

const row = (label, value, extra = {}) => ({ label, value, ...extra });
const present = (rows) => rows.filter((r) => has(r.value));

export function buildBookingDetailSections(booking) {
  const sections = [];
  const add = (title, rows) => {
    const kept = present(rows);
    if (kept.length > 0) sections.push({ title, rows: kept });
  };

  // Booking
  const lastDay = new Date(booking.end.getTime() - 1);
  const isRange = booking.type === 'daily' && dateKey(booking.start) !== dateKey(lastDay);
  add('Booking', [
    row('Booking reference', booking.booking_ref, { mono: true }),
    row('Event', booking.event_name),
    row('Purpose', booking.purpose),
    row('Venue', booking.venueName),
    row('Venue capacity', has(booking.venues?.capacity) ? `${booking.venues.capacity} people` : null),
    row('Booking type', booking.type === 'daily' ? 'Daily' : 'Hourly'),
    row('Date', isRange ? `${formatDate(booking.start)} – ${formatDate(lastDay)}` : formatDate(booking.start)),
    row('Time', booking.type === 'daily' ? 'Full day' : `${formatTime(booking.start)} – ${formatTime(booking.end)}`),
    row('Expected attendees', has(booking.expected_attendees) ? String(booking.expected_attendees) : null),
  ]);

  // Requester
  const profile = booking.profiles;
  add('Requester', [
    row('Name', profile?.full_name),
    row('Role', profile ? (profile.role === 'club_representative' ? 'Club representative' : 'Student') : null),
    row('Matric no.', profile?.matric_no),
    row('Email', profile?.email),
    row('Phone', profile?.phone_no),
  ]);

  // Payment
  const hasRate = has(booking.quoted_rate);
  const hasDeposit = has(booking.quoted_deposit);
  const latest = Array.isArray(booking.payments) ? booking.payments[0] : null;
  add('Payment', [
    row('Rental', hasRate ? money(toCents(booking.quoted_rate)) : null),
    row('Refundable deposit', hasDeposit ? money(toCents(booking.quoted_deposit)) : null),
    row('Total due', hasRate || hasDeposit ? money(toCents(booking.quoted_rate) + toCents(booking.quoted_deposit)) : null),
    row('Payment deadline', has(booking.payment_deadline) ? dateTime(booking.payment_deadline) : null),
    row('Payment status', latest?.payment_status ? capitalise(latest.payment_status) : null),
    row('Payment method', latest?.payment_method ? methodLabel(latest.payment_method) : null),
    row('Amount paid', has(latest?.amount) ? money(toCents(latest.amount)) : null),
    row('Transaction reference', latest?.transaction_reference, { mono: true }),
    row('Paid on', has(booking.paid_at) ? dateTime(booking.paid_at) : has(latest?.payment_date) ? dateTime(latest.payment_date) : null),
  ]);

  // Rejection
  add('Rejection', [row('Reason', booking.rejection_reason)]);

  // Timeline
  add('Timeline', [
    row('Submitted', has(booking.submitted_at) ? dateTime(booking.submitted_at) : null),
    row('Last updated', has(booking.updated_at) ? dateTime(booking.updated_at) : null),
  ]);

  // Documents
  add('Documents', [
    row('Approval letter', booking.approval_letter_url ? 'View document' : null, {
      href: booking.approval_letter_url,
    }),
  ]);

  return sections;
}
