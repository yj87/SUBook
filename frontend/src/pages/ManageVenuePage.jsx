import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import MPPSidebar from '../components/MPPSidebar';
import ProfileModal from '../components/ProfileModal';
import { API_BASE_URL } from '../config/api';
import { supabase } from '../supabaseClient';
import { dateKey } from '../utils/bookingCalendar';
import {
  buildDaySlots, dayKinds, dayLabel, hourRangeLabel, hoursToRanges, monthDays, monthLabel, pickHour, rangesLabel, shiftDay, shiftMonth,
} from '../utils/venueSlots';

const WEEKDAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const REASONS = ['Maintenance', 'MPP activity', 'Venue temporarily closed'];
const MAX_DETAILS = 400;
const REFRESH_MS = 30000;

// Green is a booking, yellow a request, red a block. Free slots stay neutral.
const KINDS = {
  available: { label: 'Available', dot: '', row: 'border-[#E3DEE0] bg-white', badge: 'border border-[#D5CED1] bg-white text-[#6B6468]' },
  booked: { label: 'Booked', dot: 'bg-[#1E9E4A]', row: 'border-[#BFE5CA] bg-[#EFFAF2]', badge: 'bg-[#CDEFD6] text-[#17703A]' },
  pending: { label: 'Pending', dot: 'bg-[#E0A800]', row: 'border-[#F1E2A8] bg-[#FFFBEA]', badge: 'bg-[#FCEFC0] text-[#8A6D00]' },
  blocked: { label: 'Unavailable', dot: 'bg-[#DC2626]', row: 'border-[#F3CFCF] bg-[#FDF0F0]', badge: 'bg-[#F8D0D3] text-[#A12632]' },
};

const PRIMARY = 'cursor-pointer rounded-lg bg-[#7A1F3D] px-2 py-2.5 text-[13px] font-semibold text-white hover:bg-[#651830] disabled:cursor-not-allowed disabled:opacity-50';
const OUTLINE = 'cursor-pointer rounded-lg border border-[#7A1F3D] bg-white px-4 py-2.5 text-[13px] font-semibold text-[#7A1F3D] hover:bg-[#FAF3F6] disabled:cursor-not-allowed disabled:opacity-50';
const DISABLED = 'cursor-not-allowed rounded-lg bg-[#E3E3E3] px-2 py-2.5 text-[13px] font-semibold text-[#8A8A8A]';

const who = (booking) => booking.profiles?.full_name || 'Unknown requester';
const what = (booking) => booking.event_name || booking.purpose || 'Booking';

const describe = (slot) => {
  if (slot.kind === 'booked') return `${who(slot.booking)} - ${what(slot.booking)}`;
  if (slot.kind === 'pending') return `${who(slot.booking)} – request pending`;
  if (slot.kind === 'blocked') return `Blocked – ${slot.block.reason}`;
  return 'Open for booking';
};

async function api(path, options = {}) {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.access_token) throw new Error('Your admin session has expired. Please sign in again.');
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const refs = (body.conflicts || []).map((booking) => booking.booking_ref).filter(Boolean).join(', ');
    throw new Error(`${body.error || 'Something went wrong. Please try again.'}${refs ? ` (${refs})` : ''}`);
  }
  return body;
}

