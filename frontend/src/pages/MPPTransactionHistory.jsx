import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import ProfileModal from '../components/ProfileModal';
import MPPSidebar from '../components/MPPSidebar';
import { supabase } from '../supabaseClient';

const STATUS_STYLES = {
  pending:   { label: 'Pending',   bg: '#FFF3CD', text: '#8A6D00' },
  submitted: { label: 'Submitted', bg: '#DCE8FF', text: '#1F4FA3' },
  verified:  { label: 'Verified',  bg: '#CDEFD6', text: '#17703A' },
  failed:    { label: 'Failed',    bg: '#FFCDCD', text: '#A12632' },
  refunded:  { label: 'Refunded',  bg: '#E5E5E5', text: '#6B6468' },
};

const SORT_OPTIONS = [
  { value: 'newest',       label: 'Date (Newest)' },
  { value: 'oldest',       label: 'Date (Oldest)' },
  { value: 'amount_desc',  label: 'Amount (High → Low)' },
  { value: 'amount_asc',   label: 'Amount (Low → High)' },
];

const DATE_FMT = new Intl.DateTimeFormat('en-MY', {
  day: 'numeric', month: 'short', year: 'numeric',
  timeZone: 'Asia/Kuala_Lumpur',
});
const TIME_FMT = new Intl.DateTimeFormat('en-MY', {
  hour: '2-digit', minute: '2-digit', second: '2-digit',
  hour12: false, timeZone: 'Asia/Kuala_Lumpur',
});
const fmtMoney = (n) => `RM ${Number(n || 0).toFixed(2)}`;

