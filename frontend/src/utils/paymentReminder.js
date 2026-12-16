import { API_BASE_URL } from '../config/api';
import { supabase } from '../supabaseClient';

// MPP admin sends the applicant a payment reminder for a booking awaiting payment.
// Resolves when the reminder was sent; rejects with a message the admin can read.
export async function sendPaymentReminder(bookingId) {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.access_token) {
    throw new Error('Your admin session has expired. Please sign in again.');
  }

  const response = await fetch(`${API_BASE_URL}/api/bookings/remind-booking`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${session.access_token}`,
    },
    body: JSON.stringify({ bookingId }),
  });

  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(body.error || `Reminder failed (${response.status})`);
  }
}