function Badge({ kind }) {
  return <span className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-semibold ${KINDS[kind].badge}`}>{KINDS[kind].label}</span>;
}

const showRow = (element) => element?.scrollIntoView?.({ block: 'nearest' });

function SlotRow({ slot, onClick, disabled, selected, picked, rowRef }) {
  const className = `flex w-full min-w-0 items-center justify-between gap-3 rounded-lg border px-3 py-2.5 text-left ${picked ? 'border-[#7A1F3D] bg-[#F7E8ED]' : KINDS[slot.kind].row} ${selected ? 'border-[#7A1F3D]' : ''}`;
  const content = (
    <>
      <span className="min-w-0">
        <span className="block text-[13px] font-semibold text-[#1F1A1C]">{hourRangeLabel(slot.startHour, slot.endHour)}</span>
        <span className="block truncate text-[11px] text-[#6B6468]">{describe(slot)}</span>
      </span>
      {picked ? <span className="shrink-0 px-1 text-[11px] font-semibold text-[#7A1F3D]">Selected</span> : <Badge kind={slot.kind} />}
    </>
  );
  if (!onClick) return <div className={className}>{content}</div>;
  return (
    <button ref={rowRef} type="button" aria-pressed={slot.kind === 'available' ? !!picked : undefined} onClick={onClick} disabled={disabled} className={`${className} ${disabled ? 'cursor-not-allowed' : 'cursor-pointer hover:border-[#7A1F3D]'}`}>
      {content}
    </button>
  );
}

function Dialog({ title, onCancel, children }) {
  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4"
      role="presentation"
      onMouseDown={onCancel}
      onKeyDown={(event) => { if (event.key === 'Escape') onCancel(); }}
    >
      <section role="dialog" aria-modal="true" aria-label={title} className="max-h-[90vh] w-full max-w-[460px] overflow-y-auto rounded-xl bg-white p-6 shadow-2xl" onMouseDown={(event) => event.stopPropagation()}>
        <h2 className="text-lg font-bold text-[#1F1A1C]">{title}</h2>
        {children}
      </section>
    </div>
  );
}

function BlockDialog({ summary, onConfirm, onCancel }) {
  const [reason, setReason] = useState(REASONS[0]);
  const [details, setDetails] = useState('');

  const confirm = (event) => {
    event.preventDefault();
    const extra = details.trim();
    if (!extra) onConfirm(reason);
    // The details may already repeat the reason, as in "Maintenance – PA System".
    else onConfirm(extra.toLowerCase().startsWith(reason.toLowerCase()) ? extra : `${reason} – ${extra}`);
  };

  return (
    <Dialog title="Block Slot" onCancel={onCancel}>
      <form onSubmit={confirm}>
        <p className="mt-1.5 text-xs text-[#6B6468]">{summary}</p>
        <p id="block-reason" className="mt-5 text-xs font-semibold text-[#6B6468]">Reason</p>
        <div className="mt-2 flex flex-wrap gap-2" role="group" aria-labelledby="block-reason">
          {REASONS.map((item) => (
            <button key={item} type="button" aria-pressed={reason === item} onClick={() => setReason(item)} className={`cursor-pointer rounded-full px-3 py-1.5 text-xs font-semibold ${reason === item ? 'bg-[#7A1F3D] text-white' : 'bg-[#F1ECEE] text-[#1F1A1C]'}`}>
              {item}
            </button>
          ))}
        </div>
        <label className="mt-5 block text-xs font-semibold text-[#6B6468]">
          Details
          <input type="text" autoFocus value={details} maxLength={MAX_DETAILS} onChange={(event) => setDetails(event.target.value)} placeholder="Optional, e.g. PA System" className="mt-2 w-full rounded-lg border border-[#E3DEE0] px-3 py-2.5 text-[13px] font-normal text-[#1F1A1C] outline-none focus:border-[#7A1F3D]" />
        </label>
        <div className="mt-7 grid grid-cols-2 gap-3">
          <button type="submit" className={PRIMARY}>Confirm</button>
          <button type="button" onClick={onCancel} className={OUTLINE}>Cancel</button>
        </div>
      </form>
    </Dialog>
  );
}

function ReopenDialog({ summary, saving, error, onConfirm, onCancel }) {
  return (
    <Dialog title="Reopen Slot" onCancel={onCancel}>
      <p className="mt-1.5 text-xs text-[#6B6468]">{summary}</p>
      <p className="mt-1 text-xs text-[#6B6468]">This time will become Available for booking requests.</p>
      {error && <p role="alert" className="mt-3 text-xs text-red-700">{error}</p>}
      <div className="mt-7 grid grid-cols-2 gap-3">
        <button type="button" autoFocus onClick={onConfirm} disabled={saving} className={PRIMARY}>{saving ? 'Reopening…' : 'Confirm'}</button>
        <button type="button" onClick={onCancel} disabled={saving} className={OUTLINE}>Cancel</button>
      </div>
    </Dialog>
  );
}

function Detail({ label, children }) {
  return (
    <div className="flex items-center gap-3 text-[13px]">
      <dt className="w-28 shrink-0 text-xs text-[#6B6468]">{label}</dt>
      <dd className="min-w-0 font-semibold text-[#1F1A1C]">{children}</dd>
    </div>
  );
}

function Notice({ tone, title, children }) {
  const colors = tone === 'green' ? 'border-[#BFE5CA] bg-[#EFFAF2]' : 'border-[#EBD98F] bg-[#FFFBEA]';
  return (
    <div className={`rounded-lg border p-4 text-xs leading-relaxed text-[#1F1A1C] ${colors}`}>
      <p className={`mb-1.5 text-[13px] font-bold ${tone === 'green' ? 'text-[#17703A]' : 'text-[#8A6D00]'}`}><span aria-hidden="true">⚠ </span>{title}</p>
      {children}
    </div>
  );
}

