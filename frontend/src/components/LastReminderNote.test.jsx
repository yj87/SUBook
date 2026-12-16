import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import LastReminderNote from './LastReminderNote';

afterEach(cleanup);

describe('LastReminderNote', () => {
  it('says no reminder has been sent yet', () => {
    render(<LastReminderNote sentAt={null} />);
    expect(screen.getByText('No reminder sent yet.')).toBeTruthy();
  });

  it('shows when the last reminder was sent, in Malaysia time', () => {
    render(<LastReminderNote sentAt="2026-12-16T06:10:00Z" />);
    const text = screen.getByText(/Last reminder sent/).textContent;
    expect(text).toContain('16 Dec 2026');
    expect(text).toMatch(/2:10\s?pm/i);
  });

  it('shows nothing extra while the time is still loading', () => {
    render(<LastReminderNote sentAt={undefined} />);
    expect(screen.queryByText(/reminder/i)).toBeNull();
  });
});
