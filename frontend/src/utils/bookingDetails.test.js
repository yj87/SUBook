import { describe, it, expect } from 'vitest';
import { buildBookingDetailSections } from './bookingDetails';
import { normalizeBooking } from './bookingCalendar';

const base = (overrides = {}) =>
  normalizeBooking({
    booking_id: 'b1',
    booking_ref: 'SUB-20261216-143313',
    event_name: 'Club meeting',
    purpose: 'Weekly discussion',
    booking_type: 'hourly',
    start_time: '2026-12-24T10:00:00+08:00',
    end_time: '2026-12-24T12:00:00+08:00',
    status: 'approved_awaiting_payment',
    venues: { venue_name: 'Common Meeting Room', capacity: 30 },
    profiles: { full_name: 'Jean Wong', matric_no: 'A24CS0211', role: 'student', email: 'jean@graduate.utm.my', phone_no: '012-3456789' },
    expected_attendees: 12,
    quoted_rate: '8.00',
    quoted_deposit: '5.00',
    payment_deadline: '2026-12-17T14:00:00+08:00',
    submitted_at: '2026-12-16T14:33:13+08:00',
    updated_at: '2026-12-16T15:00:00+08:00',
    approval_letter_url: 'https://files.test/letter.pdf',
    ...overrides,
  });

const section = (sections, title) => sections.find((s) => s.title === title);
const value = (sections, title, label) =>
  section(sections, title)?.rows.find((r) => r.label === label)?.value;

