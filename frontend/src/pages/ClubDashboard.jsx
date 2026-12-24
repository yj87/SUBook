import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../supabaseClient';
import ProfileModal from '../components/ProfileModal';
import TopNavbar from '../components/TopNavbar';
import FloatingChatButton from '../components/FloatingChatButton';

export default function ClubDashboard() {
  const navigate = useNavigate();
  const [club, setClub] = useState(null);
  const [bookings, setBookings] = useState([]);
  const [events, setEvents] = useState([]);
  const [eventsCount, setEventsCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [slideIndex, setSlideIndex] = useState(0);
  const [isHovering, setIsHovering] = useState(false);

  useEffect(() => {
    let cancelled = false;

    const fetchClubData = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user || cancelled) { setLoading(false); return; }

      // 1. Find the club this rep represents
      const { data: clubData, error: clubError } = await supabase
        .from('clubs')
        .select('club_id, club_name')
        .eq('representative_id', user.id)
        .maybeSingle();

      if (clubError || !clubData) {
        console.log('No club found for this user.');
        if (!cancelled) setLoading(false);
        return;
      }
      if (!cancelled) setClub(clubData);

      // 2. Fetch ALL bookings + events (for slider) + events count
      const [bookingsRes, eventsRes, eventsCountRes] = await Promise.all([
        supabase
          .from('bookings')
          .select(`
            booking_id, booking_ref, event_name, status, start_time, end_time,
            booking_type, quoted_rate, quoted_deposit,
            venues ( venue_name )
          `)
          .eq('club_id', clubData.club_id)
          .order('submitted_at', { ascending: false }),
        supabase
          .from('events')
          .select('event_id, event_name, event_date, end_date, start_time, end_time, poster_url, location, activity_status')
          .eq('club_id', clubData.club_id)
          .order('event_date', { ascending: true }),
        supabase
          .from('events')
          .select('event_id', { count: 'exact', head: true })
          .eq('club_id', clubData.club_id),
      ]);

      if (eventsRes.error) {
        console.error('Events query error:', eventsRes.error);
      } else {
        console.log('Events loaded for slider:', eventsRes.data);
      }

      if (!cancelled) {
        if (!bookingsRes.error) setBookings(bookingsRes.data || []);
        if (!eventsRes.error) setEvents(eventsRes.data || []);
        if (!eventsCountRes.error) setEventsCount(eventsCountRes.count || 0);
        setLoading(false);
      }
    };

    fetchClubData();
    return () => { cancelled = true; };
  }, []);

  // Upcoming / ongoing events (not yet ended, not cancelled).
  const upcomingEvents = useMemo(() => {
    const now = new Date();
    return events.filter((e) => {
      if (e.activity_status === 'Cancelled') return false;
      if (!e.end_date || !e.end_time) return true;
      const end = new Date(`${e.end_date}T${e.end_time}`);
      if (Number.isNaN(end.getTime())) return true;
      return end >= now;
    });
  }, [events]);

  // Clamp slideIndex if the list shrinks
  useEffect(() => {
    if (upcomingEvents.length === 0) {
      if (slideIndex !== 0) setSlideIndex(0);
    } else if (slideIndex >= upcomingEvents.length) {
      setSlideIndex(0);
    }
  }, [upcomingEvents.length, slideIndex]);

  // Auto-advance when 2+ slides and not hovered
  useEffect(() => {
    if (upcomingEvents.length <= 1 || isHovering) return;
    const timer = setInterval(() => {
      setSlideIndex((i) => (i + 1) % upcomingEvents.length);
    }, 5000);
    return () => clearInterval(timer);
  }, [upcomingEvents.length, isHovering]);

  const goPrev = () =>
    setSlideIndex((i) => (i - 1 + Math.max(upcomingEvents.length, 1)) % Math.max(upcomingEvents.length, 1));
  const goNext = () =>
    setSlideIndex((i) => (i + 1) % Math.max(upcomingEvents.length, 1));

  const formatDateTime = (start, end) => {
    const startDate = new Date(start);
    const endDate = new Date(end);

    const dateStr = startDate.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
    const startTime = startDate.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true }).replace(':00', '');
    const endTime = endDate.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true }).replace(':00', '');

    return `${dateStr} · ${startTime}–${endTime}`;
  };

  const getStatusBadge = (status) => {
    switch (status) {
      case 'pending_approval':
        return <span className="inline-block bg-[#FFF3CD] text-[#8A6D00] text-xs font-semibold px-3 py-1.5 rounded-lg whitespace-nowrap">Pending Approval</span>;
      case 'approved_awaiting_payment':
        return <span className="inline-block bg-[#FEE2E2] text-[#991B1B] text-xs font-semibold px-3 py-1.5 rounded-lg whitespace-nowrap">Awaiting Payment</span>;
      case 'payment_submitted':
        return <span className="inline-block bg-[#E6F4EA] text-[#17703A] text-xs font-semibold px-3 py-1.5 rounded-lg whitespace-nowrap">Payment Submitted</span>;
      case 'confirmed':
        return <span className="inline-block bg-[#D4F1DC] text-[#17703A] text-xs font-semibold px-3 py-1.5 rounded-lg whitespace-nowrap">Confirmed</span>;
      case 'rejected':
        return <span className="inline-block bg-[#FFE5E5] text-[#D32F2F] text-xs font-semibold px-3 py-1.5 rounded-lg whitespace-nowrap">Rejected</span>;
      case 'cancelled':
        return <span className="inline-block bg-gray-200 text-gray-700 text-xs font-semibold px-3 py-1.5 rounded-lg whitespace-nowrap">Cancelled</span>;
      case 'expired':
        return <span className="inline-block bg-gray-200 text-gray-700 text-xs font-semibold px-3 py-1.5 rounded-lg whitespace-nowrap">Expired</span>;
      case 'refunded':
        return <span className="inline-block bg-[#E5E5E5] text-[#6B6468] text-xs font-semibold px-3 py-1.5 rounded-lg whitespace-nowrap">Refunded</span>;
      default:
        return <span className="inline-block bg-gray-200 text-gray-700 text-xs font-semibold px-3 py-1.5 rounded-lg whitespace-nowrap">{status}</span>;
    }
  };

  const totalBookingsCount = bookings.length;
  const upcomingBookingsCount = bookings.filter((b) => b.status === 'confirmed').length;
  const pendingApprovalsCount = bookings.filter((b) => b.status === 'pending_approval').length;

  const VISIBLE_COUNT = 3;
  const total = upcomingEvents.length;
  const visibleEvents = Array.from({ length: Math.min(VISIBLE_COUNT, total) }, (_, i) =>
    upcomingEvents[(slideIndex + i) % Math.max(total, 1)]
  );

  return (
    <div className="min-h-screen bg-[#F6F4F5] flex flex-col">
      <TopNavbar role="club_representative" onProfileOpen={setIsProfileOpen} />

      <main className="max-w-7xl mx-auto w-full px-4 md:px-8 py-8 flex-grow">
        <div className="mb-8">
          <h2 className="text-[#1F1A1C] text-2xl md:text-[28px] font-bold">Club Dashboard</h2>
          <p className="text-[#6B6468] text-sm">{club?.club_name || 'Club Representative'}</p>
        </div>

        {/* Stat cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
          <div className="bg-white p-5 rounded-xl border border-[#E3DEE0] shadow-sm">
            <p className="text-[#6B6468] text-xs font-semibold mb-2">Total Bookings</p>
            <p className="text-[#7A1F3D] text-[28px] font-bold">{loading ? '...' : totalBookingsCount}</p>
          </div>
          <div className="bg-white p-5 rounded-xl border border-[#E3DEE0] shadow-sm">
            <p className="text-[#6B6468] text-xs font-semibold mb-2">Upcoming Bookings</p>
            <p className="text-[#7A1F3D] text-[28px] font-bold">{loading ? '...' : upcomingBookingsCount}</p>
          </div>
          <div className="bg-white p-5 rounded-xl border border-[#E3DEE0] shadow-sm">
            <p className="text-[#6B6468] text-xs font-semibold mb-2">Pending Approvals</p>
            <p className="text-[#7A1F3D] text-[28px] font-bold">{loading ? '...' : pendingApprovalsCount}</p>
          </div>
          <div className="bg-white p-5 rounded-xl border border-[#E3DEE0] shadow-sm">
            <p className="text-[#6B6468] text-xs font-semibold mb-2">Published Events</p>
            <p className="text-[#7A1F3D] text-[28px] font-bold">{loading ? '...' : eventsCount}</p>
          </div>
        </div>

        {/* Quick actions */}
        <div className="flex flex-wrap gap-4 mb-8">
          <button
            onClick={() => navigate('/venues')}
            className="bg-[#7A1F3D] text-white text-[13px] font-semibold w-full sm:w-[180px] py-3 rounded-lg hover:bg-[#5c162d] transition-colors cursor-pointer"
          >
            Book Venue
          </button>
          <button
            onClick={() => navigate('/club/events/new')}
            className="bg-[#F2B705] text-[#1F1A1C] text-[13px] font-semibold w-full sm:w-[180px] py-3 rounded-lg hover:bg-yellow-600 transition-colors cursor-pointer"
          >
            Publish Event
          </button>
          <button
            onClick={() => navigate('/club/events')}
            className="bg-white border border-[#7A1F3D] text-[#7A1F3D] text-[13px] font-semibold w-full sm:w-[180px] py-3 rounded-lg hover:bg-[#FAF3F6] transition-colors cursor-pointer"
          >
            My Published Events
          </button>
        </div>

        {/* ── Upcoming Events carousel — 3 posters visible, fixed height ── */}
        <section
          className="mb-8"
          aria-label="Upcoming events"
          onMouseEnter={() => setIsHovering(true)}
          onMouseLeave={() => setIsHovering(false)}
        >
          <div className="mx-auto max-w-5xl rounded-xl border border-[#E3DEE0] bg-white shadow-sm p-4 md:p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-[#1F1A1C] text-lg md:text-xl font-bold">Upcoming Events</h3>
              {total > 0 && (
                <span className="text-xs text-[#6B6468]">
                  {Math.min(slideIndex + 1, total)} / {total}
                </span>
              )}
            </div>

            {loading ? (
              <div
                className="rounded-lg border border-dashed border-[#E3DEE0] bg-[#FAF9FA] p-10 text-center text-sm text-[#6B6468]"
                style={{ height: 260 }}
              >
                Loading events…
              </div>
            ) : total === 0 ? (
              <div
                className="flex flex-col items-center justify-center rounded-lg border border-dashed border-[#E3DEE0] bg-[#FAF9FA] p-10 text-center"
                style={{ height: 260 }}
              >
                <p className="text-sm font-semibold text-[#1F1A1C]">No upcoming events</p>
                <p className="mt-1 text-xs text-[#6B6468]">
                  Publish an event to see its poster here.
                </p>
                <button
                  type="button"
                  onClick={() => navigate('/club/events/new')}
                  className="mt-4 cursor-pointer rounded-lg bg-[#7A1F3D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#5c162d]"
                >
                  Publish Event
                </button>
              </div>
            ) : (
              <>
                <div className="flex items-center justify-center gap-3" style={{ height: 260 }}>
                  {/* Prev arrow */}
                  <button
                    type="button"
                    onClick={goPrev}
                    disabled={total <= 1}
                    aria-label="Previous event"
                    className="shrink-0 cursor-pointer rounded-full border border-[#E3DEE0] bg-white p-2 text-[#7A1F3D] hover:bg-[#FAF3F6] disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="15 18 9 12 15 6" />
                    </svg>
                  </button>

                  {/* Poster row */}
                  <div className="flex h-full flex-1 items-stretch justify-center gap-3 overflow-hidden">
                    {visibleEvents.map((ev) => (
                      <button
                        key={ev.event_id}
                        type="button"
                        onClick={() => navigate(`/events/${ev.event_id}`)}
                        className="group relative flex-1 max-w-[280px] rounded-xl overflow-hidden border border-[#E3DEE0] bg-[#FAF9FA] cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#7A1F3D]"
                        aria-label={`View ${ev.event_name || 'event'} details`}
                      >
                        {ev.poster_url ? (
                          <img
                            src={ev.poster_url}
                            alt={ev.event_name || 'Event poster'}
                            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                            onError={(e) => { e.currentTarget.style.display = 'none'; }}
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center bg-[#F3EEF0] text-xs text-[#6B6468]">
                            No poster
                          </div>
                        )}
                        <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" />
                        <div className="absolute bottom-0 left-0 right-0 p-3 text-left">
                          <p className="text-white text-sm font-bold drop-shadow-sm line-clamp-2">
                            {ev.event_name || 'Untitled event'}
                          </p>
                          {ev.event_date && (
                            <p className="mt-0.5 text-[11px] text-white/80">
                              {ev.event_date}
                              {ev.location ? ` · ${ev.location}` : ''}
                            </p>
                          )}
                        </div>
                      </button>
                    ))}
                  </div>

                  {/* Next arrow */}
                  <button
                    type="button"
                    onClick={goNext}
                    disabled={total <= 1}
                    aria-label="Next event"
                    className="shrink-0 cursor-pointer rounded-full border border-[#E3DEE0] bg-white p-2 text-[#7A1F3D] hover:bg-[#FAF3F6] disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="9 18 15 12 9 6" />
                    </svg>
                  </button>
                </div>

                {/* Dots */}
                {total > 1 && (
                  <div className="flex justify-center gap-1.5 mt-4">
                    {upcomingEvents.map((_, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => setSlideIndex(i)}
                        aria-label={`Go to slide ${i + 1}`}
                        className={`h-2 rounded-full transition-all cursor-pointer ${
                          i === slideIndex ? 'w-6 bg-[#7A1F3D]' : 'w-2 bg-[#E3DEE0] hover:bg-[#B8B0B3]'
                        }`}
                      />
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        </section>

        {/* Booking history */}
        <div className="bg-white rounded-xl border border-[#E3DEE0] shadow-sm p-4 md:p-6">
          <h3 className="text-[#1F1A1C] text-lg md:text-xl font-bold mb-4">Booking History</h3>
          <div className="w-full" style={{ overflowX: 'auto' }}>
            <table
              style={{
                width: '100%',
                minWidth: '900px',
                tableLayout: 'fixed',
                borderCollapse: 'collapse',
                textAlign: 'left',
              }}
            >
              <thead>
                <tr style={{ borderBottom: '1px solid #E3DEE0' }}>
                  {[
                    { label: 'Event Name', width: '26%' },
                    { label: 'Venue', width: '19%' },
                    { label: 'Date & Time', width: '23%' },
                    { label: 'Status' },
                    { label: 'Action', width: '154px' },
                  ].map(({ label, width }) => (
                    <th
                      key={label}
                      style={{ width, padding: '12px', fontSize: '14px', fontWeight: 600, textAlign: 'left', whiteSpace: 'nowrap' }}
                    >
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={5} style={{ padding: '32px 12px', textAlign: 'center', color: '#6B6468' }}>Loading bookings...</td>
                  </tr>
                ) : bookings.length === 0 ? (
                  <tr>
                    <td colSpan={5} style={{ padding: '32px 12px', textAlign: 'center', color: '#6B6468' }}>No bookings found for this club.</td>
                  </tr>
                ) : (
                  bookings.map((booking) => (
                    <tr key={booking.booking_id} style={{ borderBottom: '1px solid #E3DEE0' }}>
                      <td style={{ padding: '16px 12px', verticalAlign: 'middle', fontSize: '14px', fontWeight: 600, color: '#1F1A1C' }}>
                        {booking.event_name || booking.booking_ref || '—'}
                      </td>
                      <td style={{ padding: '16px 12px', verticalAlign: 'middle', fontSize: '14px', fontWeight: 600, color: '#1F1A1C' }}>
                        {booking.venues?.venue_name || 'Unknown Venue'}
                      </td>
                      <td style={{ padding: '16px 12px', verticalAlign: 'middle', fontSize: '13px', color: '#6B6468' }}>
                        {formatDateTime(booking.start_time, booking.end_time)}
                      </td>
                      <td style={{ padding: '16px 12px', verticalAlign: 'middle', textAlign: 'left' }}>
                        {getStatusBadge(booking.status)}
                      </td>
                      <td style={{ padding: '16px 12px', verticalAlign: 'middle', textAlign: 'left' }}>
                        <button
                          onClick={() => navigate(`/booking/${booking.booking_id}`)}
                          style={{
                            backgroundColor: '#7A1F3D',
                            color: '#fff',
                            fontSize: '13px',
                            fontWeight: 600,
                            padding: '8px 16px',
                            borderRadius: '8px',
                            whiteSpace: 'nowrap',
                            cursor: 'pointer',
                            border: 'none',
                          }}
                        >
                          View Details
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </main>

      <FloatingChatButton />
      <ProfileModal isOpen={isProfileOpen} onClose={() => setIsProfileOpen(false)} />
    </div>
  );
}