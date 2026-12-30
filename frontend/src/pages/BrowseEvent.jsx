import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import TopNavbar from '../components/TopNavbar';
import ProfileModal from '../components/ProfileModal';
import FloatingChatButton from '../components/FloatingChatButton';
import { supabase } from '../supabaseClient';

const DATE_FMT = new Intl.DateTimeFormat('en-MY', {
  day: 'numeric', month: 'short', year: 'numeric',
  timeZone: 'Asia/Kuala_Lumpur',
});
const TIME_FMT = new Intl.DateTimeFormat('en-MY', {
  hour: 'numeric', minute: '2-digit', hour12: true,
  timeZone: 'Asia/Kuala_Lumpur',
});

const ALLOWED_CATEGORIES = [
  'Leadership', 'Award', 'Career', 'Academic', 'Volunteer',
  'Cultural', 'Sustainability', 'Entrepreneurship', 'Sport', 'Donation', 'Innovation',
];

function todayMY() {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kuala_Lumpur',
    year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date());
  const v = Object.fromEntries(parts.filter(p => p.type !== 'literal').map(p => [p.type, p.value]));
  return `${v.year}-${v.month}-${v.day}`;
}

function isRegistrationOpen(event) {
  if (!event) return false;
  if (event.activity_status === 'Cancelled') return false;
  if (!event.registration_link) return false;
  const start = new Date(`${event.event_date}T${event.start_time}`);
  if (Number.isNaN(start.getTime())) return false;
  if (start <= new Date()) return false;
  if (event.registration_close_date && todayMY() > event.registration_close_date) {
    return false;
  }
  return true;
}

function computeEventStatus(event) {
  if (event.activity_status === 'Cancelled') return 'Cancelled';
  const now = new Date();
  const start = new Date(`${event.event_date}T${event.start_time}`);
  const end = new Date(`${event.end_date}T${event.end_time}`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return event.activity_status || 'Upcoming';
  }
  if (now < start) return 'Upcoming';
  if (now >= start && now <= end) return 'Ongoing';
  return 'Past';
}

const STATUS_TABS = [
  { value: 'all',      label: 'All' },
  { value: 'Ongoing',  label: 'Ongoing' },
  { value: 'Upcoming', label: 'Upcoming' },
];

const STATUS_BADGE = {
  Upcoming:  { bg: '#DCE8FF', text: '#1F4FA3' },
  Ongoing:   { bg: '#FFF3CD', text: '#8A6D00' },
  Past:      { bg: '#E5E5E5', text: '#555555' },
  Cancelled: { bg: '#FFE5E5', text: '#D32F2F' },
};

