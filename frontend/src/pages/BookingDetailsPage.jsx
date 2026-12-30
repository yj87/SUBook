import { useEffect, useState } from 'react';
import { useParams, useSearchParams, useNavigate } from 'react-router-dom';
import { supabase } from '../supabaseClient';
import TopNavbar from '../components/TopNavbar';
import ProfileModal from '../components/ProfileModal';
import FloatingChatButton from '../components/FloatingChatButton';

const DATE_FORMATTER = new Intl.DateTimeFormat('en-MY', {
  day: 'numeric', month: 'short', year: 'numeric',
  timeZone: 'Asia/Kuala_Lumpur',
});
const WEEKDAY_FORMATTER = new Intl.DateTimeFormat('en-MY', {
  weekday: 'short', timeZone: 'Asia/Kuala_Lumpur',
});
const TIME_FORMATTER = new Intl.DateTimeFormat('en-MY', {
  hour: 'numeric', minute: '2-digit', hour12: true,
  timeZone: 'Asia/Kuala_Lumpur',
});
const DATETIME_FORMATTER = new Intl.DateTimeFormat('en-MY', {
  day: 'numeric', month: 'short', year: 'numeric',
  hour: 'numeric', minute: '2-digit', hour12: true,
  timeZone: 'Asia/Kuala_Lumpur',
});

const STATUS_BADGE = {
  pending_approval:          { label: 'Pending Approval',            bg: '#FFF3CD', text: '#8A6D00' },
  approved_awaiting_payment: { label: 'Approved – Awaiting Payment', bg: '#DCE8FF', text: '#1F4FA3' },
  payment_submitted:         { label: 'Payment Submitted',           bg: '#E6F4EA', text: '#17703A' },
  confirmed:                 { label: 'Confirmed',                   bg: '#D4F1DC', text: '#17703A' },
  rejected:                  { label: 'Rejected',                    bg: '#FADADD', text: '#A12632' },
  expired:                   { label: 'Expired',                     bg: '#E5E5E5', text: '#6B6468' },
  refunded:                  { label: 'Refunded',                    bg: '#E5E5E5', text: '#6B6468' },
};

