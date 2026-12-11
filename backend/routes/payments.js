import express from 'express';
import { createClient } from '@supabase/supabase-js';
import ws from 'ws';
import dotenv from 'dotenv';
import { requireUser } from '../middleware/auth.js';
import { createPaymentRequest, getHitPayConfig } from '../services/hitpay.js';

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

const fail = (res, status, error) => res.status(status).json({ success: false, error });

// Add amounts in cents to avoid floating point errors.
const toCents = (value) => Math.round(Number(value || 0) * 100);

// The page HitPay sends the user back to after paying.
// Needs FRONTEND_URL (e.g. http://localhost:5173); returns undefined if it is missing or not http(s).
function buildReturnUrl(bookingId) {
  const base = process.env.FRONTEND_URL;
  if (!base) return undefined;

  try {
    const url = new URL(base);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return undefined;
    return `${url.origin}/booking/${bookingId}/payment`;
  } catch {
    return undefined;
  }
}

// POST /api/payments/create
// Returns a HitPay checkout link for the caller's own approved booking.
router.post('/create', requireUser, async (req, res) => {
  const { bookingId } = req.body || {};

  if (typeof bookingId !== 'string' || !UUID_PATTERN.test(bookingId)) {
    return fail(res, 400, 'Valid bookingId is required');
  }

  try {
    const { data: booking, error } = await supabase
      .from('bookings')
      .select('booking_id, booking_ref, profile_id, status, quoted_rate, quoted_deposit, payment_deadline')
      .eq('booking_id', bookingId)
      .maybeSingle();

    if (error) throw error;

    // Same answer for "missing" and "not yours", so booking ids are not revealed.
    if (!booking || booking.profile_id !== req.user.id) {
      return fail(res, 404, 'Booking not found');
    }

    if (booking.status !== 'approved_awaiting_payment') {
      return fail(res, 409, 'This booking is not awaiting payment');
    }

    if (booking.payment_deadline && new Date(booking.payment_deadline) <= new Date()) {
      return fail(res, 409, 'The payment deadline has passed');
    }

    // The amount always comes from the database, never from the browser.
    const cents = toCents(booking.quoted_rate) + toCents(booking.quoted_deposit);
    if (!(cents > 0)) {
      return fail(res, 409, 'This booking has nothing to pay');
    }

    if (!getHitPayConfig().apiKey) {
      return fail(res, 503, 'Payment service is not configured');
    }

    let payment;
    try {
      payment = await createPaymentRequest({
        amount: (cents / 100).toFixed(2),
        referenceNumber: booking.booking_id,
        purpose: `SUBook booking ${booking.booking_ref || booking.booking_id}`,
        redirectUrl: buildReturnUrl(booking.booking_id),
      });
    } catch (hitpayError) {
      console.error('HitPay error:', hitpayError.message);
      return fail(res, 502, 'Unable to start payment');
    }

    return res.status(201).json({
      success: true,
      paymentRequestId: payment.id,
      paymentUrl: payment.url,
      amount: payment.amount,
      currency: payment.currency,
    });
  } catch (error) {
    console.error('Create payment error:', error);
    return fail(res, 500, 'Unable to start payment');
  }
});

export default router;