function SlotPanel({ slot, venueName, day, onBlock, onReopen, onReview, onBack }) {
  const isFree = slot.kind === 'available';
  const isBlocked = slot.kind === 'blocked';
  // Selected free slots come as ranges; anything else is a single hour.
  const ranges = slot.ranges || [{ startHour: slot.startHour, endHour: slot.endHour }];
  const severalHours = !isFree && slot.fullEnd - slot.fullStart > 1;
  const fullTime = isFree ? '' : hourRangeLabel(slot.fullStart, slot.fullEnd);

  const canBlock = isFree || (slot.kind === 'pending' && !slot.started);
  const canReopen = isBlocked && !slot.ended;

  return (
    <div className="flex h-full flex-col">
      <h2 className="text-base font-bold text-[#1F1A1C]">Manage Time Slot</h2>
      <p className="mt-1 text-xs text-[#6B6468]">Selected slot details</p>

      <dl className="mt-4 space-y-3">
        <Detail label="Selected venue">{venueName}</Detail>
        <Detail label="Selected date">{dayLabel(day)}</Detail>
        <Detail label="Time slot">{rangesLabel(ranges)}</Detail>
        <Detail label="Current status"><Badge kind={slot.kind} /></Detail>
      </dl>

      <div className="mt-5 flex-1">
        {isBlocked && (
          <>
            <p className="break-words text-xs text-[#6B6468]">{describe(slot)}{slot.block.profiles?.full_name ? ` (by ${slot.block.profiles.full_name})` : ''}</p>
            {severalHours && <p className="mt-2 text-xs text-[#6B6468]">This hour is part of a longer block. Reopening it reopens the whole block, {fullTime}.</p>}
            {slot.ended && <p className="mt-2 text-xs text-[#6B6468]">This block has already ended.</p>}
          </>
        )}

        {slot.kind === 'booked' && (
          <>
            <Notice tone="green" title={slot.booking.status === 'approved_awaiting_payment' ? 'Slot has an approved booking' : 'Slot has a confirmed booking'}>
              <p>{slot.booking.status === 'approved_awaiting_payment' ? 'This slot has an approved booking that is awaiting payment.' : 'This slot has an existing confirmed booking.'}</p>
              <p>{describe(slot)}</p>
              {severalHours && <p>Booked time: {fullTime}</p>}
              {slot.booking.booking_ref && <p>Reference: {slot.booking.booking_ref}</p>}
              <p>Approved and confirmed bookings are locked and cannot be modified directly.</p>
            </Notice>
            <p className="mt-2 text-[11px] text-[#6B6468]">Block / reopen is disabled for booked slots.</p>
          </>
        )}

        {slot.kind === 'pending' && (
          <>
            <Notice tone="yellow" title="Pending booking request">
              <p>{[who(slot.booking), slot.booking.profiles?.matric_no].filter(Boolean).join(' · ')}</p>
              <p>Purpose: {slot.booking.purpose || what(slot.booking)}</p>
              {severalHours && <p>Requested time: {fullTime}</p>}
              <p>Changing availability may affect this request. If you block this slot, the request stays pending but can’t be approved until the slot is reopened.</p>
            </Notice>
            <button type="button" onClick={onReview} className={`mt-4 w-full ${OUTLINE}`}>Review Request</button>
            {slot.started && <p className="mt-2 text-[11px] text-[#6B6468]">This slot has already started, so it can’t be blocked.</p>}
          </>
        )}
      </div>

      <div className="mt-6 grid grid-cols-2 gap-3">
        <button type="button" disabled={!canBlock} onClick={() => onBlock({ ranges, allowPending: slot.kind === 'pending' })} className={canBlock ? PRIMARY : DISABLED}>Block Slot</button>
        <button type="button" disabled={!canReopen} onClick={onReopen} className={canReopen ? PRIMARY : DISABLED}>Reopen Blocked Slot</button>
      </div>
      <button type="button" onClick={onBack} className={`mt-3 w-full ${OUTLINE}`}>Back</button>
    </div>
  );
}

