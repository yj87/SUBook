// The backend allows one payment reminder per booking every 6 hours.
export const REMINDER_COOLDOWN_MS = 6 * 60 * 60 * 1000;

// How long until another reminder may be sent, given when the last one went out.
export function remainingCooldownMs(lastReminderAt, now = Date.now()) {
  const sentAt = Date.parse(lastReminderAt);
  if (Number.isNaN(sentAt)) return 0;
  // Capped so a device clock that runs behind never makes the admin wait longer than 6 hours.
  return Math.max(0, Math.min(REMINDER_COOLDOWN_MS, sentAt + REMINDER_COOLDOWN_MS - now));
}

// 5:59:42 — whole seconds, rounded up so it only reads 0:00:00 when the wait is truly over.
export function formatCountdown(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = String(Math.floor((total % 3600) / 60)).padStart(2, '0');
  const seconds = String(total % 60).padStart(2, '0');
  return `${hours}:${minutes}:${seconds}`;
}
