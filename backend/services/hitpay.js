// HitPay API client. Defaults to the sandbox, so no real money moves
// unless HITPAY_BASE_URL is deliberately pointed at production.
const SANDBOX_URL = 'https://api.sandbox.hit-pay.com/v1';

export function getHitPayConfig() {
  return {
    apiKey: process.env.HITPAY_API_KEY,
    baseUrl: (process.env.HITPAY_BASE_URL || SANDBOX_URL).replace(/\/+$/, ''),
    currency: (process.env.HITPAY_CURRENCY || 'MYR').toUpperCase(),
  };
}

export async function createPaymentRequest({ amount, referenceNumber, purpose, redirectUrl }) {
  const { apiKey, baseUrl, currency } = getHitPayConfig();

  const response = await fetch(`${baseUrl}/payment-requests`, {
    method: 'POST',
    headers: {
      'X-BUSINESS-API-KEY': apiKey,
      'X-Requested-With': 'XMLHttpRequest',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      amount,
      currency,
      reference_number: referenceNumber,
      purpose,
      // Where HitPay sends the user after paying. Left out when not provided.
      ...(redirectUrl ? { redirect_url: redirectUrl } : {}),
    }),
    signal: AbortSignal.timeout(10_000),
  });

  const data = await response.json().catch(() => null);

  if (!response.ok || !data?.id || !data?.url) {
    throw new Error(
      `HitPay request failed (${response.status}): ${data?.message || 'unexpected response'}`,
    );
  }

  return { id: data.id, url: data.url, amount, currency };
}
