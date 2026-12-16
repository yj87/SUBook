import { describe, it, expect } from 'vitest';
import { REMINDER_COOLDOWN_MS, remainingCooldownMs, formatCountdown } from './reminderCooldown';

const HOUR = 60 * 60 * 1000;

describe('remainingCooldownMs', () => {
  const now = Date.parse('2026-12-16T10:00:00Z');

  it('waits the full 6 hours right after a reminder', () => {
    expect(REMINDER_COOLDOWN_MS).toBe(6 * HOUR);
    expect(remainingCooldownMs('2026-12-16T10:00:00Z', now)).toBe(6 * HOUR);
  });

  it('counts down from the time the reminder was sent', () => {
    expect(remainingCooldownMs('2026-12-16T07:00:00Z', now)).toBe(3 * HOUR);
  });

  it('is zero once 6 hours have passed', () => {
    expect(remainingCooldownMs('2026-12-16T04:00:00Z', now)).toBe(0);
    expect(remainingCooldownMs('2026-12-15T04:00:00Z', now)).toBe(0);
  });

  it('is zero when no reminder was sent or the time is unusable', () => {
    expect(remainingCooldownMs(null, now)).toBe(0);
    expect(remainingCooldownMs(undefined, now)).toBe(0);
    expect(remainingCooldownMs('not a date', now)).toBe(0);
  });

  it('never waits longer than 6 hours if this device clock is behind the server', () => {
    expect(remainingCooldownMs('2026-12-16T10:30:00Z', now)).toBe(6 * HOUR);
  });
});

describe('formatCountdown', () => {
  it('shows hours, minutes and seconds', () => {
    expect(formatCountdown(6 * HOUR)).toBe('6:00:00');
    expect(formatCountdown(5 * HOUR + 59 * 60000 + 59000)).toBe('5:59:59');
    expect(formatCountdown(65 * 1000)).toBe('0:01:05');
  });

  it('rounds partial seconds up so it never shows 0:00:00 while still waiting', () => {
    expect(formatCountdown(1)).toBe('0:00:01');
    expect(formatCountdown(0)).toBe('0:00:00');
  });
});
