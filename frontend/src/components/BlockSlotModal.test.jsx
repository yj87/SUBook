import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import BlockSlotModal from './BlockSlotModal';

afterEach(cleanup);

const venues = [{ venue_id: 'v1', venue_name: 'Hall' }, { venue_id: 'v2', venue_name: 'Meeting Room' }];
const open = (props = {}) => {
  const onBlock = props.onBlock || vi.fn().mockResolvedValue({});
  render(<BlockSlotModal venues={venues} onClose={() => {}} {...props} onBlock={onBlock} />);
  return onBlock;
};
const set = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const fill = () => {
  set('Venue', 'v2'); set('Date', '2099-01-05'); set('From', '10'); set('To', '12'); set('Reason', 'Repair');
};
const submit = () => fireEvent.click(screen.getByRole('button', { name: 'Block slot' }));

describe('BlockSlotModal', () => {
  it('sends the chosen venue, date, hours and reason', async () => {
    const onBlock = open();
    fill(); submit();
    await waitFor(() => expect(onBlock).toHaveBeenCalledWith({ venueId: 'v2', date: '2099-01-05', startHour: 10, endHour: 12, reason: 'Repair' }));
    expect((await screen.findByRole('status')).textContent).toMatch(/blocked/i);
  });
  it('sends 8 AM to midnight for a whole day', async () => {
    const onBlock = open();
    fill(); fireEvent.click(screen.getByLabelText('Whole day')); submit();
    await waitFor(() => expect(onBlock).toHaveBeenCalledWith(expect.objectContaining({ startHour: 8, endHour: 24 })));
  });
  it('only offers end times after the start time', () => {
    open(); fill(); set('From', '14');
    const values = [...screen.getByLabelText('To').options].map((o) => Number(o.value));
    expect(Math.min(...values)).toBe(15);
    expect(screen.getByLabelText('To').value).toBe('15');
  });
  it('asks for missing details without calling the server', () => {
    const onBlock = open(); submit();
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(onBlock).not.toHaveBeenCalled();
  });
  it('lists the bookings in the way', async () => {
    const error = Object.assign(new Error('This slot has an active booking.'), {
      conflicts: [{ booking_id: 'b', booking_ref: 'SUB-9', event_name: 'Talk', status: 'confirmed', start_time: '2099-01-05T10:00:00+08:00', end_time: '2099-01-05T11:00:00+08:00' }],
    });
    open({ onBlock: vi.fn().mockRejectedValue(error) });
    fill(); submit();
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('active booking');
    expect(alert.textContent).toContain('SUB-9');
    expect(alert.textContent).toContain('Talk');
  });

  it('lists recorded blocks and refreshes after a new one', async () => {
    const block = (id, reason) => ({ block_id: id, start_time: '2099-01-05T10:00:00+08:00', end_time: '2099-01-05T12:00:00+08:00', reason, venues: { venue_name: 'Gym' }, profiles: { full_name: 'Jean Wong' } });
    const loadBlocks = vi.fn().mockResolvedValueOnce([block('1', 'Painting')]).mockResolvedValueOnce([block('1', 'Painting'), block('2', 'Repair')]);
    open({ loadBlocks });
    const item = (await screen.findByText('Painting')).closest('li');
    expect(item.textContent).toContain('Gym');
    expect(item.textContent).toContain('10:00 AM – 12:00 PM');
    expect(item.textContent).toContain('Jean Wong');
    fill(); submit();
    await waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(2));
  });
  it('says so when there are no blocks or they cannot be loaded', async () => {
    open({ loadBlocks: vi.fn().mockResolvedValue([]) });
    expect(await screen.findByText('No upcoming blocked slots.')).toBeTruthy();
    cleanup();
    open({ loadBlocks: vi.fn().mockRejectedValue(new Error('x')) });
    expect(await screen.findByText('Unable to load blocked slots.')).toBeTruthy();
  });

  describe('reopening', () => {
    const block = { block_id: '1', start_time: '2099-01-05T10:00:00+08:00', end_time: '2099-01-05T12:00:00+08:00', reason: 'Painting', venues: { venue_name: 'Gym' } };
    const click = (name) => fireEvent.click(screen.getByRole('button', { name }));

    it('asks first, then reopens and refreshes the list', async () => {
      const onReopen = vi.fn().mockResolvedValue();
      open({ onReopen, loadBlocks: vi.fn().mockResolvedValueOnce([block]).mockResolvedValue([]) });
      await screen.findByText('Painting');
      click(/^Reopen Gym/);
      expect(onReopen).not.toHaveBeenCalled();
      click('Yes, reopen');
      await waitFor(() => expect(onReopen).toHaveBeenCalledWith('1'));
      expect(await screen.findByText('No upcoming blocked slots.')).toBeTruthy();
      expect(screen.getByRole('status').textContent).toMatch(/Gym.*open/);
    });
    it('does nothing when cancelled', async () => {
      const onReopen = vi.fn();
      open({ onReopen, loadBlocks: vi.fn().mockResolvedValue([block]) });
      await screen.findByText('Painting');
      click(/^Reopen Gym/); click('Cancel');
      expect(onReopen).not.toHaveBeenCalled();
      expect(screen.getByRole('button', { name: /^Reopen Gym/ })).toBeTruthy();
    });
    it('shows why it failed and keeps the slot listed', async () => {
      open({ onReopen: vi.fn().mockRejectedValue(new Error('Server is down')), loadBlocks: vi.fn().mockResolvedValue([block]) });
      await screen.findByText('Painting');
      click(/^Reopen Gym/); click('Yes, reopen');
      expect((await screen.findByRole('alert')).textContent).toContain('Server is down');
      expect(screen.getByText('Painting')).toBeTruthy();
    });
  });
});
