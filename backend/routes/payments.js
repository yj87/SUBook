import crypto from 'node:crypto';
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

// HitPay signs the exact bytes it sends (HMAC-SHA256, hex, key = the account salt).
function signatureMatches(rawBody, header, salt) {
  if (!Buffer.isBuffer(rawBody) || typeof header !== 'string' || !/^[0-9a-f]{64}$/i.test(header)) {
    return false;
  }
  const expected = crypto.createHmac('sha256', salt).update(rawBody).digest();
  return crypto.timingSafeEqual(expected, Buffer.from(header, 'hex'));
}

// POST /api/payments/webhook
// Called by HitPay (not by the browser). A correctly signed, successful payment that matches the
// booking is recorded as verified and confirms the booking, with no staff step.
// Anything odd (wrong amount, cancelled booking, second payment) is recorded as 'submitted' for a human to review.
router.post('/webhook', async (req, res) => {
  const salt = process.env.HITPAY_SALT;
  if (!salt) {
    return fail(res, 503, 'Webhook is not configured');
  }

  if (!signatureMatches(req.rawBody, req.get('Hitpay-Signature'), salt)) {
    // Never log the salt or the signature itself.
    console.warn('HitPay webhook rejected: invalid signature', {
      hasRawBody: Buffer.isBuffer(req.rawBody),
      hasSignatureHeader: Boolean(req.get('Hitpay-Signature')),
      eventType: req.get('Hitpay-Event-Type'),
    });
    return fail(res, 401, 'Invalid signature');
  }

  const event = req.body || {};
  const succeeded = Array.isArray(event.payments)
    ? event.payments.find((p) => p && p.status === 'succeeded')
    : undefined;
  const bookingId = event.reference_number;
  const transactionReference = succeeded && typeof succeeded.id === 'string' ? succeeded.id : null;

  // Anything that is not a finished, successful payment for one of our bookings is acknowledged and ignored.
  if (
    req.get('Hitpay-Event-Type') !== 'completed' ||
    event.status !== 'completed' ||
    !transactionReference ||
    typeof bookingId !== 'string' ||
    !UUID_PATTERN.test(bookingId)
  ) {
    console.warn('HitPay webhook ignored', {
      eventType: req.get('Hitpay-Event-Type'),
      status: event.status,
      hasSucceededPayment: Boolean(transactionReference),
      referenceIsBookingId: typeof bookingId === 'string' && UUID_PATTERN.test(bookingId),
    });
    return res.status(200).json({ success: true, ignored: true });
  }

  try {
    // HitPay may send the same event more than once.
    const { data: seen, error: seenError } = await supabase
      .from('payments')
      .select('payment_id')
      .eq('transaction_reference', transactionReference)
      .maybeSingle();
    if (seenError) throw seenError;
    if (seen) return res.status(200).json({ success: true, duplicate: true });

    const { data: booking, error: bookingError } = await supabase
      .from('bookings')
      .select('booking_id, status, quoted_rate, quoted_deposit')
      .eq('booking_id', bookingId)
      .maybeSingle();
    if (bookingError) throw bookingError;

    if (!booking) {
      console.warn('HitPay webhook for unknown booking', bookingId, transactionReference);
      return res.status(200).json({ success: true, ignored: true });
    }

    const paidCents = toCents(succeeded.amount);
    const dueCents = toCents(booking.quoted_rate) + toCents(booking.quoted_deposit);
    const currency = String(succeeded.currency || event.currency || '').toUpperCase();
    const matches = paidCents === dueCents && currency === getHitPayConfig().currency;

    const { data: earlier, error: earlierError } = await supabase
      .from('payments')
      .select('payment_id')
      .eq('booking_id', bookingId);
    if (earlierError) throw earlierError;

    let moveBooking = false;
    if (matches && booking.status === 'approved_awaiting_payment') {
      // Only moves if nobody changed the booking in the meantime.
      const { data: moved, error: moveError } = await supabase
        .from('bookings')
        .update({ status: 'confirmed' })
        .eq('booking_id', bookingId)
        .eq('status', 'approved_awaiting_payment')
        .select('booking_id');
      if (moveError) throw moveError;
      moveBooking = Array.isArray(moved) && moved.length > 0;
    }

    // Booking already confirmed by an earlier delivery whose insert failed: this retry only needs the row.
    const isRetry = matches && booking.status === 'confirmed' && (earlier || []).length === 0;
    const accepted = moveBooking || isRetry;

    if (!accepted) {
      console.warn('HitPay payment needs a staff review', {
        bookingId,
        transactionReference,
        status: booking.status,
        paid: (paidCents / 100).toFixed(2),
        due: (dueCents / 100).toFixed(2),
        currency,
      });
    }

    const { error: insertError } = await supabase.from('payments').insert({
      booking_id: bookingId,
      amount: (paidCents / 100).toFixed(2),
      payment_method: succeeded.payment_type || null,
      payment_status: accepted ? 'verified' : 'submitted',
      transaction_reference: transactionReference,
      payment_date: new Date().toISOString(),
      ...(accepted ? { verified_at: new Date().toISOString() } : {}),
    });
    if (insertError) throw insertError;

    console.log('HitPay payment recorded', {
      bookingId,
      transactionReference,
      bookingConfirmed: moveBooking,
    });
    return res.status(200).json({ success: true });
  } catch (error) {
    console.error('HitPay webhook error:', error);
    // 500 makes HitPay deliver the event again, so a payment is never lost.
    return fail(res, 500, 'Unable to record payment');
  }
});

export default router;
