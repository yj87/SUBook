import { describe, it, expect, vi, beforeEach } from 'vitest';

const auth = vi.hoisted(() => ({ session: { access_token: 'tok' } }));
vi.mock('../supabaseClient', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: auth.session } }) } },
}));

import { sendPaymentReminder, getLastReminderAt } from './paymentReminder';

const reply = (status, body) => ({ ok: status < 300, status, json: async () => body });

beforeEach(() => {
  auth.session = { access_token: 'tok' };
});

describe('sendPaymentReminder', () => {
  it('asks the backend to remind the booking, signed in as the admin', async () => {
    const fetchMock = vi.fn(async () => reply(200, { success: true }));
    vi.stubGlobal('fetch', fetchMock);

    await sendPaymentReminder('booking-1');

    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/api\/bookings\/remind-booking$/);
    expect(options.method).toBe('POST');
    expect(options.headers.Authorization).toBe('Bearer tok');
    expect(JSON.parse(options.body)).toEqual({ bookingId: 'booking-1' });
  });

  it('passes on the backend reason when it refuses', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => reply(429, { error: 'A reminder was already sent' })));

    await expect(sendPaymentReminder('b')).rejects.toThrow('A reminder was already sent');
  });

  it('lets the caller tell a too-soon refusal apart from other failures', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => reply(429, { error: 'A reminder was already sent' })));

    await expect(sendPaymentReminder('b')).rejects.toMatchObject({ status: 429 });
  });

  it('gives a plain message when the reply has no reason', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 500, json: async () => { throw new Error('x'); } })));

    await expect(sendPaymentReminder('b')).rejects.toThrow('Reminder failed (500)');
  });

  it('asks the admin to sign in again when there is no session', async () => {
    auth.session = null;
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    await expect(sendPaymentReminder('b')).rejects.toThrow(/sign in/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('getLastReminderAt', () => {
  it('asks the backend when the booking was last reminded', async () => {
    const fetchMock = vi.fn(async () => reply(200, { success: true, lastReminderAt: '2026-12-16T05:00:00Z' }));
    vi.stubGlobal('fetch', fetchMock);

    const at = await getLastReminderAt('book 1');

    expect(at).toBe('2026-12-16T05:00:00Z');
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/api\/bookings\/last-reminder\?bookingId=book%201$/);
    expect(options.headers.Authorization).toBe('Bearer tok');
  });

  it('is null when no reminder was ever sent', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => reply(200, { success: true, lastReminderAt: null })));

    expect(await getLastReminderAt('b')).toBeNull();
  });

  it('throws when the lookup fails', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => reply(500, { error: 'Internal server error' })));

    await expect(getLastReminderAt('b')).rejects.toThrow('Internal server error');
  });

  it('does not call the backend without a session', async () => {
    auth.session = null;
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    await expect(getLastReminderAt('b')).rejects.toThrow(/sign in/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
