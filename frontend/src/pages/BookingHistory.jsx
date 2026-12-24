import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../supabaseClient';
import TopNavbar from '../components/TopNavbar';
import ProfileModal from '../components/ProfileModal';
import FloatingChatButton from '../components/FloatingChatButton';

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
  refunded:                  { label: 'Refunded', bg: '#E5E5E5', text: '#6B6468' },
};

const STATUS_FILTERS = [
  { value: 'all',                       label: 'All Statuses' },
  { value: 'pending_approval',          label: 'Pending Approval' },
  { value: 'approved_awaiting_payment', label: 'Awaiting Payment' },
  { value: 'payment_submitted',         label: 'Payment Submitted' },
  { value: 'confirmed',                 label: 'Confirmed' },
  { value: 'refund_pending',            label: 'Refund Pending' },   // derived filter
  { value: 'refunded',                  label: 'Refunded' },
  { value: 'rejected',                  label: 'Rejected' },
  { value: 'expired',                   label: 'Expired' },
];

export default function BookingHistory() {
  const navigate = useNavigate();
  const [bookings, setBookings] = useState([]);
  const [role, setRole] = useState('student');
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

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

      const userRole = profile?.role || 'student';
      if (!cancelled) setRole(userRole);

      // ── Role-aware filter ────────────────────────────────────────
      // Students see only bookings they created (profile_id).
      // Club reps see all bookings for their club (club_id), matching
      // the Club Dashboard. This avoids hiding bookings when the rep
      // changes or when the booking was made by another club member.
      const baseSelect = `
        booking_id, booking_ref, booking_type,
        event_name, purpose, start_time, end_time,
        expected_attendees, status,
        quoted_rate, quoted_deposit, submitted_at,
        payment_exempt,
        venues ( venue_name )
      `;

      let query = supabase
        .from('bookings')
        .select(baseSelect)
        .order('submitted_at', { ascending: false });

      if (userRole === 'club_representative') {
        const { data: club, error: clubErr } = await supabase
          .from('clubs')
          .select('club_id')
          .eq('representative_id', user.id)
          .maybeSingle();

        if (clubErr) throw clubErr;

        if (club?.club_id) {
          // Show every booking for this club — including ones created
          // by a previous rep.
          query = query.eq('club_id', club.club_id);
        } else {
          // Rep has no linked club → fall back to personal bookings only
          query = query.eq('profile_id', user.id);
        }
      } else {
        // Students (and any other non-rep role) → personal bookings only
        query = query.eq('profile_id', user.id);
      }

      const { data, error: qErr } = await query;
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

  const awaitingCount = bookings.filter(
    (b) => b.status === 'approved_awaiting_payment'
  ).length;

  const isPaymentFree = (b) =>
    b.payment_exempt === true ||
    (Number(b.quoted_rate || 0) === 0 && Number(b.quoted_deposit || 0) === 0);

  const isEventEnded = (b) =>
    !!b.end_time && new Date(b.end_time).getTime() < Date.now();

  const hasRefundPending = (b) =>
    b.status === 'confirmed' && isEventEnded(b) && !isPaymentFree(b);

  const filteredBookings = useMemo(() => {
  const q = searchQuery.trim().toLowerCase();
  const filtered = bookings.filter((booking) => {
    const matchesStatus =
      statusFilter === 'all'
        ? true
        : statusFilter === 'refund_pending'
          ? hasRefundPending(booking) && Number(booking.quoted_deposit) > 0
          : booking.status === statusFilter;
    const matchesSearch =
      !q ||
      (booking.booking_ref || '').toLowerCase().includes(q) ||
      (booking.venues?.venue_name || '').toLowerCase().includes(q) ||
      (booking.purpose || '').toLowerCase().includes(q) ||
      (booking.event_name || '').toLowerCase().includes(q);
    return matchesStatus && matchesSearch;
  });

  return [...filtered].sort((a, b) => {
  const pinRank = (bk) => {
    if (bk.status === 'approved_awaiting_payment') return 0;
    if (hasRefundPending(bk) && Number(bk.quoted_deposit) > 0) return 1;
    return 2;
  };

  const rankDiff = pinRank(a) - pinRank(b);
  if (rankDiff !== 0) return rankDiff;

  // newest status update first
  const aTime = new Date(a.updated_at || a.submitted_at || 0).getTime();
  const bTime = new Date(b.updated_at || b.submitted_at || 0).getTime();
  return bTime - aTime;
});
}, [bookings, searchQuery, statusFilter]);

  const hasActiveFilters = statusFilter !== 'all' || searchQuery.trim() !== '';

  return (
    <div className="min-h-screen bg-[#F6F4F5] font-inter text-[#1F1A1C]">
      <TopNavbar role={role} onProfileOpen={setIsProfileOpen} />

      <main className="mx-auto max-w-[1280px] px-5 pb-24 pt-7 sm:px-[60px]">
        <h1 className="text-[28px] font-bold">Booking History</h1>
        <p className="mt-1 text-sm text-[#6B6468]">Track the status of all your venue bookings</p>

        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard label="Total Bookings" value={stats.total} />
          <StatCard label="Pending Approvals" value={stats.pending} />
          <StatCard label="Approved" value={stats.approved} />
          <StatCard label="Rejected" value={stats.rejected} />
        </div>

        {awaitingCount > 0 && (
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

          <div className="min-w-0 flex-1">
            <p className="text-base font-bold text-[#A12632]">
              {awaitingCount === 1
              ? <>You have{' '}<span className="mx-1.5">1</span>{' '}booking awaiting payment</>
              : `You have ${awaitingCount} bookings awaiting payment`}
            </p>
            <p className="mt-1 text-xs leading-relaxed text-[#7A1F3D]">
            {awaitingCount > 1 ? (
              <>
              Open each booking below to complete payment before its
              deadline — unpaid bookings are automatically cancelled if exceed{' '}
              <strong className="font-semibold">24 hrs</strong> deadline.
              </>
            ) : (
              <>
              Your booking will be automatically cancelled if payment isn't completed by
              the deadline. Open the booking below to complete payment.
              </>
            )}
            </p>
            </div>
          </div>
        )}

        <div className="mt-6 rounded-xl border border-[#E3DEE0] bg-white p-4">
          <div className="flex flex-col gap-3 md:flex-row md:items-center">
            <div className="relative flex-1">
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="#6B6468"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
              >
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
              <input
                type="text"
                placeholder="Search by booking ID, venue, or purpose…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="h-10 w-full rounded-lg border border-[#E3DEE0] bg-white pl-9 pr-9 text-sm outline-none transition-colors focus:border-[#7A1F3D]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer rounded p-1 text-[#6B6468] hover:text-[#1F1A1C]"
                  aria-label="Clear search"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <line x1="18" y1="6" x2="6" y2="18" />
                    <line x1="6" y1="6" x2="18" y2="18" />
                  </svg>
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <div className="relative">
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="h-10 cursor-pointer appearance-none rounded-lg border border-[#E3DEE0] bg-white pl-9 pr-8 text-sm font-medium text-[#1F1A1C] outline-none transition-colors hover:border-[#7A1F3D] focus:border-[#7A1F3D]"
                >
                  {STATUS_FILTERS.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="#6B6468"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
                >
                  <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
                </svg>
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="#6B6468"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2"
                >
                  <polyline points="6 9 12 15 18 9" />
                </svg>
              </div>

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setStatusFilter('all');
                  }}
                  className="h-10 cursor-pointer whitespace-nowrap rounded-lg border border-[#E3DEE0] bg-white px-3 text-xs font-semibold text-[#7A1F3D] transition-colors hover:border-[#7A1F3D] hover:bg-[#FAF3F6]"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          {!loading && !error && hasActiveFilters && (
            <p className="mt-3 border-t border-[#E3DEE0] pt-3 text-xs text-[#6B6468]">
              Showing{' '}
              <span className="font-semibold text-[#1F1A1C]">{filteredBookings.length}</span>{' '}
              of {bookings.length} bookings
            </p>
          )}
        </div>

        <div className="mt-4 overflow-hidden rounded-xl border border-[#E3DEE0] bg-white">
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

          {!loading && !error && bookings.length > 0 && filteredBookings.length === 0 && (
            <div className="p-10 text-center">
              <p className="text-sm text-[#6B6468]">No bookings match your filters.</p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setStatusFilter('all');
                }}
                className="mt-3 cursor-pointer text-xs font-semibold text-[#7A1F3D] hover:underline"
              >
                Clear filters
              </button>
            </div>
          )}

          {!loading && !error && filteredBookings.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[800px] table-fixed text-left text-sm">
                <colgroup>
                  <col className="w-[20%]" />
                  <col className="w-[23%]" />
                  <col className="w-[19%]" />
                  <col className="w-[22%]" />
                  <col className="w-[16%]" />
                </colgroup>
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
                  {filteredBookings.map((booking) => {
                    const status = STATUS_STYLES[booking.status] || STATUS_STYLES.cancelled;
                    const isDaily = booking.booking_type === 'daily';
                    const dateShort = DATE_FMT.format(new Date(booking.start_time));
                    const timeShort = isDaily
                      ? 'Full day'
                      : `${TIME_FMT.format(new Date(booking.start_time))}–${TIME_FMT.format(new Date(booking.end_time))}`;

                    return (
                      <tr
                        key={booking.booking_id}
                          className={`border-b border-[#E3DEE0] last:border-b-0 ${
                          booking.status === 'approved_awaiting_payment' ? 'bg-[#FFFBEB]' : ''
                        }`}
                      >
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

                          {hasRefundPending(booking) && Number(booking.quoted_deposit) > 0 && (
                            <p className="mt-1 text-[11px] text-[#8A6D00]">
                              Deposit RM{Number(booking.quoted_deposit).toFixed(2)} — contact MPP to refund
                            </p>
                          )}
                        </td>
                        <td className="px-6 py-4">
                          <button
                            onClick={() => navigate(`/booking/${booking.booking_id}`)}
                            className={`cursor-pointer whitespace-nowrap rounded-lg px-4 py-2 text-xs font-semibold ${
                              booking.status === 'approved_awaiting_payment'
                                ? 'bg-[#F2B705] text-[#1F1A1C] hover:bg-yellow-500'
                                : 'bg-[#7A1F3D] text-white hover:bg-[#651830]'
                              }`}
                            >
                              View Details
                          </button>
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
      <FloatingChatButton />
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