export default function ManageVenuePage() {
  const { venueId } = useParams();
  const navigate = useNavigate();
  const [now, setNow] = useState(() => new Date());
  const today = dateKey(now);

  const [venueName, setVenueName] = useState('');
  const [day, setDay] = useState(today);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [schedule, setSchedule] = useState({ state: 'loading', month: '', bookings: [], blocks: [] });
  const [slotId, setSlotId] = useState(null);
  const [dialog, setDialog] = useState(null); // null | { type: 'block', ... } | { type: 'reopen', ... }
  const [picked, setPicked] = useState([]); // First hour of each selected free slot
  const [managing, setManaging] = useState(false); // Continue was clicked for the selected slots
  const [draft, setDraft] = useState(null); // Slots that are blocked but not saved yet, with their reason
  const [saved, setSaved] = useState(null); // The slots shown on "Changes saved"
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch(`${API_BASE_URL}/api/venues`)
      .then((response) => response.json())
      .then((body) => { if (!cancelled) setVenueName(body.data?.find((venue) => venue.venue_id === venueId)?.venue_name || 'Venue'); })
      .catch(() => { if (!cancelled) setVenueName('Venue'); });
    return () => { cancelled = true; };
  }, [venueId]);

  const loadSchedule = useCallback(async () => {
    const days = monthDays(month);
    const query = new URLSearchParams({
      venue_id: venueId,
      start: new Date(`${days[0]}T00:00:00+08:00`).toISOString(),
      end: new Date(`${shiftDay(days[41], 1)}T00:00:00+08:00`).toISOString(),
    });
    try {
      const body = await api(`/api/venue-blocks/schedule?${query}`);
      return { state: 'ready', month, bookings: body.bookings || [], blocks: body.blocks || [] };
    } catch (loadError) {
      return { state: 'error', month, bookings: [], blocks: [], message: loadError.message };
    }
  }, [month, venueId]);

  // Only the newest request may change the page, so a slow old answer can't undo a new one.
  const latestRequest = useRef(0);
  const refreshSchedule = useCallback(({ background = false } = {}) => {
    latestRequest.current += 1;
    const request = latestRequest.current;
    return loadSchedule().then((next) => {
      if (request !== latestRequest.current) return;
      // A failed background update keeps what is already shown.
      if (background && next.state === 'error') return;
      setSchedule(next);
    });
  }, [loadSchedule]);

  useEffect(() => {
    refreshSchedule();
    return () => { latestRequest.current += 1; };
  }, [refreshSchedule]);

  // Keep the date, the time and other people's changes up to date while the page is open.
  useEffect(() => {
    const update = () => {
      if (document.hidden) return;
      setNow(new Date());
      refreshSchedule({ background: true });
    };
    const timer = setInterval(update, REFRESH_MS);
    window.addEventListener('focus', update);
    document.addEventListener('visibilitychange', update);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', update);
      document.removeEventListener('visibilitychange', update);
    };
  }, [refreshSchedule]);

  const ready = schedule.state === 'ready' && schedule.month === month;
  const blocks = useMemo(() => {
    if (!draft) return schedule.blocks;
    const midnight = new Date(`${draft.day}T00:00:00+08:00`).getTime();
    return [...schedule.blocks, ...draft.ranges.map((range) => ({
      block_id: `draft-${range.startHour}`,
      isDraft: true,
      reason: draft.reason,
      start_time: new Date(midnight + range.startHour * 3600000).toISOString(),
      end_time: new Date(midnight + range.endHour * 3600000).toISOString(),
    }))];
  }, [schedule.blocks, draft]);
  const slots = ready ? buildDaySlots(day, schedule.bookings, blocks, now) : [];
  const slot = slots.find((item) => item.id === slotId) || null;
  const summary = (item) => `${venueName} · ${dayLabel(item.day)} · ${rangesLabel(item.ranges)}`;
  const freeHours = slots.filter((item) => item.kind === 'available').map((item) => item.startHour);
  const pickedHours = picked.filter((hour) => freeHours.includes(hour));
  const allPicked = freeHours.length > 0 && pickedHours.length === freeHours.length;

  const chooseDay = (next) => {
    setDay(next);
    setMonth(next.slice(0, 7));
    setSlotId(null);
    setPicked([]);
    setManaging(false);
    setSaved(null);
    setError('');
  };

  // After midnight the selected date is in the past: move on to the new day.
  if (day < today && !draft && !dialog && !saving) chooseDay(today);

  const changeMonth = (amount) => {
    const next = shiftMonth(month, amount);
    chooseDay(next === today.slice(0, 7) ? today : `${next}-01`);
  };

  const finish = async (result) => {
    setDraft(null);
    setDialog(null);
    setSlotId(null);
    setSaved(result);
    await refreshSchedule();
  };

  const saveDraft = async () => {
    setSaving(true);
    setError('');
    try {
      const { ranges, reason, allowPending } = draft;
      await api('/api/venue-blocks', { method: 'POST', body: JSON.stringify({ venueId, date: draft.day, slots: ranges, reason, allowPending }) });
      await finish(ranges.map((range) => ({ kind: 'blocked', ...range, block: { reason } })));
    } catch (saveError) {
      setError(saveError.message);
    } finally {
      setSaving(false);
    }
  };

  const confirmReopen = async () => {
    // Not saved yet, so there is nothing to reopen on the server.
    if (dialog.isDraft) {
      setDraft(null);
      setDialog(null);
      setError('');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await api(`/api/venue-blocks/${encodeURIComponent(dialog.blockId)}/reopen`, { method: 'POST' });
      await finish(dialog.ranges.map((range) => ({ kind: 'available', ...range })));
    } catch (reopenError) {
      setError(reopenError.message);
    } finally {
      setSaving(false);
    }
  };

  const leave = (path) => {
    if (draft && !window.confirm('This block is not saved yet. Leave without saving?')) return;
    navigate(path);
  };

  const renderPanel = () => {
    if (saved) {
      return (
        <div className="flex h-full flex-col">
          <h2 className="text-base font-bold text-[#1F1A1C]">Changes saved</h2>
          <p className="mt-1 text-xs text-[#6B6468]">Updated availability is reflected in:</p>
          <ul className="mt-3 space-y-2.5 text-[13px] text-[#17703A]">
            {['MPP Admin Dashboard calendar', 'Student / Club venue booking calendar', 'Venue availability checking function'].map((item) => <li key={item}><span aria-hidden="true">✓ </span>{item}</li>)}
          </ul>
          <p className="mt-5 text-xs text-[#6B6468]">Students and clubs can only submit new booking requests for available time slots. Confirmed bookings remain locked.</p>
          <div className="mt-5 max-h-[260px] flex-1 space-y-2 overflow-y-auto">{saved.map((item) => <SlotRow key={item.startHour} slot={item} />)}</div>
          <div className="mt-6 space-y-2.5">
            <button type="button" onClick={() => navigate('/mpp-dashboard/venue-management')} className={`w-full ${PRIMARY}`}>Manage Another Venue</button>
            <button type="button" onClick={() => navigate('/mpp-dashboard')} className={`w-full ${OUTLINE}`}>Return to Admin Dashboard</button>
          </div>
        </div>
      );
    }

    const managed = slot || (managing && pickedHours.length > 0 ? { id: 'selected', kind: 'available', ranges: hoursToRanges(pickedHours) } : null);
    if (managed && !draft) {
      return (
        <SlotPanel
          key={`${day}-${managed.id}`}
          slot={managed}
          venueName={venueName}
          day={day}
          onBack={() => { setSlotId(null); setManaging(false); }}
          onReview={() => navigate('/mpp-dashboard/requests', { state: { bookingId: slot.booking.booking_id } })}
          onBlock={(choice) => setDialog({ type: 'block', day, ...choice })}
          onReopen={() => { setError(''); setDialog({ type: 'reopen', day, ranges: [{ startHour: slot.fullStart, endHour: slot.fullEnd }], blockId: slot.block.block_id }); }}
        />
      );
    }

    return (
      <div className="flex h-full flex-col">
        <h2 className="text-base font-bold text-[#1F1A1C]">{dayLabel(day)}</h2>
        <p className="mt-1 text-xs text-[#6B6468]">{draft ? 'Marked Unavailable – not saved yet' : 'Select one or more consecutive slots, or the whole day'}</p>

        {!ready && schedule.state !== 'error' && <p role="status" className="mt-6 text-sm text-[#6B6468]">Loading slots…</p>}
        {schedule.state === 'error' && (
          <div role="alert" className="mt-6 text-sm text-red-700">
            {schedule.message}{' '}
            <button type="button" className="cursor-pointer font-semibold underline" onClick={() => { setSchedule({ state: 'loading', month, bookings: [], blocks: [] }); refreshSchedule(); }}>Try again</button>
          </div>
        )}
        {ready && slots.length === 0 && <p className="mt-6 text-sm text-[#6B6468]">No slots left to manage on this date.</p>}

        {freeHours.length > 0 && !draft && (
          <div className="mt-3 flex items-center justify-between gap-3 rounded-lg bg-[#FAF8F9] px-2 py-2 text-xs">
            <label className="flex cursor-pointer items-center gap-2.5 font-semibold text-[#1F1A1C]">
              <input
                type="checkbox"
                checked={allPicked}
                onChange={() => setPicked(allPicked ? [] : freeHours)}
                className="h-4 w-4 cursor-pointer accent-[#7A1F3D]"
              />
              Whole day
            </label>
            <span className="text-[11px] text-[#6B6468]">{freeHours.length} available slot{freeHours.length === 1 ? '' : 's'}</span>
          </div>
        )}

        <div className="mt-3 max-h-[430px] space-y-2 overflow-y-auto pr-1">
          {slots.map((item) => {
            const isDraft = !!item.block?.isDraft;
            const firstDraft = isDraft && item.startHour === draft?.ranges[0].startHour;
            return (
              <SlotRow
                key={item.id}
                slot={item}
                selected={isDraft}
                picked={pickedHours.includes(item.startHour) && item.kind === 'available'}
                rowRef={firstDraft ? showRow : undefined}
                disabled={!!draft}
                onClick={() => {
                  setError('');
                  if (item.kind === 'available') setPicked(pickHour(pickedHours, item.startHour));
                  else setSlotId(item.id);
                }}
              />
            );
          })}
        </div>

        {draft ? (
          <>
            <p className="mt-4 text-[11px] text-[#6B6468]">{rangesLabel(draft.ranges)} will be unavailable for new booking requests. Save to apply.</p>
            {error && <p role="alert" className="mt-2 text-xs text-red-700">{error}</p>}
            <div className="mt-3 grid grid-cols-2 gap-3">
              <button type="button" onClick={saveDraft} disabled={saving} className="cursor-pointer rounded-lg bg-[#F2B705] px-4 py-2.5 text-[13px] font-semibold text-[#1F1A1C] hover:bg-yellow-500 disabled:cursor-not-allowed disabled:opacity-50">{saving ? 'Saving…' : 'Save Changes'}</button>
              <button type="button" disabled={saving} onClick={() => setDialog({ type: 'reopen', isDraft: true, day: draft.day, ranges: draft.ranges })} className={OUTLINE}>{draft.ranges.length > 1 ? 'Reopen Slots' : 'Reopen Slot'}</button>
            </div>
          </>
        ) : pickedHours.length > 0 ? (
          <>
            <p className="mt-4 text-[11px] text-[#6B6468]">Selected: {rangesLabel(hoursToRanges(pickedHours))}</p>
            <div className="mt-3 grid grid-cols-[2fr_1fr] gap-3">
              <button type="button" onClick={() => setManaging(true)} className={PRIMARY}>Continue</button>
              <button type="button" onClick={() => setPicked([])} className={OUTLINE}>Clear</button>
            </div>
          </>
        ) : ready && slots.length > 0 && <p className="mt-4 text-[11px] text-[#6B6468]">Booked slots are locked. Pending requests show a warning before any change.</p>}
      </div>
    );
  };

  return (
    <div className="flex min-h-screen bg-[#F6F4F5]">
      <MPPSidebar isMobileMenuOpen={isMobileMenuOpen} setIsMobileMenuOpen={setIsMobileMenuOpen} setIsProfileOpen={setIsProfileOpen} />

      <main className="min-w-0 flex-1 p-4 md:p-10">
        <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <button type="button" className="mt-1 cursor-pointer text-[#1F1A1C] md:hidden" aria-label="Open menu" onClick={() => setIsMobileMenuOpen(true)}>
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M4 6h16M4 12h16M4 18h16" /></svg>
            </button>
            <div>
              <h1 className="text-2xl font-bold text-[#1F1A1C] md:text-[28px]">Manage {venueName}</h1>
              <p className="mt-1 text-sm text-[#6B6468]">Venue Management › {venueName}</p>
            </div>
          </div>
          {saved ? (
            <p role="status" className="w-full rounded-lg bg-[#D4F1DC] px-4 py-3 text-[13px] font-semibold text-[#17703A] lg:w-[380px]"><span aria-hidden="true">✓ </span>Venue availability updated successfully.</p>
          ) : (
            <button type="button" onClick={() => leave('/mpp-dashboard/venue-management')} className="cursor-pointer py-2 text-[13px] font-semibold text-[#7A1F3D] hover:underline">← All Venues</button>
          )}
        </div>

        <div className="grid items-stretch gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
          <section aria-label="Venue calendar" className="rounded-xl border border-[#E3DEE0] bg-white p-4 md:p-6">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[#1F1A1C]">{monthLabel(month)}</h2>
              <div className="flex gap-1">
                <button type="button" aria-label="Previous month" disabled={!!draft || month <= today.slice(0, 7)} onClick={() => changeMonth(-1)} className="cursor-pointer rounded-md bg-[#E3DEE0] px-3 py-1 text-lg leading-none disabled:cursor-not-allowed disabled:opacity-40">‹</button>
                <button type="button" aria-label="Next month" disabled={!!draft} onClick={() => changeMonth(1)} className="cursor-pointer rounded-md bg-[#E3DEE0] px-3 py-1 text-lg leading-none disabled:cursor-not-allowed disabled:opacity-40">›</button>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-7 gap-1.5 text-center text-[11px] font-semibold text-[#6B6468]">
              {WEEKDAYS.map((name) => <span key={name}>{name}</span>)}
            </div>
            <div className="mt-2 grid grid-cols-7 gap-1.5">
              {monthDays(month).map((item) => {
                const kinds = ready ? dayKinds(item, schedule.bookings, blocks) : [];
                const selected = item === day;
                const outside = item.slice(0, 7) !== month;
                const past = item < today;
                const colors = [
                  selected && 'border-[#7A1F3D] bg-[#F7E8ED] font-bold text-[#1F1A1C]',
                  !selected && past && 'border-[#E8E5E6] bg-[#ECEAEB] text-[#B3ACAF]',
                  !selected && !past && `border-[#E3DEE0] ${outside ? 'bg-[#FAF8F9] text-[#6B6468]' : 'bg-white text-[#1F1A1C]'}`,
                  item === today && 'font-bold underline underline-offset-4',
                  past || draft ? 'cursor-not-allowed' : 'cursor-pointer hover:border-[#7A1F3D]',
                ].filter(Boolean).join(' ');
                return (
                  <button
                    key={item}
                    type="button"
                    disabled={past || !!draft}
                    aria-pressed={selected}
                    aria-current={item === today ? 'date' : undefined}
                    aria-label={[dayLabel(item), ...kinds.map((kind) => KINDS[kind].label)].join(', ')}
                    onClick={() => chooseDay(item)}
                    className={`flex h-14 flex-col justify-between rounded-lg border p-1.5 text-left text-xs md:h-16 md:p-2 ${colors}`}
                  >
                    {Number(item.slice(8))}
                    <span className={`flex gap-1 ${past ? 'opacity-40' : ''}`}>{kinds.map((kind) => <span key={kind} className={`h-1.5 w-1.5 rounded-full ${KINDS[kind].dot}`} />)}</span>
                  </button>
                );
              })}
            </div>

            <div className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-xs text-[#6B6468]">
              {[['Booked', KINDS.booked.dot], ['Pending', KINDS.pending.dot], ['Blocked / unavailable', KINDS.blocked.dot], ['Selected date', 'bg-[#7A1F3D]']].map(([label, dot]) => (
                <span key={label} className="flex items-center gap-1.5"><span className={`h-2 w-2 rounded-full ${dot}`} />{label}</span>
              ))}
            </div>
          </section>

          <section aria-label="Time slots" className="rounded-xl border border-[#E3DEE0] bg-white p-4 md:p-6">{renderPanel()}</section>
        </div>
      </main>

      {dialog?.type === 'block' && (
        <BlockDialog
          summary={summary(dialog)}
          onCancel={() => setDialog(null)}
          onConfirm={(reason) => {
            setDraft({ day: dialog.day, ranges: dialog.ranges, allowPending: dialog.allowPending, reason });
            setPicked([]);
            setManaging(false);
            setDialog(null);
            setSlotId(null);
            setError('');
          }}
        />
      )}
      {dialog?.type === 'reopen' && (
        <ReopenDialog summary={summary(dialog)} saving={saving} error={dialog.isDraft ? '' : error} onCancel={() => { if (!saving) { setDialog(null); if (!dialog.isDraft) setError(''); } }} onConfirm={confirmReopen} />
      )}
      <ProfileModal isOpen={isProfileOpen} onClose={() => setIsProfileOpen(false)} />
    </div>
  );
}
