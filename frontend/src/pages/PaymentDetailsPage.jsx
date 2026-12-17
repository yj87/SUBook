import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import TopNavbar from '../components/TopNavbar';
import ProfileModal from '../components/ProfileModal';
import { supabase } from '../supabaseClient';
import API_BASE_URL from '../config/api';
import FloatingChatButton from '../components/FloatingChatButton';
import {
  calculateAmountDue,
  formatTimeRemaining,
  getPaymentState,
  getReturnNotice,
  getTimeRemaining,
  isHitPayCheckoutUrl,
} from '../utils/paymentDetails';

const DATE_FMT = new Intl.DateTimeFormat('en-MY', {
  day: 'numeric', month: 'short', year: 'numeric',
  timeZone: 'Asia/Kuala_Lumpur',
});
const TIME_FMT = new Intl.DateTimeFormat('en-MY', {
  hour: 'numeric', minute: '2-digit', hour12: true,
  timeZone: 'Asia/Kuala_Lumpur',
});

const money = (value) => `RM${Number(value || 0).toFixed(2)}`;

const BADGES = {
  payable: { label: 'Awaiting payment', bg: '#FEE2E2', text: '#991B1B' },
  deadline_passed: { label: 'Deadline passed', bg: '#E5E7EB', text: '#374151' },
  paid: { label: 'Payment received', bg: '#E6F4EA', text: '#17703A' },
  confirmed: { label: 'Booking confirmed', bg: '#E6F4EA', text: '#17703A' },
  not_approved: { label: 'Pending approval', bg: '#FFF3CD', text: '#8A6D00' },
  closed: { label: 'Not payable', bg: '#E5E7EB', text: '#374151' },
};

const MESSAGES = {
  deadline_passed:
    'The payment deadline for this booking has passed, so it can no longer be paid. Please submit a new booking request.',
  paid: 'Payment for this booking has already been received. There is nothing more to pay.',
  not_approved:
    'This booking has not been approved yet. You can pay once MPP approves it, and you will be notified.',
  closed: 'This booking can no longer be paid.',
};

// After coming back from HitPay the booking is confirmed by HitPay's webhook a moment later,
// so the page re-checks by itself for a short while.
const POLL_INTERVAL_MS = 3000;
const MAX_POLLS = 20;

function Row({ label, children }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <dt className="text-[#6B6468]">{label}</dt>
      <dd className="text-right font-semibold text-[#1F1A1C]">{children}</dd>
    </div>
  );
}

