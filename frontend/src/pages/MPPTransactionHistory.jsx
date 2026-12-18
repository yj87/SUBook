import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import MPPSidebar from '../components/MPPSidebar';
import ProfileModal from '../components/ProfileModal';
import { supabase } from '../supabaseClient';

const PAGE_SIZE = 5;

const STATUS_STYLES = {
  pending:   { label: 'Pending',   bg: '#FFF3CD', text: '#8A6D00' },
  submitted: { label: 'Submitted', bg: '#DCE8FF', text: '#1F4FA3' },
  verified:  { label: 'Verified',  bg: '#CDEFD6', text: '#17703A' },
  failed:    { label: 'Failed',    bg: '#FFCDCD', text: '#A12632' },
  refunded:  { label: 'Refunded',  bg: '#E5E5E5', text: '#6B6468' },
};

const STATUS_LABELS = {
  pending:   'Pending',
  submitted: 'Submitted',
  verified:  'Verified',
  failed:    'Failed',
  refunded:  'Refunded',
};

const SORT_OPTIONS = [
  { value: 'newest',      label: 'Date (Newest)' },
  { value: 'oldest',      label: 'Date (Oldest)' },
  { value: 'amount_desc', label: 'Amount (High → Low)' },
  { value: 'amount_asc',  label: 'Amount (Low → High)' },
];

const DATE_FMT = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit', month: 'short', year: 'numeric',
  timeZone: 'Asia/Kuala_Lumpur',
});
const TIME_FMT = new Intl.DateTimeFormat('en-MY', {
  hour: '2-digit', minute: '2-digit', second: '2-digit',
  hour12: false, timeZone: 'Asia/Kuala_Lumpur',
});
const BOOKING_DATE_FMT = new Intl.DateTimeFormat('en-MY', {
  day: 'numeric', month: 'short', year: 'numeric',
  timeZone: 'Asia/Kuala_Lumpur',
});
const BOOKING_TIME_FMT = new Intl.DateTimeFormat('en-MY', {
  hour: 'numeric', minute: '2-digit', hour12: true,
  timeZone: 'Asia/Kuala_Lumpur',
});

const fmtMoney = (n) => `RM ${Number(n || 0).toFixed(2)}`;

const isBookingEnded = (booking) =>
  !!booking?.end_time && new Date(booking.end_time).getTime() < Date.now();

const canRefund = (payment) =>
  payment.payment_status === 'verified' && isBookingEnded(payment.booking);

const formatBookingDateTime = (booking) => {
  if (!booking?.start_time) return '—';
  const start = new Date(booking.start_time);
  const dateLabel = BOOKING_DATE_FMT.format(start);
  if (booking.booking_type === 'daily') return `${dateLabel} (Whole day)`;
  if (!booking?.end_time) return dateLabel;
  return `${dateLabel}, ${BOOKING_TIME_FMT.format(start)} – ${BOOKING_TIME_FMT.format(new Date(booking.end_time))}`;
};

