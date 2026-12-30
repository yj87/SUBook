import { useEffect, useState } from 'react';
import { supabase } from '../supabaseClient';
import EventCard from '../components/EventCard';
import ProfileModal from '../components/ProfileModal';
import TopNavbar from '../components/TopNavbar';
import FloatingChatButton from '../components/FloatingChatButton';
import utmGateImage from '../assets/utm-gate.jpg';

const API = 'https://subook.onrender.com';

// Compute the event's lifecycle status from its date/time fields.
// Returns 'Ongoing' | 'Upcoming' | 'Past' | 'Cancelled'
function computeEventStatus(event) {
  if (event.activity_status === 'Cancelled') return 'Cancelled';

  const now = new Date();

  // Build start / end Date objects in local time.
  // event_date / end_date are DATE strings (YYYY-MM-DD),
  // start_time / end_time are TIME strings (HH:MM:SS).
  const start = new Date(`${event.event_date}T${event.start_time}`);
  const end = new Date(`${event.end_date}T${event.end_time}`);

  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    // Fallback to the stored activity_status if dates are malformed
    return event.activity_status || 'Upcoming';
  }

  if (now < start) return 'Upcoming';
  if (now >= start && now <= end) return 'Ongoing';
  return 'Past';
}

export default function StudentDashboard() {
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
        .select('*')
        .neq('activity_status', 'Cancelled')
        .order('event_date', { ascending: true });

      if (!error) setEvents(data || []);
      setLoading(false);
    };

    fetchEvents();
  }, []);

  // Split events by computed status so the dashboard can show
  // "Upcoming & ongoing" in one section and Past separately.
  const { upcomingAndOngoing, past } = events.reduce(
    (acc, event) => {
      const status = computeEventStatus(event);
      if (status === 'Past') {
        acc.past.push({ ...event, computed_status: status });
      } else {
        acc.upcomingAndOngoing.push({ ...event, computed_status: status });
      }
      return acc;
    },
    { upcomingAndOngoing: [], past: [] }
  );

  return (
    <div className="min-h-screen bg-[#F6F4F5] flex flex-col">
      <TopNavbar role="student" onProfileOpen={setIsProfileOpen} />

      {/* Hero banner */}
      <div className="relative bg-[#7A1F3D] w-full py-16 px-8 overflow-hidden">
        {/* Image on the right — wider so panorama shows nicely, soft fade on left */}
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

          {/* Maroon tint — soft on the left, subtle across the rest */}
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(to right, rgba(122,31,61,0.85) 0%, rgba(122,31,61,0.65) 15%, rgba(122,31,61,0.45) 32%, rgba(122,31,61,0.28) 50%, rgba(122,31,61,0.14) 70%, rgba(122,31,61,0.05) 88%, transparent 100%)',
            }}
          />

          {/* Soft blur only on left edge */}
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
              onClick={() => window.location.href = '/venues'}
              className="bg-[#F2B705] text-[#1F1A1C] font-semibold text-[13px] w-[160px] py-3 rounded-lg hover:bg-yellow-600 transition-colors flex justify-center items-center cursor-pointer"
            >
              Book Venue
            </button>
            <button onClick={() => window.location.href = '/browse-event'} className="border border-white text-white font-semibold text-[13px] w-[160px] py-3 rounded-lg hover:bg-white/10 transition-colors flex justify-center items-center cursor-pointer">
              Browse Events
            </button>
          </div>
        </div>
      </div>

      <main className="max-w-7xl mx-auto w-full px-8 py-8 flex-grow">
        <h3 className="text-[#1F1A1C] text-xl font-bold mb-6">
          Upcoming &amp; ongoing events
        </h3>

        {loading ? (
          <p className="text-[#6B6468]">Loading events...</p>
        ) : upcomingAndOngoing.length === 0 ? (
          <p className="text-[#6B6468]">No upcoming or ongoing events.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {upcomingAndOngoing.map((event) => (
              <EventCard
                key={event.event_id}
                title={event.event_name}
                club={event.club_name}
                date={event.event_date}
                endDate={event.end_date}
                startTime={event.start_time}
                endTime={event.end_time}
                venue={event.location || event.venue_name}
                status={event.computed_status}
                imageUrl={event.poster_url}
              />
            ))}
          </div>
        )}

        {!loading && past.length > 0 && (
          <>
            <h3 className="text-[#1F1A1C] text-xl font-bold mt-12 mb-6">Past events</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {past.map((event) => (
                <EventCard
                  key={event.event_id}
                  title={event.event_name}
                  club={event.club_name}
                  date={event.event_date}
                  endDate={event.end_date}
                  startTime={event.start_time}
                  endTime={event.end_time}
                  venue={event.location || event.venue_name}
                  status={event.computed_status}
                  imageUrl={event.poster_url}
                />
              ))}
            </div>
          </>
        )}
      </main>

      <FloatingChatButton />
      <ProfileModal isOpen={isProfileOpen} onClose={() => setIsProfileOpen(false)} />
    </div>
  );
}