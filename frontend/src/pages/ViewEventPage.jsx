import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import TopNavbar from '../components/TopNavbar';
import ProfileModal from '../components/ProfileModal';
import { supabase } from '../supabaseClient';

const DATE_FMT = new Intl.DateTimeFormat('en-MY', {
  day: 'numeric', month: 'short', year: 'numeric',
  timeZone: 'Asia/Kuala_Lumpur',
});
const TIME_FMT = new Intl.DateTimeFormat('en-MY', {
  hour: 'numeric', minute: '2-digit', hour12: true,
  timeZone: 'Asia/Kuala_Lumpur',
});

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
  if (!event) return '';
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
  Upcoming:  { bg: '#DCE8FF', text: '#1F4FA3' },
  Ongoing:   { bg: '#FFF3CD', text: '#8A6D00' },
  Past:      { bg: '#E5E5E5', text: '#555555' },
  Cancelled: { bg: '#FFE5E5', text: '#D32F2F' },
};

export default function ViewEventPage() {
  const { eventId } = useParams();
  const navigate = useNavigate();
  const [role, setRole] = useState('club_representative');
  const [event, setEvent] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);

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

  const handleCancel = async () => {
    if (!window.confirm('Are you sure you want to cancel this event?')) return;
    setCancelling(true);
    try {
      const { error: rpcErr } = await supabase.rpc('cancel_club_event', {
        p_event_id: eventId,
      });
      if (rpcErr) throw rpcErr;
      setEvent(prev => ({ ...prev, activity_status: 'Cancelled' }));
    } catch (err) {
      alert('Failed to cancel event: ' + err.message);
    } finally {
      setCancelling(false);
    }
  };

  const hasLink = !!event?.registration_link;
  const open = isRegistrationOpen(event);
  const status = computeEventStatus(event);
  const statusStyle = STATUS_BADGE[status] || STATUS_BADGE.Upcoming;

  const dateLabel = event?.event_date
    ? DATE_FMT.format(new Date(`${event.event_date}T${event.start_time}`))
    : '—';
  const timeLabel = event?.event_date
    ? TIME_FMT.format(new Date(`${event.event_date}T${event.start_time}`))
    : '—';

  const detailRows = event ? [
    { label: 'Organizer',  value: event.clubs?.club_name || 'Club / Society' },
    { label: 'Category',   value: event.category || '—' },
    { label: 'Date',       value: dateLabel },
    { label: 'Time',       value: timeLabel },
    { label: 'Location',   value: event.location || 'TBA' },
    event.contact_email
      ? { label: 'Contact', value: event.contact_email }
      : null,
    event.registration_close_date
      ? { label: 'Registration closes', value: DATE_FMT.format(new Date(`${event.registration_close_date}T00:00:00`)) }
      : null,
  ].filter(Boolean) : [];

  const canEdit = status === 'Upcoming' || status === 'Ongoing';
  const canCancel = status === 'Upcoming';

  return (
    <div className="min-h-screen bg-[#F6F4F5] flex flex-col">
      <TopNavbar role={role} onProfileOpen={setIsProfileOpen} />

      <main className="max-w-7xl mx-auto w-full px-4 md:px-8 py-8 flex-grow">
        {/* Club rep toolbar */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => navigate('/club/events')}
            className="cursor-pointer rounded-lg border border-[#7A1F3D] bg-white px-4 py-2 text-xs font-semibold text-[#7A1F3D] hover:bg-[#FAF3F6]"
          >
            ← Back to My Published Events
          </button>

          <div className="flex flex-wrap items-center gap-2">
            {canEdit && (
              <button
                type="button"
                onClick={() => navigate(`/club/events/${eventId}/edit`)}
                className="cursor-pointer rounded-lg bg-[#7A1F3D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#651830]"
              >
                Edit Event
              </button>
            )}
            {canCancel && (
              <button
                type="button"
                onClick={handleCancel}
                disabled={cancelling}
                className="cursor-pointer rounded-lg border border-red-300 bg-red-50 px-4 py-2 text-xs font-semibold text-[#A12632] hover:bg-red-100 disabled:opacity-50"
              >
                {cancelling ? 'Cancelling…' : 'Cancel Event'}
              </button>
            )}
          </div>
        </div>

        {loading && <p className="text-sm text-[#6B6468]">Loading event…</p>}

        {!loading && error && (
          <div className="rounded-xl border border-red-200 bg-white p-6 text-sm text-red-700">
            {error}
            <div className="mt-3">
              <button
                type="button"
                onClick={() => navigate('/club/events')}
                className="cursor-pointer rounded-lg border border-[#7A1F3D] bg-white px-4 py-2 text-xs font-semibold text-[#7A1F3D] hover:bg-[#FAF3F6]"
              >
                Back to My Published Events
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

            {/* Details — same layout as student preview */}
            <div>
              <h1 className="text-[28px] font-bold text-[#1F1A1C]">{event.event_name}</h1>

              <div className="mt-2 flex flex-wrap items-center gap-2">
                <span
                  className="inline-block rounded-full px-2.5 py-1 text-[11px] font-semibold"
                  style={{ backgroundColor: statusStyle.bg, color: statusStyle.text }}
                >
                  {status}
                </span>
                {hasLink ? (
                  <span
                    className={`inline-block rounded-lg px-3 py-1.5 text-xs font-semibold ${
                      open ? 'bg-[#D4F1DC] text-[#17703A]' : 'bg-[#E5E5E5] text-[#555]'
                    }`}
                  >
                    {open ? 'Registration Open' : 'Registration Closed'}
                  </span>
                ) : (
                  <span className="inline-block rounded-lg bg-[#FFF3CD] px-3 py-1.5 text-xs font-semibold text-[#8A6D00]">
                    No registration link provided
                  </span>
                )}
              </div>

              <dl className="mt-5 rounded-xl border border-[#E3DEE0] bg-white overflow-hidden">
                {detailRows.map((row, idx) => (
                  <div
                    key={row.label}
                    className={`grid grid-cols-[140px_1fr] gap-3 px-4 py-3 text-sm ${
                      idx > 0 ? 'border-t border-[#E3DEE0]' : ''
                    }`}
                  >
                    <dt className="font-semibold text-[#6B6468]">{row.label}</dt>
                    <dd className="text-[#1F1A1C] break-words">{row.value}</dd>
                  </div>
                ))}
              </dl>

              {event.description && (
                <div className="mt-5">
                  <h2 className="text-sm font-bold text-[#1F1A1C] mb-2">About this event</h2>
                  <p className="text-sm text-[#6B6468] leading-relaxed whitespace-pre-line">
                    {event.description}
                  </p>
                </div>
              )}

              {/* Student-style actions */}
              <div className="mt-6 flex flex-wrap gap-3">
                {hasLink ? (
                  open ? (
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
                  )
                ) : (
                  <button
                    type="button"
                    disabled
                    className="inline-flex h-[46px] items-center justify-center rounded-lg bg-[#FFF3CD] px-6 text-[13px] font-semibold text-[#8A6D00] cursor-not-allowed"
                  >
                    No Registration Link Provided
                  </button>
                )}
              </div>

              <p className="mt-4 text-xs text-[#6B6468] max-w-[560px]">
                {hasLink
                  ? "Redirects to the organizer's external platform (e.g. Google Forms). Registration and payment are handled outside SUBook."
                  : 'This event does not have an online registration link. Contact the organizer for details.'}
              </p>
            </div>
          </div>
        )}
      </main>

      <ProfileModal isOpen={isProfileOpen} onClose={() => setIsProfileOpen(false)} />
    </div>
  );
}