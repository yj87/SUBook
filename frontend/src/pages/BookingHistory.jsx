import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../supabaseClient';
import TopNavbar from '../components/TopNavbar';
import ProfileModal from '../components/ProfileModal';

const DATE_FMT = new Intl.DateTimeFormat('en-MY', {
  day: 'numeric', month: 'short', year: 'numeric',
  timeZone: 'Asia/Kuala_Lumpur',
});
const TIME_FMT = new Intl.DateTimeFormat('en-MY', {
  hour: 'numeric', minute: '2-digit', hour12: true,
  timeZone: 'Asia/Kuala_Lumpur',
});

const STATUS_STYLES = {
  pending_approval:          { label: 'Pending Approval',            bg: '#FFF3CD', text: '#8A6D00' },
  approved_awaiting_payment: { label: 'Approved – Awaiting Payment', bg: '#DCE8FF', text: '#1F4FA3' },
  payment_submitted:         { label: 'Payment Submitted',           bg: '#E6F4EA', text: '#17703A' },
  confirmed:                 { label: 'Confirmed',                   bg: '#D4F1DC', text: '#17703A' },
  rejected:                  { label: 'Rejected',                    bg: '#FADADD', text: '#A12632' },
  cancelled:                 { label: 'Cancelled',                   bg: '#E5E5E5', text: '#6B6468' },
  expired:                   { label: 'Expired',                     bg: '#E5E5E5', text: '#6B6468' },
};

