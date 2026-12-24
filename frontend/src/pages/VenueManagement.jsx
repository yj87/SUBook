import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import MPPSidebar from '../components/MPPSidebar';
import ProfileModal from '../components/ProfileModal';
import { supabase } from '../supabaseClient';

const API = import.meta.env.VITE_API_URL || 'https://subook.onrender.com';

const OPENING_HOUR = 8;
const CLOSING_HOUR = 24;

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
  const navigate = useNavigate();
  const [venues, setVenues] = useState([]);
  const [upcomingByVenue, setUpcomingByVenue] = useState({});
  const [openBlocksByVenue, setOpenBlocksByVenue] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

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
                      onClick={() => navigate(`/mpp-dashboard/venue-management/${venue.venue_id}`)}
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

      <ProfileModal isOpen={isProfileOpen} onClose={() => setIsProfileOpen(false)} />

    </div>
  );
}
