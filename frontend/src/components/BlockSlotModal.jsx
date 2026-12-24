import { useEffect, useState } from 'react';
import { dateKey, DAY_END_HOUR, DAY_START_HOUR, formatDate, formatTime } from '../utils/bookingCalendar';
import { getBookingStatusStyle } from '../utils/bookingStatusStyles';

const FIELD = 'mt-1 w-full rounded-lg border border-[#E3DEE0] bg-white px-3 py-2 text-sm text-[#1F1A1C] disabled:opacity-50';
const LABEL = 'block text-xs font-semibold text-[#6B6468]';

const formatHour = (hour) => `${hour % 12 || 12}:00 ${hour % 24 >= 12 ? 'PM' : 'AM'}`;
const hoursBetween = (first, last) => Array.from({ length: last - first + 1 }, (_, index) => first + index);

// loadBlocks returns the recorded blocks that have not ended yet.
// onReopen removes one block by its id.
// onBlock saves the block. It rejects with an Error, which may carry the `conflicts` (bookings) in the way.
export default function BlockSlotModal({ venues, initialVenueId = '', loadBlocks, onBlock, onReopen, onClose }) {
  const [venueId, setVenueId] = useState(initialVenueId);
  const [date, setDate] = useState('');
  const [wholeDay, setWholeDay] = useState(false);
  const [startHour, setStartHour] = useState(DAY_START_HOUR);
  const [endHour, setEndHour] = useState(DAY_START_HOUR + 1);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState('');
  const [records, setRecords] = useState({ state: 'loading', blocks: [] });
  // Goes up after each block or reopen, so the list below loads again.
  const [savedCount, setSavedCount] = useState(0);
  // The list entry being reopened: { blockId, state: 'confirm' | 'saving' | 'error', message }
  const [reopening, setReopening] = useState(null);
  const [reopened, setReopened] = useState('');

  useEffect(() => {
    if (!loadBlocks) return undefined;
    let cancelled = false;
    loadBlocks()
      .then((blocks) => { if (!cancelled) setRecords({ state: 'ready', blocks }); })
      .catch(() => { if (!cancelled) setRecords({ state: 'error', blocks: [] }); });
    return () => { cancelled = true; };
    // Load when the form opens and after each save, not whenever the page re-renders.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedCount]);

  const changeStart = (value) => {
    setStartHour(value);
    if (endHour <= value) setEndHour(value + 1);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (saving) return;
    setSuccess('');
    setReopened('');
    if (!venueId || !date || !reason.trim()) {
      setError({ message: 'Choose a venue and date, and enter a reason.' });
      return;
    }

    setError(null);
    setSaving(true);
    try {
      await onBlock({
        venueId,
        date,
        startHour: wholeDay ? DAY_START_HOUR : startHour,
        endHour: wholeDay ? DAY_END_HOUR : endHour,
        reason: reason.trim(),
      });
      const venueName = venues.find((venue) => venue.venue_id === venueId)?.venue_name || 'Venue';
      const time = wholeDay ? 'whole day' : `${formatHour(startHour)} – ${formatHour(endHour)}`;
      setSuccess(`${venueName} is blocked on ${formatDate(`${date}T00:00:00+08:00`)}, ${time}.`);
      setReason('');
      setSavedCount((count) => count + 1);
    } catch (blockError) {
      setError({ message: blockError?.message || 'Unable to block this slot.', conflicts: blockError?.conflicts });
    } finally {
      setSaving(false);
    }
  };

  const handleReopen = async (block) => {
    setSuccess('');
    setReopened('');
    setReopening({ blockId: block.block_id, state: 'saving' });
    try {
      await onReopen(block.block_id);
      setReopening(null);
      setReopened(`${block.venues?.venue_name || 'Venue'} is open again on ${formatDate(block.start_time)}, ${formatTime(block.start_time)} – ${formatTime(block.end_time)}.`);
      setSavedCount((count) => count + 1);
    } catch (reopenError) {
      setReopening({ blockId: block.block_id, state: 'error', message: reopenError?.message || 'Unable to reopen this slot.' });
    }
  };

  // Confirm first: users can book the slot once it is open.
  const renderReopen = (block) => {
    const current = reopening?.blockId === block.block_id ? reopening : null;
    if (!current) {
      return (
        <button
          type="button"
          disabled={reopening?.state === 'saving'}
          onClick={() => setReopening({ blockId: block.block_id, state: 'confirm' })}
          aria-label={`Reopen ${block.venues?.venue_name || 'venue'}, ${formatDate(block.start_time)}, ${formatTime(block.start_time)}`}
          className="mt-2 cursor-pointer rounded-lg border border-[#7A1F3D] px-3 py-1.5 text-xs font-semibold text-[#7A1F3D] disabled:cursor-not-allowed disabled:opacity-50"
        >
          Reopen
        </button>
      );
    }
    const busy = current.state === 'saving';
    return (
      <div className="mt-2">
        {current.state === 'error' && <p role="alert" className="mb-2 text-xs text-red-700">{current.message}</p>}
        <p className="text-xs font-semibold">Reopen this slot for booking?</p>
        <div className="mt-2 flex gap-2">
          <button type="button" disabled={busy} onClick={() => handleReopen(block)} className="cursor-pointer rounded-lg bg-[#7A1F3D] px-3 py-1.5 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50">
            {busy ? 'Reopening…' : 'Yes, reopen'}
          </button>
          <button type="button" disabled={busy} onClick={() => setReopening(null)} className="cursor-pointer rounded-lg border border-[#E3DEE0] px-3 py-1.5 text-xs font-semibold text-[#6B6468] disabled:cursor-not-allowed disabled:opacity-50">
            Cancel
          </button>
        </div>
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/40 p-4"
      role="presentation"
      onMouseDown={onClose}
    >
      <section
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl bg-white p-5 shadow-2xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="block-slot-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <h2 id="block-slot-title" className="text-lg font-bold text-[#1F1A1C]">Block a time slot</h2>
          <button type="button" onClick={onClose} className="cursor-pointer text-2xl leading-none text-[#6B6468]" aria-label="Close block slot form">
            &times;
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="mt-4 space-y-4">
          <div>
            <label htmlFor="block-venue" className={LABEL}>Venue</label>
            <select id="block-venue" value={venueId} onChange={(event) => setVenueId(event.target.value)} className={FIELD}>
              <option value="">Select a venue</option>
              {venues.map((venue) => <option key={venue.venue_id} value={venue.venue_id}>{venue.venue_name}</option>)}
            </select>
          </div>

          <div>
            <label htmlFor="block-date" className={LABEL}>Date</label>
            <input id="block-date" type="date" min={dateKey(new Date())} value={date} onChange={(event) => setDate(event.target.value)} className={FIELD} />
          </div>

          <label className="flex w-fit cursor-pointer items-center gap-2 text-sm text-[#1F1A1C]">
            <input type="checkbox" checked={wholeDay} onChange={(event) => setWholeDay(event.target.checked)} className="accent-[#7A1F3D]" />
            Whole day
          </label>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor="block-from" className={LABEL}>From</label>
              <select id="block-from" value={startHour} disabled={wholeDay} onChange={(event) => changeStart(Number(event.target.value))} className={FIELD}>
                {hoursBetween(DAY_START_HOUR, DAY_END_HOUR - 1).map((hour) => <option key={hour} value={hour}>{formatHour(hour)}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="block-to" className={LABEL}>To</label>
              <select id="block-to" value={endHour} disabled={wholeDay} onChange={(event) => setEndHour(Number(event.target.value))} className={FIELD}>
                {hoursBetween(startHour + 1, DAY_END_HOUR).map((hour) => <option key={hour} value={hour}>{formatHour(hour)}</option>)}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="block-reason" className={LABEL}>Reason</label>
            <textarea id="block-reason" rows={3} maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="For example, air-conditioning repair" className={FIELD} />
          </div>

          {error && (
            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
              <p>{error.message}</p>
              {error.conflicts?.length > 0 && (
                <ul className="mt-2 space-y-1 text-xs">
                  {error.conflicts.map((booking) => (
                    <li key={booking.booking_id}>
                      <span className="font-semibold">{booking.booking_ref || 'No reference'}</span>
                      {` · ${booking.event_name || 'Untitled booking'} · ${formatDate(booking.start_time)}, ${formatTime(booking.start_time)} – ${formatTime(booking.end_time)} · ${getBookingStatusStyle(booking.status).label}`}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
          {success && <p role="status" className="rounded-lg bg-[#CDEFD6] p-3 text-sm font-semibold text-[#17703A]">{success}</p>}

          <button type="submit" disabled={saving} className="w-full cursor-pointer rounded-lg bg-[#7A1F3D] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#64182F] disabled:cursor-not-allowed disabled:opacity-50">
            {saving ? 'Blocking…' : 'Block slot'}
          </button>
        </form>

        {loadBlocks && (
          <div className="mt-5 border-t border-[#EEE8EA] pt-4">
            <h3 className="text-xs font-bold uppercase tracking-wide text-[#7A1F3D]">Upcoming blocked slots</h3>
            {reopened && <p role="status" className="mt-3 rounded-lg bg-[#CDEFD6] p-3 text-sm font-semibold text-[#17703A]">{reopened}</p>}
            {records.state === 'loading' && <p className="mt-3 text-sm text-[#6B6468]">Loading…</p>}
            {records.state === 'error' && <p className="mt-3 text-sm text-red-700">Unable to load blocked slots.</p>}
            {records.state === 'ready' && records.blocks.length === 0 && <p className="mt-3 text-sm text-[#6B6468]">No upcoming blocked slots.</p>}
            {records.blocks.length > 0 && (
              <ul className="mt-3 space-y-2">
                {records.blocks.map((block) => (
                  <li key={block.block_id} className="rounded-lg border border-[#E3DEE0] p-3 text-sm text-[#1F1A1C]">
                    <p className="font-semibold">{block.venues?.venue_name || 'Venue'}</p>
                    <p className="text-xs text-[#6B6468]">{`${formatDate(block.start_time)}, ${formatTime(block.start_time)} – ${formatTime(block.end_time)}`}</p>
                    <p className="mt-1 break-words">{block.reason}</p>
                    {block.profiles?.full_name && <p className="mt-1 text-xs text-[#6B6468]">{`Blocked by ${block.profiles.full_name}`}</p>}
                    {onReopen && renderReopen(block)}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
