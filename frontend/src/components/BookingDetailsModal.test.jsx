import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import BookingDetailsModal from './BookingDetailsModal';
import { normalizeBooking } from '../utils/bookingCalendar';

afterEach(cleanup);

const booking = (overrides = {}) =>
  normalizeBooking({
    booking_id: 'b1',
    booking_ref: 'SUB-1',
    event_name: 'Club meeting',
    purpose: 'Weekly discussion',
    booking_type: 'hourly',
    start_time: '2026-12-24T10:00:00+08:00',
    end_time: '2026-12-24T12:00:00+08:00',
    status: 'approved_awaiting_payment',
    venues: { venue_name: 'Common Meeting Room', capacity: 30 },
    profiles: { full_name: 'Jean Wong', matric_no: 'A24CS0211', role: 'student' },
    quoted_rate: '8.00',
    quoted_deposit: '5.00',
    approval_letter_url: 'https://files.test/letter.pdf',
    ...overrides,
  });

const open = (b, props = {}) =>
  render(<BookingDetailsModal booking={b} onClose={() => {}} onGoToApproval={() => {}} {...props} />);

describe('BookingDetailsModal', () => {
  it('shows nothing without a booking', () => {
    const { container } = open(null);
    expect(container.innerHTML).toBe('');
  });

  it('shows the title, status and every group of details', () => {
    open(booking());

    expect(screen.getByText('Club meeting', { selector: 'h2' })).toBeTruthy();
    expect(screen.getByText('Awaiting payment')).toBeTruthy();
    ['Booking', 'Requester', 'Payment'].forEach((t) => expect(screen.getByRole('heading', { name: t })).toBeTruthy());
    expect(screen.getByText('Jean Wong')).toBeTruthy();
    expect(screen.getByText('RM13.00')).toBeTruthy();
    expect(screen.getByText('Common Meeting Room')).toBeTruthy();
  });

  it('opens the approval letter in a new tab without leaking the page', () => {
    open(booking());
    const link = screen.getByRole('link', { name: /view document/i });

    expect(link.getAttribute('href')).toBe('https://files.test/letter.pdf');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toContain('noopener');
  });

  it('does not link to anything other than http(s)', () => {
    open(booking({ approval_letter_url: 'javascript:alert(1)' }));

    expect(screen.queryByRole('link', { name: /view document/i })).toBeNull();
  });

  it('names the dialog after the booking, for screen readers', () => {
    open(booking());

    expect(screen.getByRole('dialog', { name: 'Club meeting' })).toBeTruthy();
  });

  it('can scroll when there are many details', () => {
    open(booking());

    expect(screen.getByRole('dialog').className).toContain('overflow-y-auto');
  });

  it('closes from the close button', () => {
    const onClose = vi.fn();
    open(booking(), { onClose });
    fireEvent.click(screen.getByRole('button', { name: /close booking details/i }));

    expect(onClose).toHaveBeenCalled();
  });

  it('offers the approval page only for bookings pending approval', () => {
    const onGoToApproval = vi.fn();
    const pending = booking({ status: 'pending_approval' });
    open(pending, { onGoToApproval });
    fireEvent.click(screen.getByRole('button', { name: /go to approval page/i }));
    expect(onGoToApproval).toHaveBeenCalledWith(pending);

    cleanup();
    open(booking({ status: 'confirmed' }));
    expect(screen.queryByRole('button', { name: /go to approval page/i })).toBeNull();
  });
});

describe('Send Reminder', () => {
  const awaiting = () => booking({ status: 'approved_awaiting_payment' });
  const button = () => screen.queryByRole('button', { name: /send reminder|sending/i });

  it('shows for a booking awaiting payment when the page can send reminders', () => {
    open(awaiting(), { onSendReminder: vi.fn() });

    expect(button()).toBeTruthy();
  });

  it('does not show for other statuses', () => {
    ['confirmed', 'pending_approval', 'expired', 'rejected'].forEach((status) => {
      cleanup();
      open(booking({ status }), { onSendReminder: vi.fn() });
      expect(button()).toBeNull();
    });
  });

  it('does not show on a page that cannot send reminders', () => {
    open(awaiting());

    expect(button()).toBeNull();
  });

  it('sends the reminder for that booking and says so', async () => {
    const b = awaiting();
    const onSendReminder = vi.fn().mockResolvedValue(undefined);
    open(b, { onSendReminder });
    fireEvent.click(button());

    await waitFor(() => expect(screen.getByText('Reminder sent to applicant.')).toBeTruthy());
    expect(onSendReminder).toHaveBeenCalledTimes(1);
    expect(onSendReminder).toHaveBeenCalledWith(b);
  });

  it('cannot be clicked again while sending', async () => {
    let finish;
    const onSendReminder = vi.fn(() => new Promise((resolve) => { finish = resolve; }));
    open(awaiting(), { onSendReminder });
    fireEvent.click(button());

    expect(screen.getByRole('button', { name: /sending/i }).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: /sending/i }));
    expect(onSendReminder).toHaveBeenCalledTimes(1);

    finish();
    await waitFor(() => expect(screen.getByText('Reminder sent to applicant.')).toBeTruthy());
  });

  it('shows the reason when sending fails, and lets the admin try again', async () => {
    const onSendReminder = vi.fn().mockRejectedValue(new Error('A reminder was already sent to this applicant in the last 6 hours'));
    open(awaiting(), { onSendReminder });
    fireEvent.click(button());

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('already sent');
    expect(screen.queryByText('Reminder sent to applicant.')).toBeNull();
    expect(button().disabled).toBe(false);
  });

  it('forgets the last result when another booking is opened', async () => {
    const onSendReminder = vi.fn().mockResolvedValue(undefined);
    const { rerender } = open(awaiting(), { onSendReminder });
    fireEvent.click(button());
    await waitFor(() => expect(screen.getByText('Reminder sent to applicant.')).toBeTruthy());

    rerender(
      <BookingDetailsModal
        booking={booking({ booking_id: 'b2', status: 'approved_awaiting_payment' })}
        onClose={() => {}}
        onGoToApproval={() => {}}
        onSendReminder={onSendReminder}
      />,
    );

    expect(screen.queryByText('Reminder sent to applicant.')).toBeNull();
  });
});