export default function M7TransactionHistory() {
  const navigate = useNavigate();
  const [payments, setPayments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [toast, setToast] = useState(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [sortOrder, setSortOrder] = useState('newest');
  const [page, setPage] = useState(1);
  const [pageGroup, setPageGroup] = useState(0);
  const [refundingId, setRefundingId] = useState(null);
  const [selected, setSelected] = useState(null);

  // ── Fetch payments ───────────────────────────────────────────────
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setError('');
      try {
        const { data, error: fetchErr } = await supabase
          .from('payments')
          .select(`
            payment_id,
            amount,
            payment_method,
            payment_status,
            transaction_reference,
            payment_proof_url,
            payment_date,
            created_at,
            verified_at,
            booking:bookings!payments_booking_id_fkey (
              booking_id,
              booking_ref,
              event_name,
              booking_type,
              start_time,
              end_time,
              quoted_rate,
              quoted_deposit,
              profiles!bookings_profile_id_fkey ( profile_id, full_name, role, matric_no, phone_no, email ),
              venues ( venue_name )
            )
          `)
          .order('created_at', { ascending: false });

        if (fetchErr) throw fetchErr;
        if (!cancelled) setPayments(data || []);
      } catch (err) {
        if (!cancelled) setError(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => { cancelled = true; };
  }, []);

  // ── Derived: search + status filter + sort ───────────────────────
  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const rows = payments.filter((p) => {
      if (filterStatus && p.payment_status !== filterStatus) return false;

      if (!q) return true;

      const hay = [
        p.transaction_reference,
        p.payment_method,
        p.booking?.booking_ref,
        p.booking?.profiles?.full_name,
        p.booking?.profiles?.email,
        p.booking?.profiles?.phone_no,
        p.booking?.venues?.venue_name,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

      return hay.includes(q);
    });

    rows.sort((a, b) => {
      switch (sortOrder) {
        case 'oldest':
          return new Date(a.payment_date || a.created_at) - new Date(b.payment_date || b.created_at);
        case 'amount_desc':
          return Number(b.amount || 0) - Number(a.amount || 0);
        case 'amount_asc':
          return Number(a.amount || 0) - Number(b.amount || 0);
        case 'newest':
        default:
          return new Date(b.payment_date || b.created_at) - new Date(a.payment_date || a.created_at);
      }
    });

    return rows;
  }, [payments, searchQuery, filterStatus, sortOrder]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const totalPageGroups = Math.ceil(pageCount / 3);
  const visiblePageNumbers = Array.from(
    { length: Math.min(3, pageCount - pageGroup * 3) },
    (_, index) => pageGroup * 3 + index + 1
  );
  const visiblePayments = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  // Reset to page 1 when filters change
  useEffect(() => { setPage(1); setPageGroup(0); }, [searchQuery, filterStatus, sortOrder]);

  const showToast = (message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3000);
  };

  // ── Refund (deposit only) ────────────────────────────────────────
  const handleRefund = async (payment) => {
    const deposit = Number(payment.booking?.quoted_deposit || 0);
    const reason = window.prompt(
      `Refund the deposit of ${fmtMoney(deposit)} for this booking? ` +
      `The booking rate is non-refundable.\n\nReason (optional):`
    );
    if (reason === null) return;

    setRefundingId(payment.payment_id);
    try {
      const { data, error: rpcErr } = await supabase.rpc('refund_payment', {
        p_payment_id: payment.payment_id,
        p_reason: reason.trim() || null,
      });
      if (rpcErr) throw rpcErr;

      setPayments((prev) =>
        prev.map((p) =>
          p.payment_id === payment.payment_id
            ? { ...p, payment_status: 'refunded' }
            : p
        )
      );
      showToast(`Deposit of ${fmtMoney(data?.refund_amount ?? deposit)} refunded.`);
    } catch (err) {
      showToast('Refund failed: ' + err.message, 'error');
    } finally {
      setRefundingId(null);
    }
  };

  return (
    <div className="flex min-h-screen bg-[#F6F4F5]">
      <MPPSidebar
        isMobileMenuOpen={isMobileMenuOpen}
        setIsMobileMenuOpen={setIsMobileMenuOpen}
        setIsProfileOpen={setIsProfileOpen}
      />

      <main className="min-w-0 flex-1 p-4 md:p-10">
        {/* Header */}
        <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-[#1F1A1C] md:text-[28px]">Transaction History</h1>
            <p className="mt-1 text-sm text-[#6B6468]">Review transaction record</p>
          </div>
          <div className="text-right">
            <p className="text-xs font-semibold text-[#1F1A1C]">
              {new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date())}
            </p>
            <p className="mt-1 text-[10px] text-[#6B6468]">All students, clubs &amp; societies</p>
          </div>
        </div>

        {/* Filters */}
        <div className="mb-4 grid gap-2 sm:grid-cols-[minmax(240px,1fr)_auto_auto_auto]">
          <div className="flex items-center rounded-lg border border-[#E3DEE0] bg-white px-3">
            <span className="mr-2 text-[#6B6468]">⌕</span>
            <input
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Search ref, user, email, venue..."
              className="w-full bg-transparent py-2 text-xs outline-none"
            />
          </div>

          <select
            value={filterStatus}
            onChange={(event) => setFilterStatus(event.target.value)}
            className="cursor-pointer rounded-lg border border-[#E3DEE0] bg-white px-3 py-2 text-xs text-[#6B6468]"
          >
            <option value="">All statuses</option>
            <option value="pending">Pending</option>
            <option value="submitted">Submitted</option>
            <option value="verified">Verified</option>
            <option value="failed">Failed</option>
            <option value="refunded">Refunded</option>
          </select>

          <select
            value={sortOrder}
            onChange={(event) => setSortOrder(event.target.value)}
            className="cursor-pointer rounded-lg border border-[#E3DEE0] bg-white px-3 py-2 text-xs text-[#6B6468]"
          >
            {SORT_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
        </div>

        {/* Loading / error / table */}
        {loading && (
          <div className="rounded-xl border border-[#E3DEE0] bg-white p-10 text-center text-sm text-[#6B6468]">
            Loading transactions…
          </div>
        )}

        {!loading && error && (
          <div className="rounded-xl border border-red-200 bg-white p-10 text-center text-sm text-red-700">
            {error}
          </div>
        )}

        {!loading && !error && (
          <div className="overflow-hidden rounded-xl border border-[#E3DEE0] bg-white">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-left text-xs">
                <thead className="border-b border-[#E3DEE0] bg-[#FAF8F9] text-[10px] text-[#6B6468]">
                  <tr>
                    <th className="px-4 py-3">Transaction Ref</th>
                    <th className="px-4 py-3">Date &amp; time</th>
                    <th className="px-4 py-3">User</th>
                    <th className="px-4 py-3">Venue</th>
                    <th className="px-4 py-3">Booking date &amp; time</th>
                    <th className="px-4 py-3">Amount</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {visiblePayments.map((p) => {
                    const status = STATUS_STYLES[p.payment_status] || STATUS_STYLES.failed;
                    const refundable = canRefund(p);
                    const requester = p.booking?.profiles?.full_name || 'Unknown requester';
                    const role = p.booking?.profiles?.role === 'club_representative' ? 'Club' : 'Student';

                    return (
                      <tr key={p.payment_id} className="border-b border-[#EEE8EA] align-middle hover:bg-[#FAF8F9]">
                        <td className="px-4 py-3">
                          <p className="font-semibold text-[#1F1A1C]">{p.transaction_reference || '—'}</p>
                          <p className="mt-1 font-mono text-[10px] text-[#6B6468]">
                            {p.booking?.booking_ref || '—'}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-[#6B6468]">
                          <p className="text-[#1F1A1C]">
                            {DATE_FMT.format(new Date(p.payment_date || p.created_at))}
                          </p>
                          <p className="mt-1 text-[10px]">{TIME_FMT.format(new Date(p.created_at))}</p>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-[#1F1A1C]">{requester}</p>
                          <p className="mt-1 text-[10px] text-[#6B6468]">
                            {role}{p.booking?.profiles?.matric_no ? ` · ${p.booking.profiles.matric_no}` : ''}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-[#1F1A1C]">
                            {p.booking?.venues?.venue_name || '—'}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-[#6B6468]">
  <p className="text-[#1F1A1C] whitespace-nowrap">
    {p.booking?.start_time
      ? BOOKING_DATE_FMT.format(new Date(p.booking.start_time))
      : '—'}
  </p>
  {p.booking?.booking_type === 'daily' ? (
    <p className="mt-1 text-[10px]">Full day</p>
  ) : p.booking?.end_time ? (
    <p className="mt-1 text-[10px] whitespace-nowrap">
      {BOOKING_TIME_FMT.format(new Date(p.booking.start_time))}–{BOOKING_TIME_FMT.format(new Date(p.booking.end_time))}
    </p>
  ) : null}
</td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-[#7A1F3D]">{fmtMoney(p.amount)}</p>
                          {p.booking?.quoted_deposit != null && (
                            <p className="mt-1 text-[10px] text-[#6B6468]">
                              Deposit: {fmtMoney(p.booking.quoted_deposit)}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className="inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-[10px] font-semibold"
                            style={{ backgroundColor: status.bg, color: status.text }}
                          >
                            {STATUS_LABELS[p.payment_status] || status.label}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setSelected(p)}
                              className="cursor-pointer inline-flex items-center gap-1 shrink-0 rounded-lg border border-[#E3DEE0] bg-[#FAF8F9] px-2.5 py-1.5 text-[10px] font-semibold text-[#7A1F3D]"
                            >
                              <span>◉</span> View Details
                            </button>
                            {refundable && (
                              <button
                                type="button"
                                onClick={() => handleRefund(p)}
                                disabled={refundingId === p.payment_id}
                                className="whitespace-nowrap rounded-lg bg-[#A12632] px-2.5 py-1.5 text-[10px] font-semibold text-white hover:bg-red-800 disabled:opacity-50 cursor-pointer"
                              >
                                {refundingId === p.payment_id ? 'Refunding…' : 'Refund Deposit'}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Footer / pagination */}
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-[10px] text-[#6B6468]">
              <span>
                Showing {filtered.length ? (page - 1) * PAGE_SIZE + 1 : 0}–{Math.min(page * PAGE_SIZE, filtered.length)} of {filtered.length} transactions
              </span>

              <div className="flex items-center gap-3">
                <span>{PAGE_SIZE} per page</span>

                <button
                  type="button"
                  disabled={pageGroup === 0}
                  onClick={() => {
                    const newGroup = pageGroup - 1;
                    setPageGroup(newGroup);
                    setPage(newGroup * 3 + 1);
                  }}
                  className="disabled:opacity-30 cursor-pointer"
                >
                  ‹
                </button>

                {visiblePageNumbers.map((value) => (
                  <button
                    type="button"
                    key={value}
                    onClick={() => setPage(value)}
                    className={`cursor-pointer h-6 w-6 rounded-md ${page === value ? 'bg-[#7A1F3D] text-white' : ''}`}
                  >
                    {value}
                  </button>
                ))}

                <button
                  type="button"
                  disabled={pageGroup >= totalPageGroups - 1}
                  onClick={() => {
                    const newGroup = pageGroup + 1;
                    setPageGroup(newGroup);
                    setPage(newGroup * 3 + 1);
                  }}
                  className="cursor-pointer disabled:opacity-30"
                >
                  ›
                </button>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Details modal */}
      {selected && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          onClick={() => setSelected(null)}
          onKeyDown={(e) => e.key === 'Escape' && setSelected(null)}
          tabIndex={-1}
        >
          <div
            className="w-full max-w-lg rounded-2xl bg-white shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
          >
            <div className="flex items-start justify-between border-b border-[#E3DEE0] bg-[#FAF9FA] p-5">
              <div>
                <h2 className="text-lg font-bold text-[#1F1A1C]">Transaction Details</h2>
                <p className="mt-1 text-xs text-[#6B6468]">{selected.transaction_reference || '—'}</p>
              </div>
              <button
                onClick={() => setSelected(null)}
                className="rounded-full p-1 text-[#6B6468] hover:bg-white hover:text-[#A12632] cursor-pointer"
                aria-label="Close"
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>
            <div className="p-5 space-y-3 text-sm">
              <span
                className="inline-block rounded-full px-3 py-1 text-xs font-semibold"
                style={{
                  backgroundColor: (STATUS_STYLES[selected.payment_status] || STATUS_STYLES.failed).bg,
                  color: (STATUS_STYLES[selected.payment_status] || STATUS_STYLES.failed).text,
                }}
              >
                {(STATUS_STYLES[selected.payment_status] || STATUS_STYLES.failed).label}
              </span>
              <dl className="grid grid-cols-[140px_1fr] gap-x-3 gap-y-2">
                <dt className="text-[#65758B]">Booking ref</dt>
                <dd className="text-[#1F1A1C]">{selected.booking?.booking_ref || '—'}</dd>
                <dt className="text-[#65758B]">Applicant</dt>
                <dd className="text-[#1F1A1C]">{selected.booking?.profiles?.full_name || '—'}</dd>
                <dt className="text-[#65758B]">Matric no</dt>
                <dd className="text-[#1F1A1C]">{selected.booking?.profiles?.matric_no || '—'}</dd>
                <dt className="text-[#65758B]">Email</dt>
                <dd className="text-[#1F1A1C] break-all">{selected.booking?.profiles?.email || '—'}</dd>
                <dt className="text-[#65758B]">Phone</dt>
                <dd className="text-[#1F1A1C]">{selected.booking?.profiles?.phone_no || '—'}</dd>
                <dt className="text-[#65758B]">Venue</dt>
                <dd className="text-[#1F1A1C]">{selected.booking?.venues?.venue_name || '—'}</dd>
                <dt className="text-[#65758B]">Booking date &amp; time</dt>
                <dd className="text-[#1F1A1C]">{formatBookingDateTime(selected.booking)}</dd>
                <dt className="text-[#65758B]">Amount paid</dt>
                <dd className="text-[#7A1F3D] font-semibold">{fmtMoney(selected.amount)}</dd>
                <dt className="text-[#65758B]">Booking rate</dt>
                <dd className="text-[#1F1A1C]">{fmtMoney(selected.booking?.quoted_rate)}</dd>
                <dt className="text-[#65758B]">Deposit (refundable)</dt>
                <dd className="text-[#1F1A1C]">{fmtMoney(selected.booking?.quoted_deposit)}</dd>
                <dt className="text-[#65758B]">Method</dt>
                <dd className="text-[#1F1A1C]">{selected.payment_method || '—'}</dd>
                <dt className="text-[#65758B]">Paid at</dt>
                <dd className="text-[#1F1A1C]">
                  {selected.payment_date
                    ? `${DATE_FMT.format(new Date(selected.payment_date))} ${TIME_FMT.format(new Date(selected.payment_date))}`
                    : '—'}
                </dd>
              </dl>
              {selected.payment_proof_url && (
                <a
                  href={selected.payment_proof_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-sm font-semibold text-[#7A1F3D] hover:underline"
                >
                  📄 View payment proof
                </a>
              )}
            </div>
            <div className="flex justify-end gap-3 border-t border-[#E3DEE0] bg-white p-4">
              <button
                onClick={() => setSelected(null)}
                className="rounded-lg border border-[#E3DEE0] bg-white px-5 py-2 text-sm font-semibold text-[#1F1A1C] hover:bg-gray-50 cursor-pointer"
              >
                Close
              </button>
              {canRefund(selected) && (
                <button
                  onClick={() => {
                    const p = selected;
                    setSelected(null);
                    handleRefund(p);
                  }}
                  disabled={refundingId === selected.payment_id}
                  className="rounded-lg bg-[#A12632] px-5 py-2 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-50 cursor-pointer"
                >
                  {refundingId === selected.payment_id ? 'Refunding…' : 'Refund Deposit'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <ProfileModal isOpen={isProfileOpen} onClose={() => setIsProfileOpen(false)} />

      {toast && (
        <div
          className={`fixed top-6 right-6 z-[200] flex items-center gap-3 rounded-lg border px-5 py-3 shadow-lg ${
            toast.type === 'success'
              ? 'bg-[#E6F4EA] border-[#17703A] text-[#17703A]'
              : 'bg-[#FEF2F2] border-[#A12632] text-[#A12632]'
          }`}
          role="status"
          aria-live="polite"
        >
          <span className="text-lg">{toast.type === 'success' ? '✔' : '✖'}</span>
          <span className="text-sm font-semibold">{toast.message}</span>
        </div>
      )}
    </div>
  );
}