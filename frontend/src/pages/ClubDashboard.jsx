import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../supabaseClient';
import ProfileModal from '../components/ProfileModal';
import TopNavbar from '../components/TopNavbar';
import FloatingChatButton from '../components/FloatingChatButton';

export default function ClubDashboard() {
  const navigate = useNavigate();
  const [club, setClub] = useState(null);
  const [bookings, setBookings] = useState([]);
  const [eventsCount, setEventsCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [isProfileOpen, setIsProfileOpen] = useState(false);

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

      // 2. Fetch ALL bookings + count of all events for this club
      const [bookingsRes, eventsRes] = await Promise.all([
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
          .select('event_id', { count: 'exact', head: true })
          .eq('club_id', clubData.club_id),
      ]);

      if (!cancelled) {
        if (!bookingsRes.error) setBookings(bookingsRes.data || []);
        if (!eventsRes.error) setEventsCount(eventsRes.count || 0);
        setLoading(false);
      }
    };

    fetchClubData();
    return () => { cancelled = true; };
  }, []);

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

  // Derived counts — total means every row, regardless of status
  const totalBookingsCount = bookings.length;
  const upcomingBookingsCount = bookings.filter((b) => b.status === 'confirmed').length;
  const pendingApprovalsCount = bookings.filter((b) => b.status === 'pending_approval').length;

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
      { label: 'Status' }, // takes the remaining space
      { label: 'Action', width: '154px' }, // fits the button
    ].map(({ label, width }) => (
      <th key={label} style={{ width, padding: '12px', fontSize: '14px', fontWeight: 600, textAlign: 'left', whiteSpace: 'nowrap' }}>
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