export default function M7TransactionHistory() {
  const navigate = useNavigate();
  const [payments, setPayments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [toast, setToast] = useState(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [filterStatus, setFilterStatus] = useState('all');
  const [sortOrder, setSortOrder] = useState('newest');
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
              quoted_rate,
              quoted_deposit,
              profiles!bookings_profile_id_fkey ( profile_id, full_name, role, matric_no ),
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
      // Status filter — exact match on payment_status
      if (filterStatus !== 'all' && p.payment_status !== filterStatus) {
        return false;
      }

      if (!q) return true;

      // Search only the payment-table columns (and joined booking display fields)
      const hay = [
        p.transaction_reference,                 // payments.transaction_reference
        p.payment_method,                        // payments.payment_method
        p.booking?.booking_ref,                  // bookings.booking_ref (display)
        p.booking?.profiles?.full_name,          // applicant name
        p.booking?.venues?.venue_name,           // venue name
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

      return hay.includes(q);
    });

    // Sort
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
    <div className="flex flex-col md:flex-row min-h-screen md:h-screen bg-[#F6F4F5] md:overflow-hidden relative">
      <MPPSidebar
        isMobileMenuOpen={isMobileMenuOpen}
        setIsMobileMenuOpen={setIsMobileMenuOpen}
        setIsProfileOpen={setIsProfileOpen}
      />

      <main className="flex-1 min-w-0 p-4 md:p-10 flex flex-col md:h-full md:overflow-hidden">
        <div className="flex items-center gap-3 md:hidden mb-6 shrink-0">
          <button
            className="text-[#1F1A1C] p-1 -ml-1 cursor-pointer"
            onClick={() => setIsMobileMenuOpen(true)}
          >
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          </button>
        </div>

        <div className="mb-8 shrink-0">
          <h1 className="text-2xl md:text-[28px] font-bold text-[#1F1A1C]">Transaction History</h1>
          <p className="text-sm text-[#6B6468]">Review transaction record</p>
        </div>

        <div className="rounded-xl border border-[#E3DEE0] bg-white flex flex-col flex-1 min-h-0 overflow-hidden">
          {/* Header + filters */}
          <div className="shrink-0 p-5 border-b border-[#E3DEE0] flex flex-col gap-4">
            <div className="flex flex-wrap justify-between items-center gap-3">
              <p className="text-[#344256] text-xl font-semibold">Transaction List</p>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#65758B]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                    <circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" />
                  </svg>
                  <input
                    type="text"
                    placeholder="Search ref, method, user, venue..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-72 h-10 pl-9 pr-3 rounded-[10px] border border-[#E1E7EF] bg-[#F8FAFC] text-sm text-[#344256] outline-none focus:border-[#7A1F3D]"
                  />
                </div>

                <select
                  value={filterStatus}
                  onChange={(e) => setFilterStatus(e.target.value)}
                  className="h-10 px-3 rounded-[10px] border border-[#E1E7EF] bg-[#F8FAFC] text-sm text-[#344256] cursor-pointer"
                >
                  <option value="all">All Status</option>
                  <option value="pending">Pending</option>
                  <option value="submitted">Submitted</option>
                  <option value="verified">Verified</option>
                  <option value="failed">Failed</option>
                  <option value="refunded">Refunded</option>
                </select>

                <select
                  value={sortOrder}
                  onChange={(e) => setSortOrder(e.target.value)}
                  className="h-10 px-3 rounded-[10px] border border-[#E1E7EF] bg-[#F8FAFC] text-sm text-[#344256] cursor-pointer"
                >
                  {SORT_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Table */}
          <div className="flex-1 overflow-auto">
            {loading ? (
              <p className="p-6 text-center text-sm text-[#6B6468]">Loading transactions…</p>
            ) : error ? (
              <p className="p-6 text-center text-sm text-red-700">{error}</p>
            ) : filtered.length === 0 ? (
              <div className="p-10 text-center">
                <p className="text-sm text-[#6B6468]">No transactions match your filters.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[900px] text-left text-sm">
                  <thead className="border-b border-[#E3DEE0] bg-[#FAF9FA] sticky top-0 z-10">
                    <tr>
                      <th className="px-6 py-3 text-xs font-semibold text-[#6B6468]">Transaction Ref</th>
                      <th className="px-6 py-3 text-xs font-semibold text-[#6B6468]">Date &amp; Time</th>
                      <th className="px-6 py-3 text-xs font-semibold text-[#6B6468]">User</th>
                      <th className="px-6 py-3 text-xs font-semibold text-[#6B6468]">Venue</th>
                      <th className="px-6 py-3 text-xs font-semibold text-[#6B6468]">Amount</th>
                      <th className="px-6 py-3 text-xs font-semibold text-[#6B6468]">Status</th>
                      <th className="px-6 py-3 text-xs font-semibold text-[#6B6468]">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((p) => {
                      const status = STATUS_STYLES[p.payment_status] || STATUS_STYLES.failed;
                      const canRefund = p.payment_status === 'verified';
                      return (
                        <tr key={p.payment_id} className="border-b border-[#E3DEE0] last:border-b-0">
                          <td className="px-6 py-4">
                            <p className="font-mono text-xs font-semibold text-[#344256]">
                              {p.transaction_reference || '—'}
                            </p>
                            <p className="mt-0.5 text-[11px] text-[#65758B]">
                              {p.booking?.booking_ref || '—'}
                            </p>
                          </td>
                          <td className="px-6 py-4 text-[#344256]">
                            <p>{DATE_FMT.format(new Date(p.payment_date || p.created_at))}</p>
                            <p className="mt-0.5 text-[11px] text-[#65758B]">
                              {TIME_FMT.format(new Date(p.created_at))}
                            </p>
                          </td>
                          <td className="px-6 py-4">
                            <p className="text-[#344256] truncate max-w-[180px]" title={p.booking?.profiles?.full_name}>
                              {p.booking?.profiles?.full_name || '—'}
                            </p>
                            <p className="mt-0.5 text-[11px] text-[#65758B] capitalize">
                              {p.booking?.profiles?.role === 'club_representative'
                                ? 'Club/Society'
                                : p.booking?.profiles?.role || '—'}
                            </p>
                          </td>
                          <td className="px-6 py-4">
                            <p className="text-[#344256] truncate max-w-[160px]" title={p.booking?.venues?.venue_name}>
                              {p.booking?.venues?.venue_name || '—'}
                            </p>
                          </td>
                          <td className="px-6 py-4">
                            <p className="font-semibold text-[#7A1F3D]">{fmtMoney(p.amount)}</p>
                            {p.payment_status === 'refunded' && p.booking?.quoted_deposit && (
                              <p className="mt-0.5 text-[11px] text-[#6B6468]">
                                Deposit: {fmtMoney(p.booking.quoted_deposit)}
                              </p>
                            )}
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
                            <div className="flex items-center gap-2">
                              <button
                                onClick={() => setSelected(p)}
                                className="cursor-pointer whitespace-nowrap rounded-lg bg-[#7A1F3D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#651830]"
                              >
                                View
                              </button>
                              {canRefund && (
                                <button
                                  onClick={() => handleRefund(p)}
                                  disabled={refundingId === p.payment_id}
                                  className="whitespace-nowrap rounded-lg bg-[#A12632] px-4 py-2 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-50 cursor-pointer"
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
            )}
          </div>
        </div>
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
                <dt className="text-[#65758B]">Venue</dt>
                <dd className="text-[#1F1A1C]">{selected.booking?.venues?.venue_name || '—'}</dd>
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
              {selected.payment_status === 'verified' && (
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