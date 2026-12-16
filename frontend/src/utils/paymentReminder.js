import { API_BASE_URL } from '../config/api';
import { supabase } from '../supabaseClient';

async function authHeaders() {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.access_token) {
    throw new Error('Your admin session has expired. Please sign in again.');
  }
  return { Authorization: `Bearer ${session.access_token}` };
}

// MPP admin sends the applicant a payment reminder for a booking awaiting payment.
// Resolves when the reminder was sent; rejects with a message the admin can read.
export async function sendPaymentReminder(bookingId) {
  const auth = await authHeaders();

  const response = await fetch(`${API_BASE_URL}/api/bookings/remind-booking`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...auth },
    body: JSON.stringify({ bookingId }),
  });

  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw Object.assign(new Error(body.error || `Reminder failed (${response.status})`), { status: response.status });
  }
}

// When the latest reminder for a booking was sent: an ISO time, or null if none was.
export async function getLastReminderAt(bookingId) {
  const auth = await authHeaders();

  const response = await fetch(
    `${API_BASE_URL}/api/bookings/last-reminder?bookingId=${encodeURIComponent(bookingId)}`,
    { headers: auth },
  );

  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(body.error || `Could not check the last reminder (${response.status})`);
  }
  return body.lastReminderAt ?? null;
}
