// Helpers for the payment details page (SCRUM-201).

// Add amounts in cents so values like 0.10 + 0.20 stay exact.
const toCents = (value) => Math.round(Number(value || 0) * 100);

export const calculateAmountDue = (rate, deposit) =>
  ((toCents(rate) + toCents(deposit)) / 100).toFixed(2);

// Returns null when there is no usable deadline.
export const getTimeRemaining = (deadline, now = Date.now()) => {
  if (!deadline) return null;
  const end = new Date(deadline).getTime();
  if (Number.isNaN(end)) return null;

  const ms = end - now;
  if (ms <= 0) return { expired: true, hours: 0, minutes: 0, seconds: 0 };

  const totalSeconds = Math.floor(ms / 1000);
  return {
    expired: false,
    hours: Math.floor(totalSeconds / 3600),
    minutes: Math.floor((totalSeconds % 3600) / 60),
    seconds: totalSeconds % 60,
  };
};

export const formatTimeRemaining = ({ expired, hours, minutes, seconds }) => {
  if (expired) return 'Deadline passed';
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m ${String(seconds).padStart(2, '0')}s`;
};

// payable | deadline_passed | paid | confirmed | not_approved | closed
export const getPaymentState = (booking, now = Date.now()) => {
  switch (booking.status) {
    case 'approved_awaiting_payment': {
      const left = getTimeRemaining(booking.payment_deadline, now);
      return left?.expired ? 'deadline_passed' : 'payable';
    }
    case 'payment_submitted':
      return 'paid';
    case 'confirmed':
      return 'confirmed';
    case 'pending':
    case 'pending_approval':
      return 'not_approved';
    default:
      return 'closed';
  }
};

// Only send users to HitPay's own checkout over https, never to a link that
// came from anywhere else.
export const isHitPayCheckoutUrl = (value) => {
  try {
    const url = new URL(value);
    return (
      url.protocol === 'https:' &&
      (url.hostname === 'hit-pay.com' || url.hostname.endsWith('.hit-pay.com'))
    );
  } catch {
    return false;
  }
};

// Message for when HitPay sends the user back to our page. The status in the
// return link is only a hint, not proof of payment, so it only changes wording.
export const getReturnNotice = (status) => {
  if (status === 'completed') {
    return {
      tone: 'info',
      text: "Thank you. We're confirming your payment with HitPay. This can take a moment, so refresh this page shortly. Please don't pay again.",
    };
  }
  if (status === 'failed' || status === 'canceled' || status === 'cancelled') {
    return {
      tone: 'warning',
      text: 'Your payment was not completed. You can try again below before the deadline.',
    };
  }
  return null;
};
