import { useEffect, useRef, useState } from 'react';
import MPPSidebar from '../components/MPPSidebar';
import ProfileModal from '../components/ProfileModal';
import { supabase } from '../supabaseClient';

const API = import.meta.env.VITE_API_URL || 'https://subook.onrender.com';

const OPENING_HOUR = 8;
const CLOSING_HOUR = 24;
const HOURS = Array.from({ length: CLOSING_HOUR - OPENING_HOUR + 1 }, (_, i) => OPENING_HOUR + i);

const OPERATING_HOURS_PER_DAY = CLOSING_HOUR - OPENING_HOUR;
const STATUS_WINDOW_DAYS = 7;
const HOUR_MS = 3600000;

const photoByVenue = {
  'dance studio': 'Dance Studio.png',
  'seminar hall': 'Seminar Hall.png',
  'small meeting room': 'Small Meeting Room.png',
  'union parliament committee': 'Union Parliament Committee.png',
  'common meeting room': 'Common Meeting Room.png',
  'activity hall': 'Activity Hall.png',
  'open space': 'Open Space.png',
};

const VENUE_STATUS_STYLE = {
  Available:          { bg: '#D4F1DC', text: '#17703A' },
  'Partially closed': { bg: '#FFF3CD', text: '#8A6D00' },
  Closed:             { bg: '#E5E5E5', text: '#555555' },
};

const DATE_FMT = new Intl.DateTimeFormat('en-MY', {
  day: 'numeric', month: 'short', year: 'numeric',
  timeZone: 'Asia/Kuala_Lumpur',
});
const TIME_FMT = new Intl.DateTimeFormat('en-MY', {
  hour: 'numeric', minute: '2-digit', hour12: true,
  timeZone: 'Asia/Kuala_Lumpur',
});

const fmtDateTime = (d) =>
  d ? `${DATE_FMT.format(new Date(d))}, ${TIME_FMT.format(new Date(d))}` : '—';

const formatHour = (h) => {
  const n = h % 24;
  const period = n >= 12 ? 'PM' : 'AM';
  return `${n % 12 || 12}:00 ${period}`;
};

