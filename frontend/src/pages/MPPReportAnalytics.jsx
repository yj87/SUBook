import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../supabaseClient';
import MPPSidebar from '../components/MPPSidebar';
import ProfileModal from '../components/ProfileModal';

export default function MPPReportAnalytics() {
  const [bookings, setBookings] = useState([]);
  const [payments, setPayments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const [bRes, pRes] = await Promise.all([
          supabase.from('bookings').select(`
            booking_id, status, quoted_rate, quoted_deposit, venue_id, submitted_at,
            venues ( venue_name )
          `),
          supabase
            .from('payments')
            .select('payment_id, amount, payment_status, booking_id'),
        ]);

        if (bRes.error) throw bRes.error;
        if (pRes.error) throw pRes.error;

        if (!cancelled) {
          setBookings(bRes.data || []);
          setPayments(pRes.data || []);
        }
      } catch (err) {
        if (!cancelled) setError(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => { cancelled = true; };
  }, []);

  const bookingById = useMemo(() => {
    const map = new Map();
    bookings.forEach((b) => map.set(b.booking_id, b));
    return map;
  }, [bookings]);

  // ── KPI stats ────────────────────────────────────────────────────
  const stats = useMemo(() => {
    const total = bookings.length;
    const confirmed = bookings.filter((b) =>
        ['confirmed', 'refunded'].includes(b.status)
    ).length;
    const cancelled = bookings.filter((b) =>
      ['expired', 'rejected', 'cancelled'].includes(b.status)
    ).length;

    const revenueEligibleIds = new Set(
      payments
        .filter((p) => ['verified', 'refunded'].includes(p.payment_status))
        .map((p) => p.booking_id)
    );

    const revenue = bookings
      .filter((b) => revenueEligibleIds.has(b.booking_id))
      .reduce((sum, b) => sum + Number(b.quoted_rate || 0), 0);

    return { total, confirmed, cancelled, revenue };
  }, [bookings, payments]);

  // ── Venue usage ──────────────────────────────────────────────────
  const venueUsage = useMemo(() => {
    const counts = new Map();
    bookings.forEach((b) => {
      const name = b.venues?.venue_name || 'Unknown';
      counts.set(name, (counts.get(name) || 0) + 1);
    });
    return [...counts.entries()]
      .map(([venue_name, count]) => ({ venue_name, count }))
      .sort((a, b) => b.count - a.count);
  }, [bookings]);

  const maxVenueCount = useMemo(
    () => Math.max(1, ...venueUsage.map((v) => v.count)),
    [venueUsage]
  );

  // ── Financial summary ────────────────────────────────────────────
  const financial = useMemo(() => {
    const revenueEligibleIds = new Set(
      payments
        .filter((p) => ['verified', 'refunded'].includes(p.payment_status))
        .map((p) => p.booking_id)
    );

    const bookingFees = bookings
      .filter((b) => revenueEligibleIds.has(b.booking_id))
      .reduce((s, b) => s + Number(b.quoted_rate || 0), 0);

    const verifiedIds = new Set(
      payments
        .filter((p) => p.payment_status === 'verified')
        .map((p) => p.booking_id)
    );

    const deposits = bookings
      .filter((b) => verifiedIds.has(b.booking_id))
      .reduce((s, b) => s + Number(b.quoted_deposit || 0), 0);

    const refunds = payments
      .filter((p) => p.payment_status === 'refunded')
      .reduce((s, p) => {
        const booking = bookingById.get(p.booking_id);
        return s + Number(booking?.quoted_deposit || 0);
      }, 0);

    const mostBooked = venueUsage[0]?.venue_name || '—';

    return { bookingFees, deposits, refunds, mostBooked };
  }, [bookings, payments, venueUsage, bookingById]);

  const fmtMoney = (n) =>
    `RM ${Number(n || 0).toLocaleString('en-MY', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;

  return (
    <div className="flex h-screen bg-[#F6F4F5] overflow-hidden relative">
      <MPPSidebar
        isMobileMenuOpen={isMobileMenuOpen}
        setIsMobileMenuOpen={setIsMobileMenuOpen}
        setIsProfileOpen={setIsProfileOpen}
      />

      <main className="flex-1 min-w-0 p-4 md:p-10 flex flex-col overflow-y-auto">
        {/* Page header */}
        <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4 mb-6">
          <div>
            <h1 className="text-2xl md:text-[28px] font-bold text-[#1F1A1C]">
              Reports &amp; Analytics
            </h1>
            <p className="mt-1 text-sm text-[#6B6468]">
              Monitor booking activity, venue usage and financial performance
            </p>
          </div>
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 h-10 px-5 rounded-lg bg-[#7A1F3D] text-white text-sm font-semibold hover:bg-[#651830] cursor-pointer shadow-sm transition-colors"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M6 9V2h12v7" />
              <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
              <rect x="6" y="14" width="12" height="8" />
            </svg>
            Export PDF
          </button>
        </div>

        {/* Filter bar */}
        <div className="rounded-xl border border-[#E3DEE0] bg-white p-4 mb-6">
        <div className="flex flex-wrap items-end gap-4">
            <div className="flex-1 min-w-[140px]">
            <label className="block text-[10px] font-semibold text-[#6B6468] uppercase tracking-wider mb-1.5">
                Period
            </label>
            <select className="w-full h-9 px-3 rounded-lg border border-[#E3DEE0] bg-white text-[13px] text-[#1F1A1C] outline-none focus:border-[#7A1F3D] cursor-pointer">
                <option>All time</option>
                <option>This month</option>
                <option>Last 3 months</option>
                <option>This year</option>
            </select>
            </div>

            <div className="flex-1 min-w-[140px]">
            <label className="block text-[10px] font-semibold text-[#6B6468] uppercase tracking-wider mb-1.5">
                Venue
            </label>
            <select className="w-full h-9 px-3 rounded-lg border border-[#E3DEE0] bg-white text-[13px] text-[#1F1A1C] outline-none focus:border-[#7A1F3D] cursor-pointer">
                <option>All venues</option>
            </select>
            </div>

            <div className="flex-1 min-w-[140px]">
            <label className="block text-[10px] font-semibold text-[#6B6468] uppercase tracking-wider mb-1.5">
                User type
            </label>
            <select className="w-full h-9 px-3 rounded-lg border border-[#E3DEE0] bg-white text-[13px] text-[#1F1A1C] outline-none focus:border-[#7A1F3D] cursor-pointer">
                <option>All users</option>
                <option>Students</option>
                <option>Clubs</option>
            </select>
            </div>

            <button
            type="button"
            disabled
            className="h-9 px-4 rounded-lg border border-[#E3DEE0] bg-white text-[12px] font-semibold text-[#6B6468] cursor-not-allowed"
            title="Will be functional in H3"
            >
            Reset
            </button>
        </div>
        </div>

        {/* Loading */}
        {loading && (
          <div className="rounded-xl border border-[#E3DEE0] bg-white p-10 text-center">
            <div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-[#7A1F3D] border-t-transparent" />
            <p className="mt-3 text-sm text-[#6B6468]">Loading analytics…</p>
          </div>
        )}

        {/* Error */}
        {!loading && error && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-red-700">
            <p className="text-sm font-semibold">Error loading analytics</p>
            <p className="mt-1 text-xs">{error}</p>
          </div>
        )}

        {/* Content */}
        {!loading && !error && (
          <>
            {/* KPI cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
              <KpiCard
                label="Total bookings"
                value={stats.total}
                accentColor="#7A1F3D"
                icon={
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
                    <line x1="16" y1="2" x2="16" y2="6" />
                    <line x1="8" y1="2" x2="8" y2="6" />
                    <line x1="3" y1="10" x2="21" y2="10" />
                  </svg>
                }
              />
              <KpiCard
                label="Confirmed"
                value={stats.confirmed}
                accentColor="#17703A"
                icon={
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
                    <polyline points="22 4 12 14.01 9 11.01" />
                  </svg>
                }
              />
              <KpiCard
                label="Cancelled"
                value={stats.cancelled}
                accentColor="#A12632"
                icon={
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="10" />
                    <line x1="15" y1="9" x2="9" y2="15" />
                    <line x1="9" y1="9" x2="15" y2="15" />
                  </svg>
                }
              />
              <KpiCard
                label="Revenue"
                value={fmtMoney(stats.revenue)}
                accentColor="#7A1F3D"
                icon={
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <line x1="12" y1="1" x2="12" y2="23" />
                    <path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
                  </svg>
                }
                subtitle="Booking fee only"
              />
            </div>

            {/* Venue usage + financial */}
            <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
              {/* Venue usage */}
              <section className="lg:col-span-3 rounded-xl border border-[#E3DEE0] bg-white overflow-hidden">
                <header className="border-b border-[#E3DEE0] bg-[rgba(122,31,61,0.06)] px-5 py-3">
                  <h2 className="text-sm font-bold text-[#1F1A1C]">
                    Venue usage
                  </h2>
                  <p className="text-xs text-[#6B6468] mt-0.5">
                    Number of bookings per venue
                  </p>
                </header>

                <div className="p-5">
                  {venueUsage.length === 0 ? (
                    <p className="text-xs text-[#6B6468] py-6 text-center">
                      No venue bookings yet.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {venueUsage.slice(0, 7).map((v) => {
                        const pct = (v.count / maxVenueCount) * 100;
                        return (
                          <div key={v.venue_name}>
                            <div className="flex justify-between items-baseline text-xs mb-1.5">
                              <span
                                className="text-[#1F1A1C] font-medium truncate max-w-[260px]"
                                title={v.venue_name}
                              >
                                {v.venue_name}
                              </span>
                              <span className="font-semibold text-[#7A1F3D] ml-2">
                                {v.count}
                              </span>
                            </div>
                            <div className="h-2.5 bg-[#F0EBED] rounded-full overflow-hidden">
                              <div
                                className="h-full bg-gradient-to-r from-[#7A1F3D] to-[#A53B60] rounded-full transition-all duration-500"
                                style={{ width: `${Math.max(3, pct)}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </section>

              {/* Financial summary */}
              <section className="lg:col-span-2 rounded-xl border border-[#E3DEE0] bg-white overflow-hidden">
                <header className="border-b border-[#E3DEE0] bg-[rgba(122,31,61,0.06)] px-5 py-3">
                  <h2 className="text-sm font-bold text-[#1F1A1C]">
                    Financial summary
                  </h2>
                  <p className="text-xs text-[#6B6468] mt-0.5">
                    Payments collected and refunded
                  </p>
                </header>

                <dl className="p-5 space-y-4 text-sm">
                  <div className="flex justify-between items-baseline gap-3">
                    <dt className="text-[#6B6468]">Booking fees collected</dt>
                    <dd className="font-bold text-[#1F1A1C] text-right whitespace-nowrap">
                      {fmtMoney(financial.bookingFees)}
                    </dd>
                  </div>
                  <div className="flex justify-between items-baseline gap-3">
                    <dt className="text-[#6B6468]">Deposits collected</dt>
                    <dd className="font-bold text-[#1F1A1C] text-right whitespace-nowrap">
                      {fmtMoney(financial.deposits)}
                    </dd>
                  </div>
                  <div className="flex justify-between items-baseline gap-3">
                    <dt className="text-[#6B6468]">Refunds processed</dt>
                    <dd className="font-bold text-[#A12632] text-right whitespace-nowrap">
                      {fmtMoney(financial.refunds)}
                    </dd>
                  </div>
                  <div className="border-t border-[#E3DEE0] pt-4">
                    <dt className="text-[#6B6468] text-xs mb-1">Most booked venue</dt>
                    <dd
                      className="font-semibold text-[#7A1F3D] text-base truncate"
                      title={financial.mostBooked}
                    >
                      {financial.mostBooked}
                    </dd>
                  </div>
                </dl>
              </section>
            </div>
          </>
        )}
      </main>

      <ProfileModal
        isOpen={isProfileOpen}
        onClose={() => setIsProfileOpen(false)}
      />
    </div>
  );
}

function KpiCard({ label, value, accentColor, icon, subtitle }) {
  return (
    <div className="rounded-xl border border-[#E3DEE0] bg-white p-4 relative overflow-hidden">
      <div className="flex items-center justify-between mb-2">
        <p className="text-[11px] font-semibold text-[#6B6468] uppercase tracking-wider">
          {label}
        </p>
        <span
          className="flex h-7 w-7 items-center justify-center rounded-md"
          style={{ backgroundColor: `${accentColor}15`, color: accentColor }}
        >
          {icon}
        </span>
      </div>
      <p className="text-xl md:text-2xl font-bold leading-tight" style={{ color: accentColor }}>
        {value}
      </p>
      {subtitle && (
        <p className="mt-0.5 text-[10px] text-[#6B6468]">{subtitle}</p>
      )}
    </div>
  );
}