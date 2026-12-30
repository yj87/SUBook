import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../supabaseClient';
import ProfileModal from '../components/ProfileModal';
import TopNavbar from '../components/TopNavbar';
import FloatingChatButton from '../components/FloatingChatButton';
import utmGateImage from '../assets/utm-gate.jpg';

const API = 'https://subook.onrender.com';

// ── Utilities ─────────────────────────────────────────────────────
const DATE_FMT = new Intl.DateTimeFormat('en-MY', {
  day: 'numeric', month: 'short', year: 'numeric',
  timeZone: 'Asia/Kuala_Lumpur',
});
const TIME_FMT = new Intl.DateTimeFormat('en-MY', {
  hour: 'numeric', minute: '2-digit', hour12: true,
  timeZone: 'Asia/Kuala_Lumpur',
});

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

const STATUS_BADGE = {
  Upcoming: { bg: '#DCE8FF', text: '#1F4FA3' },
  Ongoing:  { bg: '#FFF3CD', text: '#8A6D00' },
  Past:     { bg: '#E5E5E5', text: '#555555' },
  Cancelled:{ bg: '#FFE5E5', text: '#D32F2F' },
};

// ── EventCard (inline) ────────────────────────────────────────────
function EventCard({ event }) {
  const navigate = useNavigate();
  const status = event.computed_status || computeEventStatus(event);
  const badge = STATUS_BADGE[status] || STATUS_BADGE.Upcoming;

  const dateLabel = DATE_FMT.format(new Date(`${event.event_date}T${event.start_time}`));
  const timeLabel = TIME_FMT.format(new Date(`${event.event_date}T${event.start_time}`));
  const clubName = event.clubs?.club_name || event.club_name || 'Club / Society';

  const openDetails = () => navigate(`/browse-event/${event.event_id}`);

  return (
    <article
      onClick={openDetails}
      className="relative flex flex-col overflow-hidden rounded-xl border border-[#E3DEE0] bg-white cursor-pointer transition-shadow hover:shadow-md"
    >
      <span
        className="absolute left-2 top-2 z-10 rounded-full px-2.5 py-1 text-[10px] font-semibold shadow-sm"
        style={{ backgroundColor: badge.bg, color: badge.text }}
      >
        {status}
      </span>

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

      <div className="flex flex-1 flex-col p-4">
        <h2 className="text-base font-bold text-[#1F1A1C] line-clamp-2 min-h-[44px]">
          {event.event_name}
        </h2>

        <p className="mt-1 text-[13px] text-[#6B6468] line-clamp-1">
          {clubName}
        </p>

        <p className="mt-1 text-xs text-[#6B6468] line-clamp-1">
          {dateLabel} · {timeLabel} · {event.location || 'TBA'}
        </p>

        <div className="mt-auto pt-4">
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); openDetails(); }}
            className="w-full cursor-pointer rounded-lg bg-[#7A1F3D] py-3 text-[13px] font-semibold text-white hover:bg-[#5c162d] transition-colors"
          >
            View Details
          </button>
        </div>
      </div>
    </article>
  );
}