describe('buildBookingDetailSections', () => {
  it('lists the booking itself', () => {
    const s = buildBookingDetailSections(base());

    expect(value(s, 'Booking', 'Booking reference')).toBe('SUB-20261216-143313');
    expect(value(s, 'Booking', 'Event')).toBe('Club meeting');
    expect(value(s, 'Booking', 'Purpose')).toBe('Weekly discussion');
    expect(value(s, 'Booking', 'Venue')).toBe('Common Meeting Room');
    expect(value(s, 'Booking', 'Venue capacity')).toBe('30 people');
    expect(value(s, 'Booking', 'Booking type')).toBe('Hourly');
    expect(value(s, 'Booking', 'Date')).toBe('Thu, Dec 24');
    expect(value(s, 'Booking', 'Time')).toMatch(/10:00\s?AM\s–\s12:00\s?PM/);
    expect(value(s, 'Booking', 'Expected attendees')).toBe('12');
  });

  it('shows a daily booking as full day and gives the date range', () => {
    const s = buildBookingDetailSections(
      base({ booking_type: 'daily', start_time: '2026-12-24T00:00:00+08:00', end_time: '2026-12-27T00:00:00+08:00' }),
    );

    expect(value(s, 'Booking', 'Booking type')).toBe('Daily');
    expect(value(s, 'Booking', 'Time')).toBe('Full day');
    expect(value(s, 'Booking', 'Date')).toBe('Thu, Dec 24 – Sat, Dec 26');
  });

  it('lists who made the booking', () => {
    const s = buildBookingDetailSections(base());

    expect(value(s, 'Requester', 'Name')).toBe('Jean Wong');
    expect(value(s, 'Requester', 'Role')).toBe('Student');
    expect(value(s, 'Requester', 'Matric no.')).toBe('A24CS0211');
    expect(value(s, 'Requester', 'Email')).toBe('jean@graduate.utm.my');
    expect(value(s, 'Requester', 'Phone')).toBe('012-3456789');
  });

  it('leaves out email and phone when the profile has none', () => {
    const s = buildBookingDetailSections(base({ profiles: { full_name: 'Sam', role: 'student', email: null, phone_no: '' } }));

    expect(value(s, 'Requester', 'Email')).toBeUndefined();
    expect(value(s, 'Requester', 'Phone')).toBeUndefined();
  });

  it('labels a club representative', () => {
    const s = buildBookingDetailSections(base({ profiles: { full_name: 'Sam', role: 'club_representative' } }));

    expect(value(s, 'Requester', 'Role')).toBe('Club representative');
  });

  it('adds rental and deposit exactly, without floating point drift', () => {
    const s = buildBookingDetailSections(base({ quoted_rate: '100.10', quoted_deposit: '50.20' }));

    expect(value(s, 'Payment', 'Rental')).toBe('RM100.10');
    expect(value(s, 'Payment', 'Refundable deposit')).toBe('RM50.20');
    expect(value(s, 'Payment', 'Total due')).toBe('RM150.30');
  });

  it('shows the payment deadline and the latest payment record', () => {
    const s = buildBookingDetailSections(
      base({
        status: 'confirmed',
        paid_at: '2026-12-16T21:04:41+08:00',
        payments: [
          {
            payment_status: 'verified',
            payment_method: 'touch_n_go',
            amount: '13.00',
            transaction_reference: 'a36edcde-dd32',
            payment_date: '2026-12-16T21:04:41+08:00',
          },
          { payment_status: 'submitted', payment_method: 'card', amount: '1.00', transaction_reference: 'older' },
        ],
      }),
    );

    expect(value(s, 'Payment', 'Payment deadline')).toMatch(/17 Dec 2026/);
    expect(value(s, 'Payment', 'Payment status')).toBe('Verified');
    expect(value(s, 'Payment', 'Payment method')).toBe("Touch 'n Go");
    expect(value(s, 'Payment', 'Amount paid')).toBe('RM13.00');
    expect(value(s, 'Payment', 'Transaction reference')).toBe('a36edcde-dd32');
    expect(value(s, 'Payment', 'Paid on')).toMatch(/16 Dec 2026/);
  });

  it('shows other payment methods in a readable form', () => {
    const method = (m) =>
      value(buildBookingDetailSections(base({ payments: [{ payment_status: 'verified', payment_method: m }] })), 'Payment', 'Payment method');

    expect(method('card')).toBe('Card');
    expect(method('fpx')).toBe('FPX');
    expect(method('some_new_method')).toBe('Some new method');
  });

  it('marks long identifiers so they can be shown in a monospaced font', () => {
    const s = buildBookingDetailSections(base({ payments: [{ payment_status: 'verified', transaction_reference: 'abc' }] }));

    expect(section(s, 'Booking').rows.find((r) => r.label === 'Booking reference').mono).toBe(true);
    expect(section(s, 'Payment').rows.find((r) => r.label === 'Transaction reference').mono).toBe(true);
  });

  it('shows the rejection reason when there is one', () => {
    const s = buildBookingDetailSections(base({ status: 'rejected', rejection_reason: 'Venue under maintenance' }));

    expect(value(s, 'Rejection', 'Reason')).toBe('Venue under maintenance');
  });

  it('shows when it was submitted and last updated', () => {
    const s = buildBookingDetailSections(base());

    expect(value(s, 'Timeline', 'Submitted')).toMatch(/16 Dec 2026/);
    expect(value(s, 'Timeline', 'Last updated')).toMatch(/16 Dec 2026/);
  });

  it('links the approval letter', () => {
    const s = buildBookingDetailSections(base());
    const row = section(s, 'Documents').rows[0];

    expect(row.label).toBe('Approval letter');
    expect(row.href).toBe('https://files.test/letter.pdf');
  });

  it('leaves out anything the booking does not have', () => {
    const s = buildBookingDetailSections(
      base({
        event_name: null,
        expected_attendees: null,
        approval_letter_url: null,
        quoted_rate: null,
        quoted_deposit: null,
        payment_deadline: null,
        submitted_at: null,
        updated_at: null,
        profiles: null,
        venues: { venue_name: 'Hall' },
      }),
    );

    expect(value(s, 'Booking', 'Expected attendees')).toBeUndefined();
    expect(value(s, 'Booking', 'Venue capacity')).toBeUndefined();
    expect(section(s, 'Payment')).toBeUndefined();
    expect(section(s, 'Requester')).toBeUndefined();
    expect(section(s, 'Timeline')).toBeUndefined();
    expect(section(s, 'Documents')).toBeUndefined();
    expect(section(s, 'Rejection')).toBeUndefined();
    s.forEach((sec) => expect(sec.rows.length).toBeGreaterThan(0));
  });
});
