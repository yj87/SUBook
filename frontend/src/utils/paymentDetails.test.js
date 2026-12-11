import { describe, expect, it } from 'vitest';
import {
  calculateAmountDue,
  getPaymentState,
  getTimeRemaining,
  formatTimeRemaining,
  isHitPayCheckoutUrl,
  getReturnNotice,
} from './paymentDetails';

const NOW = new Date('2026-12-10T10:00:00Z').getTime();
const hoursFromNow = (h) => new Date(NOW + h * 3600_000).toISOString();

describe('calculateAmountDue', () => {
  it('adds rate and deposit', () => {
    expect(calculateAmountDue('40.00', '8.00')).toBe('48.00');
  });

  it('avoids floating point errors', () => {
    expect(calculateAmountDue('0.10', '0.20')).toBe('0.30');
    expect(calculateAmountDue('100.10', '50.20')).toBe('150.30');
  });

  it('treats missing amounts as zero', () => {
    expect(calculateAmountDue(null, undefined)).toBe('0.00');
    expect(calculateAmountDue('25', null)).toBe('25.00');
  });
});

describe('getTimeRemaining', () => {
  it('returns null when there is no deadline', () => {
    expect(getTimeRemaining(null, NOW)).toBeNull();
    expect(getTimeRemaining('not a date', NOW)).toBeNull();
  });

  it('splits the time left into hours, minutes and seconds', () => {
    const left = getTimeRemaining(new Date(NOW + (23 * 3600 + 41 * 60 + 5) * 1000).toISOString(), NOW);
    expect(left).toEqual({ expired: false, hours: 23, minutes: 41, seconds: 5 });
  });

  it('is expired at and after the deadline', () => {
    expect(getTimeRemaining(hoursFromNow(0), NOW).expired).toBe(true);
    expect(getTimeRemaining(hoursFromNow(-3), NOW)).toEqual({ expired: true, hours: 0, minutes: 0, seconds: 0 });
  });
});

describe('formatTimeRemaining', () => {
  it('shows hours and minutes', () => {
    expect(formatTimeRemaining({ expired: false, hours: 23, minutes: 41, seconds: 5 })).toBe('23h 41m');
  });

  it('shows minutes and seconds in the last hour', () => {
    expect(formatTimeRemaining({ expired: false, hours: 0, minutes: 5, seconds: 9 })).toBe('5m 09s');
  });

  it('says so when time is up', () => {
    expect(formatTimeRemaining({ expired: true, hours: 0, minutes: 0, seconds: 0 })).toBe('Deadline passed');
  });
});

describe('getPaymentState', () => {
  const booking = (status, payment_deadline = hoursFromNow(5)) => ({ status, payment_deadline });

  it('is payable while approved and before the deadline', () => {
    expect(getPaymentState(booking('approved_awaiting_payment'), NOW)).toBe('payable');
  });

  it('is payable when the approved booking has no stored deadline', () => {
    expect(getPaymentState(booking('approved_awaiting_payment', null), NOW)).toBe('payable');
  });

  it('is deadline_passed once the deadline is reached', () => {
    expect(getPaymentState(booking('approved_awaiting_payment', hoursFromNow(-1)), NOW)).toBe('deadline_passed');
  });

  it('is paid once the payment is submitted', () => {
    expect(getPaymentState(booking('payment_submitted'), NOW)).toBe('paid');
  });

  it('is confirmed once the booking is confirmed', () => {
    expect(getPaymentState(booking('confirmed'), NOW)).toBe('confirmed');
  });

  it.each(['pending', 'pending_approval'])('is not_approved for %s', (status) => {
    expect(getPaymentState(booking(status), NOW)).toBe('not_approved');
  });

  it.each(['rejected', 'expired', 'cancelled', 'something_else'])('is closed for %s', (status) => {
    expect(getPaymentState(booking(status), NOW)).toBe('closed');
  });
});

describe('isHitPayCheckoutUrl', () => {
  it.each([
    'https://checkout.sandbox.hit-pay.com/payment-request/@subook-3/abc/checkout',
    'https://securecheckout.hit-pay.com/payment-request/@shop/abc',
    'https://hit-pay.com/pay',
  ])('accepts %s', (url) => {
    expect(isHitPayCheckoutUrl(url)).toBe(true);
  });

  it.each([
    'http://checkout.sandbox.hit-pay.com/x',
    'https://evil.com/hit-pay.com',
    'https://hit-pay.com.evil.com/x',
    'https://nothit-pay.com/x',
    'javascript:alert(1)',
    'not a url',
    '',
    null,
    undefined,
  ])('rejects %s', (url) => {
    expect(isHitPayCheckoutUrl(url)).toBe(false);
  });
});

describe('getReturnNotice', () => {
  it('says the payment is being confirmed after a completed payment', () => {
    expect(getReturnNotice('completed')).toEqual({
      tone: 'info',
      text: expect.stringMatching(/confirming your payment/i),
    });
  });

  it.each(['failed', 'canceled', 'cancelled'])('says payment was not completed for %s', (status) => {
    expect(getReturnNotice(status)).toEqual({
      tone: 'warning',
      text: expect.stringMatching(/not completed/i),
    });
  });

  it.each([null, undefined, '', 'pending', 'whatever'])('shows nothing for %s', (status) => {
    expect(getReturnNotice(status)).toBeNull();
  });
});