export default function PaymentDetailsPage() {
  const { bookingId } = useParams();
  const [searchParams] = useSearchParams();

  const [booking, setBooking] = useState(null);
  const [role, setRole] = useState('student');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) throw new Error('You must be signed in to view payment details.');

        const { data: profile } = await supabase
          .from('profiles')
          .select('role')
          .eq('profile_id', user.id)
          .maybeSingle();
        if (!cancelled && profile?.role) setRole(profile.role);

        // Only the booking's owner can open this page.
        const { data, error: queryError } = await supabase
          .from('bookings')
          .select(`
            booking_id, booking_ref, booking_type, purpose,
            start_time, end_time, status,
            quoted_rate, quoted_deposit, payment_deadline,
            venues ( venue_name )
          `)
          .eq('booking_id', bookingId)
          .eq('profile_id', user.id)
          .maybeSingle();

        if (queryError) throw queryError;
        if (!data) throw new Error('Booking not found.');
        if (!cancelled) setBooking(data);
      } catch (err) {
        if (!cancelled) setError(err.message || 'Unable to load payment details.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => { cancelled = true; };
  }, [bookingId, refreshKey]);

  const waitingForConfirmation =
    booking?.status === 'approved_awaiting_payment' && searchParams.get('status') === 'completed';
  useEffect(() => {
    if (!waitingForConfirmation) return undefined;
    let polls = 0;
    const timer = setInterval(() => {
      polls += 1;
      if (polls > MAX_POLLS) {
        clearInterval(timer);
        return;
      }
      setRefreshKey((k) => k + 1);
    }, POLL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [waitingForConfirmation]);

  // Tick once a second while there is a deadline to count down to.
  const hasDeadline = Boolean(booking?.payment_deadline);
  useEffect(() => {
    if (!hasDeadline) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [hasDeadline]);

  const handlePay = async () => {
    setPayError('');
    setPaying(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) {
        throw new Error('Your session has expired. Please log in again.');
      }

      const response = await fetch(`${API_BASE_URL}/api/payments/create`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ bookingId }),
      });
      const body = await response.json().catch(() => ({}));

      if (!response.ok || !body.success) {
        throw new Error(body.error || 'Unable to start payment. Please try again.');
      }
      if (!isHitPayCheckoutUrl(body.paymentUrl)) {
        throw new Error('Unable to start payment. Please try again.');
      }

      // Leave the button disabled while the browser moves to HitPay.
      window.location.assign(body.paymentUrl);
    } catch (err) {
      setPayError(
        err instanceof TypeError
          ? 'Cannot reach the payment server. Please try again.'
          : err.message
      );
      setPaying(false);
    }
  };

  const shell = (content) => (
    <div className="min-h-screen bg-[#F6F4F5] font-inter text-[#1F1A1C]">
      <TopNavbar role={role} onProfileOpen={setIsProfileOpen} />
      <main className="mx-auto max-w-[1280px] px-5 pb-24 pt-10 sm:px-[60px]">
        {content}
      </main>
      <FloatingChatButton />
      <ProfileModal isOpen={isProfileOpen} onClose={() => setIsProfileOpen(false)} />
    </div>
  );

  if (loading) {
    return shell(
      <div className="py-16 text-center">
        <div className="mx-auto h-12 w-12 animate-spin rounded-full border-4 border-[#7A1F3D] border-t-transparent" />
        <p className="mt-4 text-sm text-[#6B6468]">Loading payment details…</p>
      </div>
    );
  }

  if (error || !booking) {
    return shell(
      <div className="mx-auto max-w-lg rounded-xl border border-[#E3DEE0] bg-white p-6 text-center">
        <p className="text-sm text-red-700">{error || 'Booking not found.'}</p>
        <Link
          to="/booking-history"
          className="mt-4 inline-block rounded-lg bg-[#7A1F3D] px-4 py-2 text-sm font-semibold text-white hover:bg-[#651830]"
        >
          ← Back to booking history
        </Link>
      </div>
    );
  }

  const state = getPaymentState(booking, now);
  const badge = BADGES[state];
  const left = getTimeRemaining(booking.payment_deadline, now);
  const total = calculateAmountDue(booking.quoted_rate, booking.quoted_deposit);
  const start = new Date(booking.start_time);
  const end = new Date(booking.end_time);
  const showDeadline = state === 'payable' || state === 'deadline_passed';
  const notice = state === 'payable' ? getReturnNotice(searchParams.get('status')) : null;

  return shell(
    <div className="mx-auto max-w-[640px]">
      <h1 className="text-center text-[28px] font-bold">Payment Details</h1>
      <div className="mt-4 flex justify-center">
        <span
          className="inline-flex items-center rounded-full px-4 py-2 text-xs font-semibold"
          style={{ backgroundColor: badge.bg, color: badge.text }}
        >
          {badge.label}
        </span>
      </div>

      {state === 'confirmed' && (
        <div
          role="status"
          className="mt-6 rounded-xl border border-green-300 bg-green-50 p-4 text-[13px] text-green-900"
        >
          <p className="text-base font-bold">Payment successful</p>
          <p className="mt-1">Your booking is confirmed. There is nothing more to pay.</p>
        </div>
      )}

      {notice && (
        <div
          role="status"
          className={`mt-6 rounded-xl border p-4 text-[13px] ${
            notice.tone === 'info'
              ? 'border-blue-300 bg-blue-50 text-blue-900'
              : 'border-amber-300 bg-amber-50 text-amber-900'
          }`}
        >
          <p>{notice.text}</p>
          {notice.tone === 'info' && (
            <button
              type="button"
              onClick={() => setRefreshKey((k) => k + 1)}
              className="mt-2 font-semibold underline cursor-pointer"
            >
              Refresh status
            </button>
          )}
        </div>
      )}

      {/* Amount due */}
      <div className="mt-8 rounded-xl border border-[#E3DEE0] bg-white p-6">
        <h2 className="text-base font-bold">Amount Due</h2>
        <dl className="mt-4 space-y-3 text-[13px]">
          <Row label={booking.booking_type === 'daily' ? 'Daily rental' : 'Hourly rental'}>
            {money(booking.quoted_rate)}
          </Row>
          <Row label="Refundable deposit">{money(booking.quoted_deposit)}</Row>
          <div className="flex items-center justify-between rounded-lg bg-[#FAF3F6] px-3 py-2.5">
            <span className="text-[13px] font-semibold text-[#7A1F3D]">Total due</span>
            <span className="text-xl font-bold text-[#7A1F3D]">RM{total}</span>
          </div>
        </dl>
        <p className="mt-2 text-center text-[11px] text-[#6B6468]">
          Deposit is refundable after the venue is returned in good condition.
        </p>
      </div>

      {/* Deadline */}
      {showDeadline && (
        <div
          className={`mt-6 rounded-xl border p-6 ${
            state === 'payable' ? 'border-red-300 bg-red-50' : 'border-[#E3DEE0] bg-white'
          }`}
        >
          <h2 className="text-base font-bold">Payment Deadline</h2>
          {booking.payment_deadline ? (
            <>
              <p className="mt-3 text-[13px] text-[#6B6468]">
                {DATE_FMT.format(new Date(booking.payment_deadline))},{' '}
                {TIME_FMT.format(new Date(booking.payment_deadline))}
              </p>
              {left && (
                <p
                  className={`mt-1 text-2xl font-bold ${
                    state === 'payable' ? 'text-[#991B1B]' : 'text-[#374151]'
                  }`}
                  aria-live="off"
                >
                  {state === 'payable' ? `Pay within ${formatTimeRemaining(left)}` : 'Deadline passed'}
                </p>
              )}
            </>
          ) : (
            <p className="mt-3 text-[13px] text-[#6B6468]">Deadline not set. Please check with MPP.</p>
          )}
          {state === 'payable' && (
            <p className="mt-3 text-[12px] text-[#6B6468]">
              Your booking is automatically cancelled if payment isn't completed by the deadline.
            </p>
          )}
        </div>
      )}

      {/* Hidden while a just-completed payment is being confirmed, so it can't be paid twice. */}
      {state === 'payable' && notice?.tone !== 'info' && (
        <div className="mt-6">
          {payError && (
            <p
              role="alert"
              className="mb-3 rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-[13px] text-red-800"
            >
              {payError}
            </p>
          )}
          <button
            type="button"
            onClick={handlePay}
            disabled={paying}
            className="w-full rounded-lg bg-[#7A1F3D] px-5 py-3.5 text-[14px] font-semibold text-white hover:bg-[#651830] disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
          >
            {paying ? 'Redirecting to HitPay…' : `Pay RM${total} now`}
          </button>
          <p className="mt-2 text-center text-[11px] text-[#6B6468]">
            You will be taken to HitPay's secure checkout page to pay.
          </p>
        </div>
      )}

      {MESSAGES[state] && (
        <div className="mt-6 rounded-xl border border-[#E3DEE0] bg-white p-6 text-[13px] text-[#6B6468]">
          {MESSAGES[state]}
        </div>
      )}

      {/* Booking summary */}
      <div className="mt-6 rounded-xl border border-[#E3DEE0] bg-white p-6">
        <h2 className="text-base font-bold">Booking Summary</h2>
        <dl className="mt-4 space-y-3 text-[13px]">
          <Row label="Booking reference">
            <span className="font-mono">{booking.booking_ref || '—'}</span>
          </Row>
          <Row label="Venue">{booking.venues?.venue_name || '—'}</Row>
          <Row label="Date">{DATE_FMT.format(start)}</Row>
          <Row label="Time">
            {booking.booking_type === 'daily'
              ? 'Full day'
              : `${TIME_FMT.format(start)} – ${TIME_FMT.format(end)}`}
          </Row>
          {booking.purpose && <Row label="Purpose">{booking.purpose}</Row>}
        </dl>
      </div>

      <div className="mt-8 flex justify-center">
        <Link
          to="/booking-history"
          className="rounded-lg border border-[#7A1F3D] bg-white px-5 py-3 text-[13px] font-semibold text-[#7A1F3D] hover:bg-[#FAF3F6]"
        >
          Back to booking history
        </Link>
      </div>
    </div>
  );
}
