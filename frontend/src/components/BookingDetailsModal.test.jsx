import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor, act } from '@testing-library/react';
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

describe('Send Reminder countdown', () => {
  const NOW = Date.parse('2026-12-16T10:00:00Z');
  const awaiting = () => booking({ status: 'approved_awaiting_payment' });
  const sendButton = () => screen.getByRole('button', { name: /send reminder|next reminder/i });
  const tick = (ms) => act(async () => { vi.advanceTimersByTime(ms); });
  const flush = () => act(async () => {});

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(NOW);
  });
  afterEach(() => vi.useRealTimers());

  it('turns into a countdown to the next reminder once one is sent', async () => {
    open(awaiting(), { onSendReminder: vi.fn().mockResolvedValue(undefined) });
    fireEvent.click(sendButton());
    await flush();

    expect(sendButton().textContent).toBe('Next reminder in 6:00:00');
    expect(sendButton().disabled).toBe(true);
    expect(screen.getByText('Reminder sent to applicant.')).toBeTruthy();
  });

  it('keeps counting down every second', async () => {
    open(awaiting(), { onSendReminder: vi.fn().mockResolvedValue(undefined) });
    fireEvent.click(sendButton());
    await flush();

    await tick(1000);
    expect(sendButton().textContent).toBe('Next reminder in 5:59:59');
    await tick(59 * 1000);
    expect(sendButton().textContent).toBe('Next reminder in 5:59:00');
  });

  it('becomes Send Reminder again when the 6 hours are up', async () => {
    open(awaiting(), { onSendReminder: vi.fn().mockResolvedValue(undefined) });
    fireEvent.click(sendButton());
    await flush();

    await tick(6 * 60 * 60 * 1000);

    expect(sendButton().textContent).toBe('Send Reminder');
    expect(sendButton().disabled).toBe(false);
  });

  it('already counts down when a reminder was sent earlier, even after the popup was closed', async () => {
    const loadLastReminderAt = vi.fn().mockResolvedValue('2026-12-16T07:30:00Z');
    open(awaiting(), { onSendReminder: vi.fn(), loadLastReminderAt });
    await flush();

    expect(loadLastReminderAt).toHaveBeenCalledWith(expect.objectContaining({ booking_id: 'b1' }));
    expect(sendButton().textContent).toBe('Next reminder in 3:30:00');
    expect(sendButton().disabled).toBe(true);
  });

  it('is ready to send when the last reminder is older than 6 hours or there is none', async () => {
    open(awaiting(), { onSendReminder: vi.fn(), loadLastReminderAt: vi.fn().mockResolvedValue('2026-12-16T03:00:00Z') });
    await flush();
    expect(sendButton().textContent).toBe('Send Reminder');
    expect(sendButton().disabled).toBe(false);

    cleanup();
    open(awaiting(), { onSendReminder: vi.fn(), loadLastReminderAt: vi.fn().mockResolvedValue(null) });
    await flush();
    expect(sendButton().textContent).toBe('Send Reminder');
  });

  it('still lets the admin try when the last reminder cannot be looked up', async () => {
    open(awaiting(), { onSendReminder: vi.fn(), loadLastReminderAt: vi.fn().mockRejectedValue(new Error('offline')) });
    await flush();

    expect(sendButton().textContent).toBe('Send Reminder');
    expect(sendButton().disabled).toBe(false);
  });

  it('does not carry one booking\'s countdown over to another booking', async () => {
    const loadLastReminderAt = vi.fn(async (b) => (b.booking_id === 'b1' ? '2026-12-16T09:00:00Z' : null));
    const props = { onSendReminder: vi.fn(), loadLastReminderAt, onClose: () => {}, onGoToApproval: () => {} };
    const { rerender } = render(<BookingDetailsModal booking={awaiting()} {...props} />);
    await flush();
    expect(sendButton().textContent).toBe('Next reminder in 5:00:00');

    rerender(<BookingDetailsModal booking={booking({ booking_id: 'b2', status: 'approved_awaiting_payment' })} {...props} />);
    expect(sendButton().textContent).toBe('Send Reminder');
    await flush();
    expect(sendButton().textContent).toBe('Send Reminder');
  });

  it('starts the countdown when the backend refuses because a reminder just went out', async () => {
    const onSendReminder = vi.fn().mockRejectedValue(Object.assign(new Error('A reminder was already sent to this applicant in the last 6 hours'), { status: 429 }));
    const loadLastReminderAt = vi.fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce('2026-12-16T09:00:00Z');
    open(awaiting(), { onSendReminder, loadLastReminderAt });
    await flush();
    fireEvent.click(sendButton());
    await flush();

    expect(screen.getByRole('alert').textContent).toContain('already sent');
    expect(sendButton().textContent).toBe('Next reminder in 5:00:00');
  });
});