export default function BookingDetailsPage() {
  const { bookingId: paramId } = useParams();
  const [searchParams] = useSearchParams();
  const bookingId = paramId || searchParams.get('bookingId');
  const navigate = useNavigate();

  const [booking, setBooking] = useState(null);
  const [payment, setPayment] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [role, setRole] = useState('student');
  const [isProfileOpen, setIsProfileOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;

    const fetchBookingData = async () => {
      if (!bookingId) {
        setError('No booking ID provided.');
        setLoading(false);
        return;
      }

      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (user) {
          const { data: profile } = await supabase
            .from('profiles')
            .select('role')
            .eq('profile_id', user.id)
            .maybeSingle();
          if (!cancelled && profile?.role) setRole(profile.role);
        }

        const { data: row, error: bError } = await supabase
          .from('bookings')
          .select(`
            booking_id, booking_ref, event_name, purpose,
            start_time, end_time, booking_type, expected_attendees,
            approval_letter_url, submitted_at, status, quoted_rate,
            quoted_deposit, paid_at, approved_at, payment_exempt, rejection_reason, updated_at,
            profiles!bookings_profile_id_fkey ( full_name, matric_no, role, phone_no ),
            venues ( venue_id, venue_name, is_shared, capacity )
          `)
          .eq('booking_id', bookingId)
          .maybeSingle();

        if (bError) throw bError;
        if (!row) throw new Error('Booking not found.');

        const { data: paymentRow } = await supabase
          .from('payments')
          .select(`
            payment_id,
            amount,
            payment_method,
            payment_status,
            transaction_reference,
            payment_date,
            created_at,
            verified_at
          `)
          .eq('booking_id', bookingId)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (!cancelled) {
          setBooking(row);
          setPayment(paymentRow);
        }
      } catch (err) {
        if (!cancelled) setError(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    fetchBookingData();
    return () => { cancelled = true; };
  }, [bookingId]);

  useEffect(() => {
    if (!bookingId) return;

    const refetch = async () => {
      const [{ data: row }, { data: paymentRow }] = await Promise.all([
        supabase
          .from('bookings')
          .select(`
            booking_id, booking_ref, event_name, purpose,
            start_time, end_time, booking_type, expected_attendees,
            approval_letter_url, submitted_at, status, quoted_rate,
            quoted_deposit, paid_at, approved_at, payment_exempt, rejection_reason, updated_at,
            profiles!bookings_profile_id_fkey ( full_name, matric_no, role, phone_no ),
            venues ( venue_id, venue_name, is_shared, capacity )
          `)
          .eq('booking_id', bookingId)
          .maybeSingle(),
        supabase
          .from('payments')
          .select(`
            payment_id,
            amount,
            payment_method,
            payment_status,
            transaction_reference,
            payment_date,
            created_at,
            verified_at
          `)
          .eq('booking_id', bookingId)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);

      if (row) setBooking(row);
      setPayment(paymentRow || null);
    };

    const channel = supabase
      .channel(`booking-${bookingId}-realtime`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'bookings',
          filter: `booking_id=eq.${bookingId}`,
        },
        () => refetch()
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'payments',
          filter: `booking_id=eq.${bookingId}`,
        },
        () => refetch()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [bookingId]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F6F4F5] font-inter text-[#1F1A1C]">
        <TopNavbar role={role} onProfileOpen={setIsProfileOpen} />
        <div className="flex items-center justify-center py-32">
          <div className="w-10 h-10 border-4 border-[#7A1F3D] border-t-transparent rounded-full animate-spin" />
        </div>
        <ProfileModal isOpen={isProfileOpen} onClose={() => setIsProfileOpen(false)} />
      </div>
    );
  }

  if (error || !booking) {
    return (
      <div className="min-h-screen bg-[#F6F4F5] font-inter text-[#1F1A1C]">
        <TopNavbar role={role} onProfileOpen={setIsProfileOpen} />
        <main className="mx-auto max-w-[1280px] px-5 py-16 text-center sm:px-[60px]">
          <p className="text-sm font-semibold text-red-700 mb-4">
            {error || 'Booking not found.'}
          </p>
          <button
            onClick={() => navigate(-1)}
            className="rounded-lg bg-[#7A1F3D] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#651830]"
          >
            ← Go Back
          </button>
        </main>
        <ProfileModal isOpen={isProfileOpen} onClose={() => setIsProfileOpen(false)} />
      </div>
    );
  }

  const bookingRef = booking.booking_ref || `SUB-${booking.booking_id.slice(0, 8).toUpperCase()}`;
  const venueName  = booking.venues?.venue_name || '—';
  const dateStr = booking.start_time
    ? `${DATE_FORMATTER.format(new Date(booking.start_time))} (${WEEKDAY_FORMATTER.format(new Date(booking.start_time))})`
    : '—';
  const timeStr = booking.booking_type === 'daily'
    ? 'Whole Day (8:00 AM – 12:00 AM)'
    : booking.start_time && booking.end_time
      ? `${TIME_FORMATTER.format(new Date(booking.start_time))} – ${TIME_FORMATTER.format(new Date(booking.end_time))}`
      : '—';

  const submittedStr = booking.submitted_at
    ? DATETIME_FORMATTER.format(new Date(booking.submitted_at))
    : '—';

  const rentalRate = Number(booking.quoted_rate || 0);
  const deposit    = Number(booking.quoted_deposit || 0);
  const total      = rentalRate + deposit;

  let durationLabel = '';
  if (booking.booking_type === 'hourly' && booking.start_time && booking.end_time) {
    const hrs = Math.max(
      1,
      Math.round((new Date(booking.end_time) - new Date(booking.start_time)) / 3600000)
    );
    durationLabel = `× ${hrs} hour${hrs > 1 ? 's' : ''}`;
  }

  const status = booking.status;
  const isAwaitingPay = status === 'approved_awaiting_payment';
  const isPaymentSub  = status === 'payment_submitted';
  const isConfirmed   = status === 'confirmed';
  const isRejected    = status === 'rejected';

  const eventEnd = booking.end_time ? new Date(booking.end_time) : null;
  const isPastBooking = eventEnd ? eventEnd.getTime() < Date.now() : false;
  const needsRefund = isConfirmed && isPastBooking && !booking.payment_exempt;

  const badge = STATUS_BADGE[status] || { label: status || 'Unknown', bg: '#E5E5E5', text: '#6B6468' };

  const fileName = booking.approval_letter_url
    ? booking.approval_letter_url.split('/').pop().split('?')[0]
    : 'No letter uploaded';

  const isClub = booking.profiles?.role === 'club_representative';

  const fmtStepDate = (d) => (d ? DATETIME_FORMATTER.format(new Date(d)) : '');

  const stepStates = (() => {
    const submittedAt = fmtStepDate(booking.submitted_at);
    const paidAt = fmtStepDate(booking.paid_at);
    const approvedAt = fmtStepDate(booking.approved_at);
    const rejectedAt = fmtStepDate(booking.updated_at);
    const refundedAt = fmtStepDate(booking.updated_at);

    const step3Label =
      isRejected ? 'Rejected'
        : status === 'expired' ? 'Expired'
        : isAwaitingPay || isPaymentSub || isConfirmed ? 'Approved'
        : 'Approve / Reject';

    const step4Label =
      isPaymentSub    ? 'Payment Submitted'
      : isConfirmed   ? 'Paid'
      : 'Awaiting Payment';

    const showRefundStep = (isConfirmed && isPastBooking && !booking.payment_exempt) || status === 'refunded';

    const step6Label =
      status === 'refunded' ? 'Deposit Refunded'
      : 'Deposit Refund';

    const step6State =
      status === 'refunded' ? 'done'
      : 'current';

    const base = [
      { num: 1, label: 'Submitted',        date: '', state: 'future' },
      { num: 2, label: 'Pending Approval', date: '', state: 'future' },
      { num: 3, label: step3Label,         date: '', state: 'future' },
      { num: 4, label: step4Label,         date: '', state: 'future' },
      { num: 5, label: 'Completed',        date: '', state: 'future' },
      ...(showRefundStep ? [{ num: 6, label: step6Label, date: '', state: 'future' }] : []),
    ];

    const set = (idx, state, date) => {
      base[idx].state = state;
      if (date !== undefined) base[idx].date = date;
    };

    switch (status) {
      case 'pending_approval':
        set(0, 'done', submittedAt);
        set(1, 'current', submittedAt);
        set(2, 'future');
        set(3, 'future');
        set(4, 'future');
        break;

      case 'approved_awaiting_payment':
        set(0, 'done', submittedAt);
        set(1, 'done', submittedAt);
        set(2, 'done', approvedAt || submittedAt);
        set(3, 'current');
        set(4, 'future');
        break;

      case 'payment_submitted':
        set(0, 'done', submittedAt);
        set(1, 'done', submittedAt);
        set(2, 'done', approvedAt || submittedAt);
        set(3, 'current', paidAt || submittedAt);
        set(4, 'future');
        break;

      case 'confirmed':
        set(0, 'done', submittedAt);
        set(1, 'done', submittedAt);
        set(2, 'done', approvedAt || submittedAt);
        set(3, 'done', paidAt || approvedAt || submittedAt);
        set(4, 'done', paidAt || approvedAt || submittedAt);
        if (showRefundStep) {
          set(5, step6State);
        }
        break;

      case 'refunded':
        set(0, 'done', submittedAt);
        set(1, 'done', submittedAt);
        set(2, 'done', approvedAt || submittedAt);
        set(3, 'done', paidAt || approvedAt || submittedAt);
        set(4, 'done', paidAt || approvedAt || submittedAt);
        if (showRefundStep) {
          set(5, step6State, refundedAt || submittedAt);
        }
        break;

      case 'rejected':
        set(0, 'done', submittedAt);
        set(1, 'done', submittedAt);
        set(2, 'rejected', rejectedAt || submittedAt);
        set(3, 'future');
        set(4, 'future');
        break;

      case 'cancelled':
      case 'expired':
        set(0, 'done', submittedAt);
        set(1, 'done', submittedAt);
        set(2, 'expired');
        set(3, 'future');
        set(4, 'future');
        break;

      default:
        break;
    }

    return base;
  })();

  return (
    <div className="min-h-screen bg-[#F6F4F5] font-inter text-[#1F1A1C]">
      <TopNavbar role={role} onProfileOpen={setIsProfileOpen} />

      <main className="mx-auto max-w-[1280px] px-5 pb-24 pt-7 sm:px-[60px]">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="mb-5 inline-flex cursor-pointer items-center gap-1 text-sm font-medium text-[#6B6468] hover:text-[#7A1F3D]"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M19 12H5M12 19l-7-7 7-7" />
          </svg>
          Back
        </button>

        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-[28px] font-bold">Booking Details</h1>
          <span
            className="inline-flex whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold"
            style={{ backgroundColor: badge.bg, color: badge.text }}
          >
            {badge.label}
          </span>
        </div>
        <p className="mt-1 text-[13px] text-[#6B6468]">Booking ID: {bookingRef}</p>

        {booking.payment_exempt && (
          <div className="mt-4 rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-xs text-green-800">
            <strong>Payment not required:</strong> This venue has no rental fee, so no payment was needed.
            Your booking was confirmed automatically upon approval.
          </div>
        )}

        <section className="mt-8 overflow-x-auto pb-2">
          <ol className="flex min-w-[680px] items-start justify-between sm:min-w-0">
            {stepStates.map((s, idx) => {
              const isDone = s.state === 'done';
              const isCurrent = s.state === 'current';
              const isRejectedStep = s.state === 'rejected';
              const isExpiredStep = s.state === 'expired';
              const isActive = isDone || isCurrent || isRejectedStep;

              const nextStep = stepStates[idx + 1];

              let lineColor = 'bg-[#D9D9D9]';
              if (status === 'pending_approval') {
                lineColor = idx === 0 ? 'bg-[#7A1F3D]' : 'bg-[#D9D9D9]';
              } else if (isDone && nextStep && (nextStep.state === 'done' || nextStep.state === 'current' || nextStep.state === 'rejected' || nextStep.state === 'expired')) {
                lineColor = 'bg-[#7A1F3D]';
              } else if (isRejectedStep || isExpiredStep) {
                lineColor = 'bg-[#D9D9D9]';
              }

              let circleClass = 'bg-[#B8B2B5]';
              if (isRejectedStep) {
                circleClass = 'bg-[#A12632] text-white';
              } else if (isExpiredStep) {
                circleClass = 'bg-[#6B6468] text-white';
              } else if (isActive) {
                circleClass = 'bg-[#7A1F3D] text-white';
              } else if ((status === 'rejected' || status === 'expired') && idx >= 3) {
                circleClass = 'bg-[#E5E5E5] text-[#B8B2B5]';
              }

              return (
                <li key={s.num} className="relative flex flex-1 flex-col items-center text-center">
                  {idx < stepStates.length - 1 && (
                    <span className={`absolute top-[20px] left-1/2 h-1 w-full rounded-full ${lineColor}`} />
                  )}

                  <span
                    className={`relative z-10 flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-full text-sm font-semibold ${circleClass}`}
                  >
                    {s.num}
                  </span>

                  <p
                    className={`mt-2 text-[12px] leading-snug font-semibold ${
                      isRejectedStep
                        ? 'text-[#A12632]'
                        : isExpiredStep
                          ? 'text-[#6B6468]'
                          : isDone
                            ? 'text-[#17703A]'
                            : isCurrent
                              ? 'text-[#7A1F3D]'
                              : (status === 'rejected' || status === 'expired') && idx >= 3
                                ? 'text-[#C7C2C4]'
                                : 'text-[rgba(0,0,0,0.53)]'
                      }`}
                  >
                    {s.label}
                  </p>

                  {s.date && (isDone || isRejectedStep || isExpiredStep) && (
                    <p className="mt-0.5 text-[11px] text-[#6B6468] leading-tight">
                      {s.date}
                    </p>
                  )}
                </li>
              );
            })}
          </ol>
        </section>

        <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-2">
          <section className="rounded-xl border border-[#E3DEE0] bg-white overflow-hidden flex flex-col">
            <div className="border-b border-[#E3DEE0] bg-[rgba(122,31,61,0.21)] px-5 py-3">
              <h2 className="text-base font-semibold">Booking Summary</h2>
            </div>

            <div className="p-5 space-y-4">
              <SummaryRow icon={<LocationIcon />} label="Venue" value={venueName} />
              <SummaryRow icon={<CalendarIcon />} label="Date" value={dateStr} />
              <SummaryRow icon={<ClockIcon />} label="Time" value={timeStr} />
            </div>

            <div className="border-t border-[#E3DEE0] px-5 py-4">
              <h3 className="text-base font-semibold mb-4">Fee Details</h3>
              <div className="space-y-3 text-sm">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="font-semibold">
                      {booking.booking_type === 'daily'
                        ? 'Venue Rental (Daily Rate)'
                        : 'Venue Rental (Standard Rate)'}
                    </p>
                    <p className="text-xs text-[#6B6468] mt-0.5">
                      {booking.booking_type === 'daily'
                        ? 'Full Day Booking'
                        : `RM ${rentalRate.toFixed(2)} ${durationLabel}`}
                    </p>
                  </div>
                  <p className="font-semibold whitespace-nowrap">RM {rentalRate.toFixed(2)}</p>
                </div>

                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="font-semibold">Deposit (Refundable)</p>
                    {deposit > 0 && (
                      <p className="text-xs text-[#6B6468] mt-0.5">
                        Refundable upon good condition
                      </p>
                    )}
                  </div>
                  <p className="font-semibold whitespace-nowrap">RM {deposit.toFixed(2)}</p>
                </div>
              </div>
            </div>

            <div className="mt-auto flex items-center justify-between border-t border-[#E3DEE0] bg-[rgba(122,31,61,0.21)] px-5 py-4">
              <span className="text-[15px] font-bold text-[#7A1F3D]">Total</span>
              <span className="text-[15px] font-bold text-[#7A1F3D]">RM {total.toFixed(2)}</span>
            </div>
          </section>

          <section className="rounded-xl border border-[#E3DEE0] bg-white overflow-hidden">
            <div className="flex items-center gap-2 border-b border-[#E3DEE0] bg-[rgba(122,31,61,0.21)] px-5 py-3">
              <FileIcon />
              <h2 className="text-base font-semibold">Event Information</h2>
            </div>

            <div className="p-5 space-y-4 text-sm">
              <InfoLine label="Society" value={booking.profiles?.full_name || '—'} />
              <InfoLine label="Phone" value={booking.profiles?.phone_no || '—'} />
              <InfoLine label="Event Name" value={booking.event_name || '—'} />
              <InfoLine
                label="Event Date"
                value={booking.start_time ? DATE_FORMATTER.format(new Date(booking.start_time)) : '—'}
              />
              <InfoLine label="Event Purpose" value={booking.purpose || '—'} />
              {booking.expected_attendees && (
                <InfoLine label="Expected Attendees" value={`${booking.expected_attendees} people`} />
              )}

              <div>
                <p className="text-sm font-semibold mb-2">Approval Letter:</p>
                {booking.approval_letter_url ? (
                  <a
                    href={booking.approval_letter_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-3 rounded-xl border border-[#E3DEE0] bg-[rgba(122,31,61,0.21)] px-4 py-3 hover:bg-[rgba(122,31,61,0.28)] transition-colors"
                  >
                    <PaperclipIcon />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate">Filename: {fileName}</p>
                      <p className="text-xs text-[#6B6468]">Uploaded on: {submittedStr}</p>
                    </div>
                  </a>
                ) : (
                  <p className="text-xs italic text-[#6B6468]">
                    No approval letter required/uploaded.
                  </p>
                )}
              </div>
            </div>
          </section>
        </div>

        {payment && (
          <section className="mt-6 rounded-xl border border-[#E3DEE0] bg-white overflow-hidden">
            <div className="border-b border-[#E3DEE0] bg-[rgba(122,31,61,0.21)] px-5 py-3">
              <h2 className="text-base font-semibold">Transaction Details</h2>
            </div>

            <div className="p-5 space-y-4 text-sm">
              <InfoLine
                label="Payment status"
                value={
                  <span
                    className="inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold"
                    style={{
                      backgroundColor:
                        payment.payment_status === 'verified'  ? '#D4F1DC'
                        : payment.payment_status === 'refunded' ? '#E5E5E5'
                        : payment.payment_status === 'failed'   ? '#FADADD'
                        : payment.payment_status === 'submitted'? '#DCE8FF'
                        : '#FFF3CD',
                      color:
                        payment.payment_status === 'verified'  ? '#17703A'
                        : payment.payment_status === 'refunded' ? '#6B6468'
                        : payment.payment_status === 'failed'   ? '#A12632'
                        : payment.payment_status === 'submitted'? '#1F4FA3'
                        : '#8A6D00',
                    }}
                  >
                    {payment.payment_status
                      ? payment.payment_status.charAt(0).toUpperCase() + payment.payment_status.slice(1)
                      : '—'}
                  </span>
                }
              />
              <InfoLine label="Amount paid" value={`RM${Number(payment.amount || 0).toFixed(2)}`} />
              <InfoLine label="Payment method" value={(payment.payment_method || '—').toUpperCase()} />
              <InfoLine
                label="Transaction ref"
                value={<span className="font-mono text-xs">{payment.transaction_reference || '—'}</span>}
              />
              <InfoLine
                label="Paid at"
                value={
                  payment.payment_date
                    ? DATETIME_FORMATTER.format(new Date(payment.payment_date))
                    : payment.created_at
                      ? DATETIME_FORMATTER.format(new Date(payment.created_at))
                      : '—'
                }
              />
              {payment.verified_at && (
                <InfoLine
                  label="Verified at"
                  value={DATETIME_FORMATTER.format(new Date(payment.verified_at))}
                />
              )}
              {payment.payment_status === 'refunded' && (
                <InfoLine
                  label="Refunded at"
                  value={DATETIME_FORMATTER.format(new Date(booking.updated_at))}
                />
              )}
            </div>
          </section>
        )}

        {(isAwaitingPay || needsRefund) && (
          <div className="mt-8 flex justify-end">
            {isAwaitingPay && (
              <button
                onClick={() => navigate(`/booking/${booking.booking_id}/payment`)}
                className="rounded-lg bg-[#F2B705] px-6 py-3 text-sm font-semibold text-[#1F1A1C] hover:bg-yellow-500 cursor-pointer"
              >
                Proceed to Payment
              </button>
            )}

            {needsRefund && (
              <button
                onClick={() => {
                  const subject = encodeURIComponent(
                    `Deposit Refund Request — ${bookingRef}`
                  );

                  const body = encodeURIComponent(
                    `Dear MPP,\n\n` +
                    `I would like to request a refund of my venue booking deposit. The event has concluded and the venue was left in good condition.\n\n` +
                    `Booking Reference:\t${bookingRef}\n` +
                    `Venue:\t${venueName}\n` +
                    `Event Date:\t${dateStr}\n` +
                    `Transaction Ref:\t${payment?.transaction_reference || '—'}\n` +
                    `Refundable Deposit:\tRM${deposit.toFixed(2)}\n\n` +
                    `Applicant:\n` +
                    `Name:\t${booking.profiles?.full_name || 'N/A'}\n` +
                    `Matric No:\t${booking.profiles?.matric_no || 'N/A'}\n` +
                    `Phone:\t${booking.profiles?.phone_no || 'N/A'}\n\n` +
                    `Thank you.`
                  );

                  window.location.href = `mailto:subookerror404@gmail.com?subject=${subject}&body=${body}`;
                }}
                className="rounded-lg bg-[#7A1F3D] px-6 py-3 text-sm font-semibold text-white hover:bg-[#651830] cursor-pointer"
              >
                Contact for Refund
              </button>
            )}
          </div>
        )}
      </main>
      <FloatingChatButton />
      <ProfileModal isOpen={isProfileOpen} onClose={() => setIsProfileOpen(false)} />
    </div>
  );
}

function SummaryRow({ icon, label, value }) {
  return (
    <div className="flex items-start gap-3">
      <span className="mt-0.5 shrink-0 text-[#1F1A1C]">{icon}</span>
      <div className="grid flex-1 grid-cols-[70px_1fr] items-start gap-2 text-sm">
        <span className="text-[#1F1A1C]">{label}</span>
        <span className="font-medium break-words">{value}</span>
      </div>
    </div>
  );
}

function InfoLine({ label, value }) {
  return (
    <div className="grid grid-cols-[150px_1fr] gap-2 text-sm">
      <span className="font-semibold shrink-0">{label}:</span>
      <span className="break-words">{value}</span>
    </div>
  );
}

function LocationIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
      <path d="M20 10C20 14.993 14.461 20.193 12.601 21.799C12.4277 21.9293 12.2168 21.9998 12 21.9998C11.7832 21.9998 11.5723 21.9293 11.399 21.799C9.539 20.193 4 14.993 4 10C4 7.87827 4.84285 5.84344 6.34315 4.34315C7.84344 2.84285 9.87827 2 12 2C14.1217 2 16.1566 2.84285 17.6569 4.34315C19.1571 5.84344 20 7.87827 20 10ZM15 10C15 11.6569 13.6569 13 12 13C10.3431 13 9 11.6569 9 10C9 8.34315 10.3431 7 12 7C13.6569 7 15 8.34315 15 10Z" stroke="black" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>
  );
}

function CalendarIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
      <path d="M11 13H12V17M16 2V5M3 9H21M8 2V5M5 3H19C20.1046 3 21 3.89543 21 5V19C21 20.1046 20.1046 21 19 21H5C3.89543 21 3 20.1046 3 19V5C3 3.89543 3.89543 3 5 3Z" stroke="black" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>
  );
}

function ClockIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
      <path d="M12 6V12L16 14M22 12C22 17.5228 17.5228 22 12 22C6.47715 22 2 17.5228 2 12C2 6.47715 6.47715 2 12 2C17.5228 2 22 6.47715 22 12Z" stroke="black" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>
  );
}

function FileIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
      <path d="M14 2H6C5.46957 2 4.96086 2.21072 4.58579 2.58579C4.21071 2.96086 4 3.46957 4 4V20C4 20.5304 4.21071 21.0391 4.58579 21.4142C4.96086 21.7893 5.46957 22 6 22H18C18.5304 22 19.0391 21.7893 19.4142 21.4142C19.7893 21.0391 20 20.5304 20 20V8M14 2C14.3166 1.99949 14.6301 2.06161 14.9225 2.18277C15.215 2.30394 15.4806 2.48176 15.704 2.706L19.292 6.294C19.5168 6.51751 19.6952 6.78335 19.8167 7.07616C19.9382 7.36898 20.0005 7.68297 20 8M14 2V7C14 7.26522 14.1054 7.51957 14.2929 7.70711C14.4804 7.89465 14.7348 8 15 8L20 8M10 9H8M16 13H8M16 17H8" stroke="black" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>
  );
}

function PaperclipIcon() {
  return (
    <svg width="28" height="28" viewBox="0 0 35 35" fill="none" className="shrink-0">
      <path d="M23.3329 8.74999L11.0625 21.2712C10.5154 21.8183 10.2081 22.5603 10.2081 23.3341C10.2081 24.1078 10.5154 24.8498 11.0625 25.3969C11.6096 25.944 12.3516 26.2513 13.1253 26.2513C13.899 26.2513 14.641 25.944 15.1881 25.3969L27.4586 12.8756C28.5525 11.7816 29.1671 10.2979 29.1671 8.75072C29.1671 7.20358 28.5525 5.71981 27.4586 4.62582C26.3646 3.53183 24.8808 2.91724 23.3337 2.91724C21.7865 2.91724 20.3028 3.53183 19.2088 4.62582L6.98938 17.096C6.16601 17.9061 5.51117 18.8712 5.06263 19.9356C4.6141 21 4.38075 22.1427 4.37605 23.2978C4.37135 24.4528 4.59538 25.5974 5.03523 26.6654C5.47508 27.7335 6.12204 28.7038 6.93879 29.5206C7.75554 30.3373 8.72593 30.9843 9.79396 31.4241C10.862 31.864 12.0066 32.088 13.1616 32.0833C14.3167 32.0786 15.4594 31.8453 16.5238 31.3967C17.5882 30.9482 18.5533 30.2934 19.3633 29.47L31.5827 16.9998" stroke="black" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>
  );
}