async function adminHeaders() {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.access_token) throw new Error('Session expired. Please sign in again.');
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${session.access_token}`,
  };
}

function nextHourBoundary() {
  const d = new Date();
  d.setMinutes(0, 0, 0);
  d.setHours(d.getHours() + 1);
  return d;
}

function blockedHoursInRange(blocks, rangeStart, rangeEnd) {
  return blocks.reduce((sum, blk) => {
    const s = Math.max(new Date(blk.start_time).getTime(), rangeStart.getTime());
    const e = Math.min(new Date(blk.end_time).getTime(), rangeEnd.getTime());
    return e > s ? sum + (e - s) / HOUR_MS : sum;
  }, 0);
}

function computeVenueStatus(venue, blocks) {
  if (venue?.venue_status !== 'available') return 'Closed';

  const start = nextHourBoundary();
  const end = new Date(start.getTime() + STATUS_WINDOW_DAYS * 24 * HOUR_MS);
  const totalHours = STATUS_WINDOW_DAYS * OPERATING_HOURS_PER_DAY;
  const blocked = blockedHoursInRange(blocks || [], start, end);

  if (blocked === 0) return 'Available';
  if (blocked >= totalHours) return 'Closed';
  return 'Partially closed';
}

export default function M14VenueManagement() {
  const [venues, setVenues] = useState([]);
  const [upcomingByVenue, setUpcomingByVenue] = useState({});
  const [openBlocksByVenue, setOpenBlocksByVenue] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [selectedVenue, setSelectedVenue] = useState(null);
  const [toast, setToast] = useState(null);

  // Refs so the realtime callback always sees the latest values without
  // re-subscribing on every state change.
  const selectedVenueRef = useRef(null);
  useEffect(() => { selectedVenueRef.current = selectedVenue; }, [selectedVenue]);

  const showToast = (message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3000);
  };

  // ── Loaders (split so realtime can refresh one slice at a time) ──
  const loadVenues = async () => {
    const venuesRes = await fetch(`${API}/api/venues`);
    const venuesBody = await venuesRes.json();
    if (!venuesRes.ok) throw new Error(venuesBody.error || 'Unable to load venues');
    setVenues(venuesBody.data || []);
  };

  const loadUpcomingBookings = async () => {
    const nowIso = new Date().toISOString();
    const { data: upcoming, error: upErr } = await supabase
      .from('bookings')
      .select('booking_id, venue_id, start_time, end_time, status, booking_ref')
      .eq('status', 'confirmed')
      .gt('end_time', nowIso);
    if (upErr) throw upErr;

    const grouped = {};
    for (const b of upcoming || []) {
      if (!grouped[b.venue_id]) grouped[b.venue_id] = [];
      grouped[b.venue_id].push(b);
    }
    setUpcomingByVenue(grouped);
  };

  const loadOpenBlocks = async () => {
    const headers = await adminHeaders();
    const blocksRes = await fetch(`${API}/api/venue-blocks`, { headers });
    const blocksBody = await blocksRes.json();
    if (!blocksRes.ok) throw new Error(blocksBody.error || 'Unable to load blocked slots');

    const blocksGrouped = {};
    for (const blk of blocksBody.blocks || []) {
      if (!blocksGrouped[blk.venue_id]) blocksGrouped[blk.venue_id] = [];
      blocksGrouped[blk.venue_id].push(blk);
    }
    setOpenBlocksByVenue(blocksGrouped);
  };

  const loadAll = async () => {
    setLoading(true);
    setError('');
    try {
      await Promise.all([
        loadVenues(),
        loadUpcomingBookings(),
        loadOpenBlocks(),
      ]);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadAll(); }, []);

  // ── Realtime subscriptions ───────────────────────────────────────
  useEffect(() => {
    let bookingsChannel = null;
    let blocksChannel = null;
    let venuesChannel = null;
    let cancelled = false;

    (async () => {
      // 1. bookings — new / updated / deleted bookings
      bookingsChannel = supabase
        .channel(`vm-bookings-${Math.random().toString(36).slice(2)}`)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'bookings' },
          async () => {
            if (cancelled) return;
            try {
              await loadUpcomingBookings();
            } catch (err) {
              console.error('Realtime bookings refresh failed:', err);
            }
          }
        )
        .subscribe();

      // 2. venue_blocks — blocks created, reopened, or deleted
      //    (Express uses the service role, so the change event arrives
      //    with the table payload; no RLS needed for Realtime itself.)
      blocksChannel = supabase
        .channel(`vm-blocks-${Math.random().toString(36).slice(2)}`)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'venue_blocks' },
          async () => {
            if (cancelled) return;
            try {
              await loadOpenBlocks();
            } catch (err) {
              console.error('Realtime blocks refresh failed:', err);
            }
          }
        )
        .subscribe();

      // 3. venues — if an admin flips venue_status, the badge updates
      venuesChannel = supabase
        .channel(`vm-venues-${Math.random().toString(36).slice(2)}`)
        .on(
          'postgres_changes',
          { event: 'UPDATE', schema: 'public', table: 'venues' },
          async () => {
            if (cancelled) return;
            try {
              await loadVenues();
            } catch (err) {
              console.error('Realtime venues refresh failed:', err);
            }
          }
        )
        .subscribe();
    })();

    return () => {
      cancelled = true;
      if (bookingsChannel) supabase.removeChannel(bookingsChannel);
      if (blocksChannel) supabase.removeChannel(blocksChannel);
      if (venuesChannel) supabase.removeChannel(venuesChannel);
    };
  }, []);

  const closeSlot = async (venueId, date, startHour, endHour, reason) => {
    const headers = await adminHeaders();
    const res = await fetch(`${API}/api/venue-blocks`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ venueId, date, startHour, endHour, reason }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (body.conflicts?.length) {
        const refs = body.conflicts.map((c) => c.booking_ref || c.booking_id).join(', ');
        throw new Error(`${body.error} Conflicting bookings: ${refs}`);
      }
      throw new Error(body.error || 'Unable to block this slot');
    }
    return body.block;
  };

  const reopenBlock = async (blockId) => {
    const headers = await adminHeaders();
    const res = await fetch(`${API}/api/venue-blocks/${blockId}/reopen`, {
      method: 'POST',
      headers,
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error || 'Unable to reopen this slot');
  };

  if (loading) {
    return (
      <div className="flex min-h-screen bg-[#F6F4F5]">
        <MPPSidebar
          isMobileMenuOpen={isMobileMenuOpen}
          setIsMobileMenuOpen={setIsMobileMenuOpen}
          setIsProfileOpen={setIsProfileOpen}
        />
        <main className="min-w-0 flex-1 p-4 md:p-10">
          <p className="text-[#6B6468]">Loading venues…</p>
        </main>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-[#F6F4F5]">
      <MPPSidebar
        isMobileMenuOpen={isMobileMenuOpen}
        setIsMobileMenuOpen={setIsMobileMenuOpen}
        setIsProfileOpen={setIsProfileOpen}
      />

      <main className="min-w-0 flex-1 p-4 md:p-10">
        <div className="mb-6">
          <h1 className="text-2xl md:text-[28px] font-bold text-[#1F1A1C]">Venue Management</h1>
          <p className="mt-1 text-sm text-[#6B6468]">Manage availability for the SUB venues</p>
        </div>

        {error && (
          <div className="mb-4 rounded-xl border border-red-200 bg-white p-4 text-sm text-red-700">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {venues.map((venue) => {
            const blocks = openBlocksByVenue[venue.venue_id] || [];
            const status = computeVenueStatus(venue, blocks);
            const style = VENUE_STATUS_STYLE[status] || VENUE_STATUS_STYLE.Available;
            const upcomingCount = (upcomingByVenue[venue.venue_id] || []).length;
            const photo = photoByVenue[String(venue.venue_name || '').toLowerCase().trim()];

            return (
              <div
                key={venue.venue_id}
                className="flex flex-col overflow-hidden rounded-xl border border-[#E3DEE0] bg-white"
              >
                {/* Image header */}
                <div className="h-[100px] shrink-0 bg-[#E9DDE1]">
                  {photo && (
                    <img
                      src={`/venue-images/${photo}`}
                      alt={venue.venue_name}
                      className="h-full w-full object-cover"
                      onError={(event) => { event.currentTarget.style.display = 'none'; }}
                    />
                  )}
                </div>

                <div className="flex flex-1 flex-col p-5">
                  <h2 className="truncate text-[15px] font-bold text-[#1F1A1C]" title={venue.venue_name}>
                    {venue.venue_name}
                  </h2>

                  <span
                    className="mt-3 inline-flex w-fit rounded-full px-3 py-1 text-xs font-semibold"
                    style={{ backgroundColor: style.bg, color: style.text }}
                    title={`Based on the next ${STATUS_WINDOW_DAYS} days`}
                  >
                    {status}
                  </span>

                  <p className="mt-4 text-xs text-[#6B6468]">
                    Upcoming confirmed bookings: {upcomingCount}
                  </p>

                  {blocks.length > 0 && (
                    <p className="mt-1 text-[11px] text-[#6B6468]">
                      {blocks.length} blocked slot{blocks.length === 1 ? '' : 's'}
                    </p>
                  )}

                  {/* Pinned to bottom with a guaranteed gap above */}
                  <div className="mt-auto pt-5">
                    <button
                      type="button"
                      onClick={() => setSelectedVenue(venue)}
                      className="w-full cursor-pointer rounded-lg bg-[#7A1F3D] py-2.5 text-[13px] font-semibold text-white hover:bg-[#651830]"
                    >
                      Manage
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {venues.length === 0 && !error && (
          <div className="rounded-xl border border-[#E3DEE0] bg-white p-10 text-center text-sm text-[#6B6468]">
            No venues found.
          </div>
        )}
      </main>

      {selectedVenue && (
        <VenueManageModal
          venue={selectedVenue}
          upcomingBookings={upcomingByVenue[selectedVenue.venue_id] || []}
          blocks={openBlocksByVenue[selectedVenue.venue_id] || []}
          onClose={() => setSelectedVenue(null)}
          onCloseSlot={async (date, startHour, endHour, reason) => {
            try {
              await closeSlot(selectedVenue.venue_id, date, startHour, endHour, reason);
              showToast('Slot blocked.');
              await loadOpenBlocks();
            } catch (err) {
              showToast(err.message, 'error');
            }
          }}
          onReopenBlock={async (blockId) => {
            try {
              await reopenBlock(blockId);
              showToast('Slot reopened.');
              await loadOpenBlocks();
            } catch (err) {
              showToast(err.message, 'error');
            }
          }}
        />
      )}

      <ProfileModal isOpen={isProfileOpen} onClose={() => setIsProfileOpen(false)} />

      {toast && (
        <div
          className={`fixed right-6 top-6 z-[200] flex items-center gap-3 rounded-lg border px-5 py-3 shadow-lg ${
            toast.type === 'success'
              ? 'border-[#17703A] bg-[#E6F4EA] text-[#17703A]'
              : 'border-[#A12632] bg-[#FEF2F2] text-[#A12632]'
          }`}
          role="status"
          aria-live="polite"
        >
          <span className="text-lg">{toast.type === 'success' ? '✔' : '✖'}</span>
          <span className="text-sm font-semibold">{toast.message}</span>
        </div>
      )}
    </div>
  );
}

/* ── Venue Manage Modal ──────────────────────────────────────────── */
function VenueManageModal({
  venue,
  upcomingBookings,
  blocks,
  onClose,
  onCloseSlot,
  onReopenBlock,
}) {
  const todayMY = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kuala_Lumpur',
    year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date());

  const [date, setDate] = useState(todayMY);
  const [startHour, setStartHour] = useState(OPENING_HOUR);
  const [endHour, setEndHour] = useState(OPENING_HOUR + 1);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const handleCloseSlot = async () => {
    if (!date) { alert('Choose a date.'); return; }
    if (startHour >= endHour) { alert('End hour must be after start hour.'); return; }
    if (!reason.trim()) { alert('Enter a reason.'); return; }

    setBusy(true);
    try {
      await onCloseSlot(date, startHour, endHour, reason.trim());
      setReason('');
    } finally {
      setBusy(false);
    }
  };

  const handleReopen = async (blockId) => {
    setBusy(true);
    try {
      await onReopenBlock(blockId);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      onClick={onClose}
      onKeyDown={(e) => e.key === 'Escape' && onClose()}
      tabIndex={-1}
    >
      <div
        className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <div className="sticky top-0 flex items-start justify-between border-b border-[#E3DEE0] bg-[#FAF9FA] p-5">
          <div>
            <h2 className="text-lg font-bold text-[#1F1A1C]">{venue.venue_name}</h2>
            <p className="mt-1 text-xs text-[#6B6468]">
              Upcoming confirmed: {upcomingBookings.length} · Open blocks: {blocks.length}
            </p>
          </div>
          <button
            onClick={onClose}
            className="cursor-pointer rounded-full p-1 text-[#6B6468] hover:bg-white hover:text-[#A12632]"
            aria-label="Close"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        <div className="space-y-6 p-5">
          <section>
            <h3 className="mb-2 text-sm font-bold text-[#1F1A1C]">Upcoming confirmed bookings</h3>
            {upcomingBookings.length === 0 ? (
              <p className="text-xs italic text-[#6B6468]">None.</p>
            ) : (
              <ul className="space-y-1.5">
                {upcomingBookings.map((b) => (
                  <li
                    key={b.booking_id}
                    className="rounded-lg border border-[#E3DEE0] bg-[#FAF9FA] px-3 py-2 text-xs text-[#344256]"
                  >
                    <span className="font-mono font-semibold">{b.booking_ref || '—'}</span>
                    <span className="ml-2 text-[#6B6468]">
                      {fmtDateTime(b.start_time)} – {fmtDateTime(b.end_time)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section>
            <h3 className="mb-2 text-sm font-bold text-[#1F1A1C]">Block a slot</h3>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <label className="block">
                <span className="text-[11px] font-semibold text-[#6B6468]">Date</span>
                <input
                  type="date"
                  value={date}
                  min={todayMY}
                  onChange={(e) => setDate(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#E3DEE0] px-3 py-2 text-sm outline-none focus:border-[#7A1F3D]"
                />
              </label>
              <label className="block">
                <span className="text-[11px] font-semibold text-[#6B6468]">From</span>
                <select
                  value={startHour}
                  onChange={(e) => setStartHour(Number(e.target.value))}
                  className="mt-1 w-full cursor-pointer rounded-lg border border-[#E3DEE0] bg-white px-3 py-2 text-sm outline-none focus:border-[#7A1F3D]"
                >
                  {HOURS.slice(0, -1).map((h) => (
                    <option key={h} value={h}>{formatHour(h)}</option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="text-[11px] font-semibold text-[#6B6468]">To</span>
                <select
                  value={endHour}
                  onChange={(e) => setEndHour(Number(e.target.value))}
                  className="mt-1 w-full cursor-pointer rounded-lg border border-[#E3DEE0] bg-white px-3 py-2 text-sm outline-none focus:border-[#7A1F3D]"
                >
                  {HOURS.slice(1).map((h) => (
                    <option key={h} value={h}>{formatHour(h)}</option>
                  ))}
                </select>
              </label>
            </div>

            <label className="mt-3 block">
              <span className="text-[11px] font-semibold text-[#6B6468]">Reason</span>
              <input
                type="text"
                value={reason}
                maxLength={500}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g. Maintenance"
                className="mt-1 w-full rounded-lg border border-[#E3DEE0] px-3 py-2 text-sm outline-none focus:border-[#7A1F3D]"
              />
            </label>

            <button
              type="button"
              onClick={handleCloseSlot}
              disabled={busy}
              className="mt-3 cursor-pointer rounded-lg bg-[#A12632] px-4 py-2 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-50"
            >
              {busy ? 'Saving…' : 'Block slot'}
            </button>
          </section>

          <section>
            <h3 className="mb-2 text-sm font-bold text-[#1F1A1C]">Currently blocked slots</h3>
            {blocks.length === 0 ? (
              <p className="text-xs italic text-[#6B6468]">No open blocks.</p>
            ) : (
              <ul className="space-y-2">
                {blocks.map((blk) => (
                  <li
                    key={blk.block_id}
                    className="flex items-center justify-between gap-3 rounded-lg border border-[#E3DEE0] bg-[#FAF9FA] px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-[#344256]">
                        {fmtDateTime(blk.start_time)} – {fmtDateTime(blk.end_time)}
                      </p>
                      {blk.reason && (
                        <p className="truncate text-[#6B6468]">{blk.reason}</p>
                      )}
                      {blk.profiles?.full_name && (
                        <p className="mt-0.5 text-[10px] text-[#6B6468]">
                          Blocked by {blk.profiles.full_name}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleReopen(blk.block_id)}
                      disabled={busy}
                      className="shrink-0 cursor-pointer rounded-lg bg-[#17703A] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-green-800 disabled:opacity-50"
                    >
                      Reopen
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <div className="sticky bottom-0 flex justify-end border-t border-[#E3DEE0] bg-white p-4">
          <button
            onClick={onClose}
            className="cursor-pointer rounded-lg border border-[#E3DEE0] bg-white px-5 py-2 text-sm font-semibold text-[#1F1A1C] hover:bg-gray-50"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}