export default function BrowseEvent() {
  const navigate = useNavigate();
  const [role, setRole] = useState('student');
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [statusTab, setStatusTab] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user || cancelled) return;
      const { data: profile } = await supabase
        .from('profiles')
        .select('role')
        .eq('profile_id', user.id)
        .maybeSingle();
      if (!cancelled && profile?.role) setRole(profile.role);
    })();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setError('');
      try {
        const { data, error: qErr } = await supabase
          .from('events')
          .select(`
            event_id,
            event_name,
            event_date,
            end_date,
            start_time,
            end_time,
            location,
            poster_url,
            registration_link,
            registration_close_date,
            activity_status,
            category,
            description,
            clubs ( club_name )
          `)
          .neq('activity_status', 'Cancelled')
          .order('event_date', { ascending: true });

        if (qErr) throw qErr;
        if (!cancelled) setEvents(data || []);
      } catch (err) {
        if (!cancelled) setError(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => { cancelled = true; };
  }, []);

  const liveEvents = useMemo(() => {
    return events.filter((e) => {
      const st = computeEventStatus(e);
      return st === 'Ongoing' || st === 'Upcoming';
    });
  }, [events]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return liveEvents.filter((e) => {
      if (statusTab !== 'all') {
        const st = computeEventStatus(e);
        if (st !== statusTab) return false;
      }
      if (categoryFilter !== 'all' && (e.category || '').trim() !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      return (
        (e.event_name || '').toLowerCase().includes(q) ||
        (e.clubs?.club_name || '').toLowerCase().includes(q) ||
        (e.location || '').toLowerCase().includes(q) ||
        (e.category || '').toLowerCase().includes(q)
      );
    });
  }, [liveEvents, search, statusTab, categoryFilter]);

  const statusCounts = useMemo(() => {
    const counts = { all: liveEvents.length, Ongoing: 0, Upcoming: 0 };
    for (const e of liveEvents) {
      const st = computeEventStatus(e);
      if (counts[st] != null) counts[st] += 1;
    }
    return counts;
  }, [liveEvents]);

  return (
    <div className="min-h-screen bg-[#F6F4F5] flex flex-col">
      <TopNavbar role={role} onProfileOpen={setIsProfileOpen} />

      <main className="max-w-7xl mx-auto w-full px-4 md:px-8 py-8 flex-grow">
        <div className="mb-6">
          <h1 className="text-[#1F1A1C] text-2xl md:text-[28px] font-bold">Campus Events</h1>
          <p className="text-[#6B6468] text-sm">Browse upcoming and ongoing club &amp; society events</p>
        </div>

        <div className="mb-4 flex flex-wrap items-center gap-3">
          <div className="relative flex-1 max-w-md">
            <svg
              width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#6B6468" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
            >
              <circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search events, clubs, or venues…"
              className="h-10 w-full rounded-lg border border-[#E3DEE0] bg-white pl-9 pr-3 text-sm outline-none focus:border-[#7A1F3D]"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="h-10 cursor-pointer rounded-lg border border-[#E3DEE0] bg-white px-3 text-sm text-[#1F1A1C] outline-none focus:border-[#7A1F3D]"
          >
            <option value="all">All categories</option>
            {ALLOWED_CATEGORIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>

        <div className="mb-6 flex flex-wrap gap-2">
          {STATUS_TABS.map((tab) => {
            const count = statusCounts[tab.value] ?? 0;
            const active = statusTab === tab.value;
            return (
              <button
                key={tab.value}
                type="button"
                onClick={() => setStatusTab(tab.value)}
                className={`cursor-pointer rounded-full px-4 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-[#7A1F3D] text-white'
                    : 'bg-white text-[#6B6468] border border-[#E3DEE0] hover:bg-[#FAF3F6]'
                }`}
              >
                {tab.label}
                <span
                  className={`ml-1.5 inline-block rounded-full px-1.5 py-0.5 text-[10px] ${
                    active ? 'bg-white/20 text-white' : 'bg-[#F3EEF0] text-[#6B6468]'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {loading && <p className="text-sm text-[#6B6468]">Loading events…</p>}

        {!loading && error && (
          <div className="rounded-xl border border-red-200 bg-white p-5 text-sm text-red-700">
            {error}
          </div>
        )}

        {!loading && !error && filtered.length === 0 && (
          <div className="rounded-xl border border-[#E3DEE0] bg-white p-10 text-center text-sm text-[#6B6468]">
            {statusTab === 'all' && categoryFilter === 'all' && !search.trim()
              ? 'No upcoming or ongoing events.'
              : 'No events match your filters.'}
          </div>
        )}

        {!loading && !error && filtered.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 items-stretch">
            {filtered.map((event) => {
              const hasLink = !!event.registration_link;
              const open = isRegistrationOpen(event);
              const status = computeEventStatus(event);
              const statusStyle = STATUS_BADGE[status] || STATUS_BADGE.Upcoming;
              const dateLabel = DATE_FMT.format(new Date(`${event.event_date}T${event.start_time}`));
              const timeLabel = TIME_FMT.format(new Date(`${event.event_date}T${event.start_time}`));

              return (
                <article
                  key={event.event_id}
                  className="relative flex h-full flex-col overflow-hidden rounded-xl border border-[#E3DEE0] bg-white"
                >
                  {/* Status badge — top-left over the poster */}
                  <span
                    className="absolute left-2 top-2 z-10 rounded-full px-2.5 py-1 text-[10px] font-semibold shadow-sm"
                    style={{ backgroundColor: statusStyle.bg, color: statusStyle.text }}
                  >
                    {status}
                  </span>

                  {/* Poster */}
                  <div className="h-[150px] w-full shrink-0 bg-[#E9DDE1]">
                    {event.poster_url ? (
                      <img
                        src={event.poster_url}
                        alt={event.event_name}
                        className="h-full w-full object-cover"
                        onError={(e) => { e.currentTarget.style.display = 'none'; }}
                      />
                    ) : null}
                  </div>

                  {/* Content */}
                  <div className="flex flex-1 flex-col p-4">
                    <h2 className="text-base font-bold text-[#1F1A1C] line-clamp-2 min-h-[44px]">
                      {event.event_name}
                    </h2>

                    <p className="mt-1 text-[13px] text-[#6B6468] line-clamp-1">
                      {event.clubs?.club_name || 'Club / Society'}
                    </p>

                    <p className="mt-1 text-xs text-[#6B6468] line-clamp-1">
                      {dateLabel} · {timeLabel} · {event.location || 'TBA'}
                    </p>

                    <p className="mt-1 text-[11px] font-semibold text-[#7A1F3D] line-clamp-1 min-h-[16px]">
                      {event.category || '\u00A0'}
                    </p>

                    <p className="mt-2 text-xs text-[#6B6468] line-clamp-2 min-h-[32px]">
                      {event.description || '\u00A0'}
                    </p>

                    {/* Registration badge — reserved area */}
                    <div className="mt-3 min-h-[28px]">
                      {hasLink ? (
                        <span
                          className={`inline-block rounded-lg px-3 py-1.5 text-xs font-semibold ${
                            open
                              ? 'bg-[#D4F1DC] text-[#17703A]'
                              : 'bg-[#E5E5E5] text-[#555]'
                          }`}
                        >
                          {open ? 'Registration Open' : 'Registration Closed'}
                        </span>
                      ) : null}
                    </div>

                    {/* Button — mt-auto pins to bottom, pt-4 guarantees gap */}
                    <div className="mt-auto pt-4">
                      <button
                        type="button"
                        onClick={() => navigate(`/browse-event/${event.event_id}`)}
                        className="w-full cursor-pointer rounded-lg bg-[#7A1F3D] py-3 text-[13px] font-semibold text-white hover:bg-[#5c162d] transition-colors"
                      >
                        View Details
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>

      <FloatingChatButton />
      <ProfileModal isOpen={isProfileOpen} onClose={() => setIsProfileOpen(false)} />
    </div>
  );
}