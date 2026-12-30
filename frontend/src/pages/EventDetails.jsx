import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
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

function isRegistrationOpen(event) {
  if (!event) return false;
  if (event.activity_status === 'Cancelled') return false;
  if (!event.registration_link) return false;
  const start = new Date(`${event.event_date}T${event.start_time}`);
  if (Number.isNaN(start.getTime())) return false;
  return start > new Date();
}

export default function U7EventDetails() {
  const { eventId } = useParams();
  const navigate = useNavigate();
  const [role, setRole] = useState('student');
  const [event, setEvent] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [isProfileOpen, setIsProfileOpen] = useState(false);

  // Resolve role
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

  // Load the event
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
            activity_status,
            category,
            description,
            contact_email,
            expected_attendees,
            clubs ( club_name )
          `)
          .eq('event_id', eventId)
          .maybeSingle();

        if (qErr) throw qErr;
        if (!data) throw new Error('Event not found');
        if (!cancelled) setEvent(data);
      } catch (err) {
        if (!cancelled) setError(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    if (eventId) load();
    return () => { cancelled = true; };
  }, [eventId]);

  const open = isRegistrationOpen(event);

  return (
    <div className="min-h-screen bg-[#F6F4F5] flex flex-col">
      <TopNavbar role={role} onProfileOpen={setIsProfileOpen} />

      <main className="max-w-7xl mx-auto w-full px-4 md:px-8 py-8 flex-grow">
        {loading && <p className="text-sm text-[#6B6468]">Loading event…</p>}

        {!loading && error && (
          <div className="rounded-xl border border-red-200 bg-white p-6 text-sm text-red-700">
            {error}
            <div className="mt-3">
              <button
                type="button"
                onClick={() => navigate('/events')}
                className="cursor-pointer rounded-lg border border-[#7A1F3D] bg-white px-4 py-2 text-xs font-semibold text-[#7A1F3D] hover:bg-[#FAF3F6]"
              >
                Back to Events
              </button>
            </div>
          </div>
        )}

        {!loading && !error && event && (
          <div className="grid grid-cols-1 lg:grid-cols-[520px_1fr] gap-8">
            {/* Poster */}
            <div className="rounded-xl border-2 border-[#7A1F3D] overflow-hidden bg-white h-fit">
              {event.poster_url ? (
                <img
                  src={event.poster_url}
                  alt={event.event_name}
                  className="w-full h-auto object-cover"
                  onError={(e) => { e.currentTarget.style.display = 'none'; }}
                />
              ) : (
                <div className="flex h-[300px] items-center justify-center bg-[#F3EEF0] text-sm text-[#6B6468]">
                  No poster available
                </div>
              )}
            </div>

            {/* Details */}
            <div>
              <h1 className="text-[28px] font-bold text-[#1F1A1C]">{event.event_name}</h1>
              <p className="mt-1 text-sm text-[#6B6468]">
                Organizer: {event.clubs?.club_name || 'Club / Society'}
              </p>

              <div className="mt-3">
                <span
                  className={`inline-block rounded-lg px-3 py-1.5 text-xs font-semibold ${
                    open
                      ? 'bg-[#D4F1DC] text-[#17703A]'
                      : 'bg-[#E5E5E5] text-[#555]'
                  }`}
                >
                  {open ? 'Registration Open' : 'Registration Closed'}
                </span>
              </div>

              <p className="mt-5 text-sm text-[#1F1A1C]">
                {DATE_FMT.format(new Date(`${event.event_date}T${event.start_time}`))}
                {' · '}
                {TIME_FMT.format(new Date(`${event.event_date}T${event.start_time}`))}
                {event.location ? ` · ${event.location}` : ''}
                <br />
                Registration fee: provided by organizer
              </p>

              {event.description && (
                <p className="mt-4 text-sm text-[#6B6468] leading-relaxed whitespace-pre-line">
                  {event.description}
                </p>
              )}

              <div className="mt-6 flex flex-wrap gap-3">
                {open ? (
                  <a
                    href={event.registration_link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-[46px] items-center justify-center rounded-lg bg-[#F2B705] px-6 text-[13px] font-semibold text-[#1F1A1C] hover:bg-yellow-500 transition-colors"
                  >
                    Register Now
                  </a>
                ) : (
                  <button
                    type="button"
                    disabled
                    className="inline-flex h-[46px] items-center justify-center rounded-lg bg-[#E5E5E5] px-6 text-[13px] font-semibold text-[#6B6468] cursor-not-allowed"
                  >
                    Registration Closed
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => navigate('/events')}
                  className="cursor-pointer inline-flex h-[46px] items-center justify-center rounded-lg border border-[#7A1F3D] bg-white px-6 text-[13px] font-semibold text-[#7A1F3D] hover:bg-[#FAF3F6]"
                >
                  Back to Events
                </button>
              </div>

              <p className="mt-4 text-xs text-[#6B6468] max-w-[560px]">
                Redirects to the organizer's external platform (e.g. Google Forms). Registration
                and payment are handled outside SUBook.
              </p>
            </div>
          </div>
        )}
      </main>

      <FloatingChatButton />
      <ProfileModal isOpen={isProfileOpen} onClose={() => setIsProfileOpen(false)} />
    </div>
  );
}