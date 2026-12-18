import { useEffect, useState } from 'react';
import { supabase } from '../supabaseClient';
import EventCard from '../components/EventCard';
import ProfileModal from '../components/ProfileModal';
import TopNavbar from '../components/TopNavbar';
import FloatingChatButton from '../components/FloatingChatButton';
import utmGateImage from '../assets/utm-gate.jpg'; // <-- put your image here

const API = 'https://subook.onrender.com';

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
        .order('event_date', { ascending: true });

      if (!error) setEvents(data || []);
      setLoading(false);
    };

    fetchEvents();
  }, []);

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
              // Fade image in smoothly from the left — no hard boundary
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
              onClick={() => window.location.href='/venues'}
              className="bg-[#F2B705] text-[#1F1A1C] font-semibold text-[13px] w-[160px] py-3 rounded-lg hover:bg-yellow-600 transition-colors flex justify-center items-center cursor-pointer"
            >
              Book Venue
            </button>
            <button className="border border-white text-white font-semibold text-[13px] w-[160px] py-3 rounded-lg hover:bg-white/10 transition-colors flex justify-center items-center cursor-pointer">
              Browse Events
            </button>
          </div>
        </div>
      </div>

      <main className="max-w-7xl mx-auto w-full px-8 py-8 flex-grow">
        <h3 className="text-[#1F1A1C] text-xl font-bold mb-6">Upcoming & ongoing events</h3>

        {loading ? (
          <p className="text-[#6B6468]">Loading events...</p>
        ) : events.length === 0 ? (
          <p className="text-[#6B6468]">No events found.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {events.map((event) => (
              <EventCard
                key={event.event_id}
                title={event.event_name}
                club={event.club_name}
                date={event.event_date}
                startTime={event.start_time}
                endTime={event.end_time}
                venue={event.venue_name}
                isOpen={event.registration_open}
                imageUrl={event.poster_url}
              />
            ))}
          </div>
        )}
      </main>

      <FloatingChatButton />
      <ProfileModal isOpen={isProfileOpen} onClose={() => setIsProfileOpen(false)} />
    </div>
  );
}