// ── StudentDashboard ──────────────────────────────────────────────
export default function StudentDashboard() {
  const navigate = useNavigate();
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [isProfileOpen, setIsProfileOpen] = useState(false);

  useEffect(() => {
    fetch(`${API}/`).catch(() => {});
  }, []);

  useEffect(() => {
    const fetchEvents = async () => {
      const { data, error } = await supabase
        .from('events')
        .select(`
          *,
          clubs ( club_name )
        `)
        .neq('activity_status', 'Cancelled')
        .order('event_date', { ascending: true });

      if (!error) setEvents(data || []);
      setLoading(false);
    };
    fetchEvents();
  }, []);

  // Only upcoming & ongoing events (past excluded)
  const upcomingAndOngoing = events
    .map((event) => ({ ...event, computed_status: computeEventStatus(event) }))
    .filter((event) => event.computed_status === 'Upcoming' || event.computed_status === 'Ongoing');

  // Show at most 3 events on the dashboard — the rest are on /browse-event
  const featuredEvents = upcomingAndOngoing.slice(0, 3);

  return (
    <div className="min-h-screen bg-[#F6F4F5] flex flex-col">
      <TopNavbar role="student" onProfileOpen={setIsProfileOpen} />

      {/* Hero banner */}
      <div className="relative bg-[#7A1F3D] w-full py-16 px-8 overflow-hidden">
        <div className="absolute inset-y-0 right-0 w-4/5 pointer-events-none hidden md:block">
          <img
            src={utmGateImage}
            alt="UTM gate"
            className="h-full w-full object-cover object-[center_30%] opacity-90"
            style={{
              WebkitMaskImage:
                'linear-gradient(to right, transparent 0%, rgba(0,0,0,0.25) 15%, rgba(0,0,0,0.65) 35%, rgba(0,0,0,0.95) 55%, black 70%, black 100%)',
              maskImage:
                'linear-gradient(to right, transparent 0%, rgba(0,0,0,0.25) 15%, rgba(0,0,0,0.65) 35%, rgba(0,0,0,0.95) 55%, black 70%, black 100%)',
            }}
          />

          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(to right, rgba(122,31,61,0.85) 0%, rgba(122,31,61,0.65) 15%, rgba(122,31,61,0.45) 32%, rgba(122,31,61,0.28) 50%, rgba(122,31,61,0.14) 70%, rgba(122,31,61,0.05) 88%, transparent 100%)',
            }}
          />

          <div
            className="absolute inset-0"
            style={{
              backdropFilter: 'blur(3px)',
              WebkitBackdropFilter: 'blur(3px)',
              maskImage: 'linear-gradient(to right, black 0%, black 12%, transparent 35%)',
              WebkitMaskImage: 'linear-gradient(to right, black 0%, black 12%, transparent 35%)',
            }}
          />
        </div>

        <div className="relative z-10 max-w-7xl mx-auto flex flex-col gap-4">
          <h2 className="text-white text-3xl md:text-[40px] font-bold leading-tight max-w-[700px]">
            Book SUB venues.<br />Discover campus events.
          </h2>
          <p className="text-[#F3DCE4] text-sm md:text-base max-w-[482px]">
            One centralized platform for UTM students, clubs and societies.
          </p>
          <div className="flex flex-wrap gap-4 mt-4">
            <button
              onClick={() => navigate('/venues')}
              className="bg-[#F2B705] text-[#1F1A1C] font-semibold text-[13px] w-[160px] py-3 rounded-lg hover:bg-yellow-600 transition-colors flex justify-center items-center cursor-pointer"
            >
              Book Venue
            </button>
            <button
              onClick={() => navigate('/browse-event')}
              className="border border-white text-white font-semibold text-[13px] w-[160px] py-3 rounded-lg hover:bg-white/10 transition-colors flex justify-center items-center cursor-pointer"
            >
              Browse Events
            </button>
          </div>
        </div>
      </div>

      <main className="max-w-7xl mx-auto w-full px-8 py-8 flex-grow">
        {/* Section heading + View all */}
        <div className="flex items-center justify-between mb-6">
          <h3 className="text-[#1F1A1C] text-xl font-bold">
            Upcoming &amp; ongoing events
          </h3>
          <button
            type="button"
            onClick={() => navigate('/browse-event')}
            className="cursor-pointer text-xs font-semibold text-[#7A1F3D] hover:underline"
          >
            View all →
          </button>
        </div>

        {loading ? (
          <p className="text-[#6B6468]">Loading events...</p>
        ) : featuredEvents.length === 0 ? (
          <p className="text-[#6B6468]">No upcoming or ongoing events.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 items-stretch">
            {featuredEvents.map((event) => (
              <EventCard key={event.event_id} event={event} />
            ))}
          </div>
        )}
      </main>

      <FloatingChatButton />
      <ProfileModal isOpen={isProfileOpen} onClose={() => setIsProfileOpen(false)} />
    </div>
  );
}