export default function BookingHistory() {
  const navigate = useNavigate();
  const [bookings, setBookings] = useState([]);
  const [role, setRole] = useState('student');
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) throw new Error('Not signed in');

        const { data: profile } = await supabase
          .from('profiles')
          .select('role')
          .eq('profile_id', user.id)
          .maybeSingle();

        if (!cancelled && profile?.role) setRole(profile.role);

        const { data, error: qErr } = await supabase
          .from('bookings')
          .select(`
            booking_id, booking_ref, booking_type,
            event_name, purpose, start_time, end_time,
            expected_attendees, status,
            quoted_rate, quoted_deposit, submitted_at,
            venues ( venue_name )
          `)
          .eq('profile_id', user.id)
          .order('submitted_at', { ascending: false });

        if (qErr) throw qErr;
        if (!cancelled) setBookings(data || []);
      } catch (err) {
        if (!cancelled) setError(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => { cancelled = true; };
  }, []);

  const stats = {
    total: bookings.length,
    pending: bookings.filter((b) => b.status === 'pending_approval').length,
    approved: bookings.filter((b) =>
      ['approved_awaiting_payment', 'payment_submitted', 'confirmed'].includes(b.status)
    ).length,
    rejected: bookings.filter((b) => b.status === 'rejected').length,
  };

  const awaitingPaymentBookings = bookings.filter(
    (b) => b.status === 'approved_awaiting_payment'
  );
  const awaitingCount = awaitingPaymentBookings.length;
  const hasAwaitingPayment = awaitingCount > 0;

  return (
    <div className="min-h-screen bg-[#F6F4F5] font-inter text-[#1F1A1C]">
      <TopNavbar role={role} onProfileOpen={setIsProfileOpen} />

      <main className="mx-auto max-w-[1280px] px-5 pb-24 pt-7 sm:px-[60px]">
        <h1 className="text-[28px] font-bold">Booking History</h1>
        <p className="mt-1 text-sm text-[#6B6468]">Track the status of all your venue bookings</p>

        {/* Stats cards */}
        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard label="Total Bookings" value={stats.total} />
          <StatCard label="Pending Approvals" value={stats.pending} />
          <StatCard label="Approved" value={stats.approved} />
          <StatCard label="Rejected" value={stats.rejected} />
        </div>

        {/* Payment warning banner */}
        {hasAwaitingPayment && (
          <div className="mt-6 flex items-start gap-4 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-5 py-4">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#FEE2E2]">
              <svg
                width="22"
                height="22"
                viewBox="0 0 24 24"
                fill="none"
                stroke="#A12632"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="12" cy="12" r="10" />
                <line x1="12" y1="8" x2="12" y2="12" />
                <line x1="12" y1="16" x2="12.01" y2="16" />
              </svg>
            </div>

            <div className="flex-1 min-w-0">
              <p className="text-sm font-bold text-[#A12632]">
                {awaitingCount === 1
                  ? 'Payment required within 24 hours'
                  : `${awaitingCount} bookings awaiting payment`}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[#7A1F3D]">
                {awaitingCount > 1 ? (
                  <>
                    You have <strong className="font-semibold">{awaitingCount} bookings</strong>{' '}
                    awaiting payment. Use the{' '}
                    <strong className="font-semibold">"Proceed to Payment"</strong> button on each
                    row below to pay the correct booking.
                  </>
                ) : (
                  <>
                    Your booking will be automatically cancelled if payment isn't completed by the
                    deadline. Use the{' '}
                    <strong className="font-semibold">"Proceed to Payment"</strong> button below to
                    pay.
                  </>
                )}
              </p>
            </div>
          </div>
        )}

        {/* Booking table */}
        <div className="mt-6 overflow-hidden rounded-xl border border-[#E3DEE0] bg-white">
          {loading && (
            <p className="p-6 text-center text-sm text-[#6B6468]">Loading bookings…</p>
          )}

          {!loading && error && (
            <p className="p-6 text-center text-sm text-red-700">{error}</p>
          )}

          {!loading && !error && bookings.length === 0 && (
            <div className="p-10 text-center">
              <p className="text-sm text-[#6B6468]">No bookings yet.</p>
              <button
                onClick={() => navigate('/venues')}
                className="mt-3 cursor-pointer rounded-lg bg-[#7A1F3D] px-5 py-2 text-sm font-semibold text-white hover:bg-[#651830]"
              >
                Book a Venue
              </button>
            </div>
          )}

          {!loading && !error && bookings.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[800px] text-left text-sm">
                <thead className="border-b border-[#E3DEE0] bg-[#FAF9FA]">
                  <tr>
                    <th className="px-6 py-3 text-xs font-semibold text-[#6B6468]">Booking ID</th>
                    <th className="px-6 py-3 text-xs font-semibold text-[#6B6468]">Venue</th>
                    <th className="px-6 py-3 text-xs font-semibold text-[#6B6468]">Date &amp; Time</th>
                    <th className="px-6 py-3 text-xs font-semibold text-[#6B6468]">Status</th>
                    <th className="px-6 py-3 text-xs font-semibold text-[#6B6468]">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {bookings.map((booking) => {
                    const status = STATUS_STYLES[booking.status] || STATUS_STYLES.cancelled;
                    const isDaily = booking.booking_type === 'daily';
                    const dateShort = DATE_FMT.format(new Date(booking.start_time));
                    const timeShort = isDaily
                      ? 'Full day'
                      : `${TIME_FMT.format(new Date(booking.start_time))}–${TIME_FMT.format(new Date(booking.end_time))}`;

                    return (
                      <tr key={booking.booking_id} className="border-b border-[#E3DEE0] last:border-b-0">
                        <td className="px-6 py-4">
                          <p className="font-mono text-xs font-semibold text-[#1F1A1C]">
                            {booking.booking_ref || '—'}
                          </p>
                        </td>
                        <td className="px-6 py-4">
                          <p className="font-semibold text-[#1F1A1C]">
                            {booking.venues?.venue_name || '—'}
                          </p>
                        </td>
                        <td className="px-6 py-4 text-[#6B6468]">
                          <p className="text-[#1F1A1C]">{dateShort}</p>
                          <p className="mt-0.5 text-xs">{timeShort}</p>
                        </td>
                        <td className="px-6 py-4">
                          <span
                            className="inline-flex whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold"
                            style={{ backgroundColor: status.bg, color: status.text }}
                          >
                            {status.label}
                          </span>
                        </td>
                        <td className="px-6 py-4">
                          {booking.status === 'approved_awaiting_payment' ? (
                            <button
                              onClick={() => navigate(`/booking/${booking.booking_id}/payment`)}
                              className="cursor-pointer whitespace-nowrap rounded-lg bg-[#F2B705] px-4 py-2 text-xs font-semibold text-[#1F1A1C] hover:bg-yellow-500"
                            >
                              Proceed to Payment
                            </button>
                          ) : (
                            <button
                              disabled
                              title="Booking details page coming soon"
                              className="cursor-not-allowed whitespace-nowrap rounded-lg bg-[#D9D9D9] px-4 py-2 text-xs font-semibold text-[rgba(31,26,28,0.82)] opacity-70"
                            >
                              View Details
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </main>

      <ProfileModal isOpen={isProfileOpen} onClose={() => setIsProfileOpen(false)} />
    </div>
  );
}

function StatCard({ label, value }) {
  return (
    <div className="rounded-xl border border-[#E3DEE0] bg-white p-4">
      <p className="text-xs font-semibold text-[#6B6468]">{label}</p>
      <p className="mt-2 text-[28px] font-bold text-[#7A1F3D]">{value}</p>
    </div>
  );
}