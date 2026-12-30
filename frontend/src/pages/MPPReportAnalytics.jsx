import { useEffect, useMemo, useRef, useState } from 'react';
import html2canvas from 'html2canvas-pro';
import jsPDF from 'jspdf';
import { supabase } from '../supabaseClient';
import MPPSidebar from '../components/MPPSidebar';
import ProfileModal from '../components/ProfileModal';
import { Link } from 'react-router-dom';

const REVENUE_BOOKING_STATUSES = ['confirmed', 'refunded'];

function addHeaderToCanvas(sourceCanvas, title, subtitle) {
  const scale = 2;
  const marginX = 24 * scale;
  const paddingX = 16 * scale;
  const paddingTop = 48 * scale;
  const paddingBottom = 14 * scale;
  const titleFontSize = 18 * scale;
  const subtitleFontSize = 12 * scale;
  const titleLineHeight = 24 * scale;
  const subtitleLineHeight = 16 * scale;
  const borderGap = 8 * scale;
  const borderThickness = 1 * scale;

  const headerHeight =
    paddingTop + titleLineHeight + subtitleLineHeight + paddingBottom + borderGap;

  const out = document.createElement('canvas');
  out.width = sourceCanvas.width + marginX * 2;
  out.height = sourceCanvas.height + headerHeight + marginX;

  const ctx = out.getContext('2d');
  if (!ctx) return sourceCanvas;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, out.width, out.height);

  ctx.textBaseline = 'top';
  ctx.fillStyle = '#1F1A1C';
  ctx.font = `700 ${titleFontSize}px system-ui, -apple-system, sans-serif`;
  ctx.fillText(title, marginX + paddingX, paddingTop);

  ctx.fillStyle = '#6B6468';
  ctx.font = `400 ${subtitleFontSize}px system-ui, -apple-system, sans-serif`;
  ctx.fillText(subtitle, marginX + paddingX, paddingTop + titleLineHeight);

  ctx.strokeStyle = '#E3DEE0';
  ctx.lineWidth = borderThickness;
  ctx.beginPath();
  ctx.moveTo(marginX + paddingX, headerHeight - borderGap);
  ctx.lineTo(out.width - marginX - paddingX, headerHeight - borderGap);
  ctx.stroke();

  ctx.drawImage(sourceCanvas, marginX, headerHeight);

  return out;
}

function sliceCanvasToA4Pages(canvas, pageWmm = 210, pageHmm = 297, maxWidthPx = 1200) {
  const ratio = pageWmm / pageHmm;
  const pageHeightPx = Math.round(canvas.width / ratio);
  const pages = [];
  const scaleDown = Math.min(1, maxWidthPx / canvas.width);
  const outW = Math.round(canvas.width * scaleDown);
  const outH = Math.round(pageHeightPx * scaleDown);

  let y = 0;
  while (y < canvas.height) {
    const sliceH = Math.min(pageHeightPx, canvas.height - y);
    const pageCanvas = document.createElement('canvas');
    pageCanvas.width = outW;
    pageCanvas.height = outH;
    const ctx = pageCanvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, outW, outH);
    ctx.drawImage(
      canvas,
      0,
      y,
      canvas.width,
      sliceH,
      0,
      0,
      outW,
      Math.round(sliceH * scaleDown)
    );
    pages.push(pageCanvas);
    y += sliceH;
  }
  return pages;
}

export default function MPPReportAnalytics() {
  const reportRef = useRef(null);
  const previewStageRef = useRef(null);
  const previewRafRef = useRef(null);

  const [bookings, setBookings] = useState([]);
  const [payments, setPayments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  const [previewPages, setPreviewPages] = useState([]);
  const [previewIndex, setPreviewIndex] = useState(0);
  const [previewZoom, setPreviewZoom] = useState(1);

  const [filterPeriod, setFilterPeriod] = useState('all');
  const [filterVenue, setFilterVenue] = useState('all');
  const [filterUserType, setFilterUserType] = useState('all');

  const [monthlyHalf, setMonthlyHalf] = useState(() => {
    const now = new Date();
    return now.getMonth() < 6 ? 'jan-jun' : 'jul-dec';
  });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [bRes, pRes] = await Promise.all([
          supabase.from('bookings').select(`
            booking_id, status, quoted_rate, quoted_deposit, venue_id, submitted_at, start_time,
            venues ( venue_name ),
            profiles!bookings_profile_id_fkey ( role )
          `),
          supabase.from('payments').select('payment_id, amount, payment_status, booking_id'),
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

  useEffect(() => {
    if (previewPages.length === 0) setPreviewZoom(1);
  }, [previewPages.length]);

  useEffect(() => {
    const el = previewStageRef.current;
    if (!el) return undefined;

    const onWheel = (e) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.1 : -0.1;
      if (previewRafRef.current) return;
      previewRafRef.current = requestAnimationFrame(() => {
        previewRafRef.current = null;
        setPreviewZoom((z) => Math.min(4, Math.max(0.5, +(z + delta).toFixed(2))));
      });
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [previewPages.length]);

  const baseFilteredBookings = useMemo(() => {
    let result = bookings;
    if (filterVenue !== 'all') result = result.filter((b) => b.venues?.venue_name === filterVenue);
    if (filterUserType !== 'all') result = result.filter((b) => b.profiles?.role === filterUserType);
    return result;
  }, [bookings, filterVenue, filterUserType]);

  const periodFilteredBookings = useMemo(() => {
    if (filterPeriod === 'all') return baseFilteredBookings;
    const now = new Date();
    let cutoff;
    if (filterPeriod === 'month') cutoff = new Date(now.getFullYear(), now.getMonth(), 1);
    else if (filterPeriod === '3months') cutoff = new Date(now.getFullYear(), now.getMonth() - 3, 1);
    else if (filterPeriod === 'year') cutoff = new Date(now.getFullYear(), 0, 1);
    if (!cutoff) return baseFilteredBookings;
    return baseFilteredBookings.filter((b) => new Date(b.submitted_at) >= cutoff);
  }, [baseFilteredBookings, filterPeriod]);

  const venueUsageBookings = useMemo(() => {
    if (filterPeriod === 'all') return baseFilteredBookings;
    const now = new Date();
    let start, end;
    if (filterPeriod === 'month') {
      start = new Date(now.getFullYear(), now.getMonth(), 1);
      end = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    } else if (filterPeriod === '3months') {
      start = new Date(now.getFullYear(), now.getMonth() - 3, 1);
      end = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    } else if (filterPeriod === 'year') {
      start = new Date(now.getFullYear(), 0, 1);
      end = new Date(now.getFullYear() + 1, 0, 1);
    }
    if (!start || !end) return baseFilteredBookings;
    return baseFilteredBookings.filter((b) => {
      const t = new Date(b.start_time).getTime();
      return t >= start.getTime() && t < end.getTime();
    });
  }, [baseFilteredBookings, filterPeriod]);

  const uniqueVenues = useMemo(
    () => [...new Set(bookings.map((b) => b.venues?.venue_name).filter(Boolean))].sort(),
    [bookings]
  );

  const hasActiveFilters =
    filterPeriod !== 'all' || filterVenue !== 'all' || filterUserType !== 'all';

  const makePaymentStatusLookup = (scopedBookings) => {
    const scopedIds = new Set(scopedBookings.map((b) => b.booking_id));
    const verifiedIds = new Set();
    const refundedIds = new Set();
    const paidIds = new Set();
    payments.forEach((p) => {
      if (!scopedIds.has(p.booking_id)) return;
      if (p.payment_status === 'verified') {
        verifiedIds.add(p.booking_id);
        paidIds.add(p.booking_id);
      } else if (p.payment_status === 'refunded') {
        refundedIds.add(p.booking_id);
        paidIds.add(p.booking_id);
      }
    });
    return { verifiedIds, refundedIds, paidIds };
  };

  const monthlyBreakdown = useMemo(() => {
    const now = new Date();
    const year = now.getFullYear();
    const startMonth = monthlyHalf === 'jan-jun' ? 0 : 6;
    const months = [];
    for (let i = 0; i < 6; i++) {
      const monthIndex = startMonth + i;
      const start = new Date(year, monthIndex, 1);
      const end = new Date(year, monthIndex + 1, 1);
      months.push({
        key: `${year}-${String(monthIndex + 1).padStart(2, '0')}`,
        label: start.toLocaleString('en-MY', { month: 'short', year: 'numeric' }),
        start,
        end,
      });
    }
    return months.map((m) => {
      const monthBookings = periodFilteredBookings.filter((b) => {
        const t = new Date(b.submitted_at).getTime();
        return t >= m.start.getTime() && t < m.end.getTime();
      });
      const total = monthBookings.length;
      const confirmed = monthBookings.filter((b) =>
        REVENUE_BOOKING_STATUSES.includes(b.status)
      ).length;

      const { verifiedIds, paidIds } = makePaymentStatusLookup(monthBookings);

      const revenue = monthBookings
        .filter((b) => REVENUE_BOOKING_STATUSES.includes(b.status) && paidIds.has(b.booking_id))
        .reduce((sum, b) => sum + Number(b.quoted_rate || 0), 0);

      const depositHeld = monthBookings
        .filter((b) => b.status === 'confirmed' && verifiedIds.has(b.booking_id))
        .reduce((sum, b) => sum + Number(b.quoted_deposit || 0), 0);

      return { ...m, total, confirmed, revenue, depositHeld };
    });
  }, [periodFilteredBookings, payments, monthlyHalf]);

  const monthlyTotals = useMemo(() => {
    return monthlyBreakdown.reduce(
      (acc, m) => ({
        total: acc.total + m.total,
        confirmed: acc.confirmed + m.confirmed,
        revenue: acc.revenue + m.revenue,
        depositHeld: acc.depositHeld + m.depositHeld,
      }),
      { total: 0, confirmed: 0, revenue: 0, depositHeld: 0 }
    );
  }, [monthlyBreakdown]);

  const stats = useMemo(() => {
    const scopedBookings = periodFilteredBookings;
    const total = scopedBookings.length;
    const confirmed = scopedBookings.filter((b) =>
      REVENUE_BOOKING_STATUSES.includes(b.status)
    ).length;
    const cancelled = scopedBookings.filter((b) =>
      ['expired', 'rejected', 'cancelled'].includes(b.status)
    ).length;

    const { paidIds } = makePaymentStatusLookup(scopedBookings);
    const revenue = scopedBookings
      .filter((b) => REVENUE_BOOKING_STATUSES.includes(b.status) && paidIds.has(b.booking_id))
      .reduce((sum, b) => sum + Number(b.quoted_rate || 0), 0);

    return { total, confirmed, cancelled, revenue };
  }, [periodFilteredBookings, payments]);

  const venueUsage = useMemo(() => {
    const counts = new Map();
    venueUsageBookings.forEach((b) => {
      const name = b.venues?.venue_name || 'Unknown';
      counts.set(name, (counts.get(name) || 0) + 1);
    });
    return [...counts.entries()]
      .map(([venue_name, count]) => ({ venue_name, count }))
      .sort((a, b) => b.count - a.count);
  }, [venueUsageBookings]);

  const maxVenueCount = useMemo(
    () => Math.max(1, ...venueUsage.map((v) => v.count)),
    [venueUsage]
  );

  const financial = useMemo(() => {
    const scopedBookings = periodFilteredBookings;
    const { verifiedIds, refundedIds, paidIds } = makePaymentStatusLookup(scopedBookings);

    const bookingFees = scopedBookings
      .filter((b) => REVENUE_BOOKING_STATUSES.includes(b.status) && paidIds.has(b.booking_id))
      .reduce((s, b) => s + Number(b.quoted_rate || 0), 0);

    const depositsNotRefunded = scopedBookings
      .filter((b) => b.status === 'confirmed' && verifiedIds.has(b.booking_id))
      .reduce((s, b) => s + Number(b.quoted_deposit || 0), 0);

    const refunds = scopedBookings
      .filter((b) => refundedIds.has(b.booking_id))
      .reduce((s, b) => s + Number(b.quoted_deposit || 0), 0);

    const depositsCollected = depositsNotRefunded + refunds;

    const mostBooked = venueUsage[0]?.venue_name || '—';
    return { bookingFees, depositsCollected, depositsNotRefunded, refunds, mostBooked };
  }, [periodFilteredBookings, payments, venueUsage]);

  const fmtMoney = (n) =>
    `RM ${Number(n || 0).toLocaleString('en-MY', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;

  const currentPreviewSrc = useMemo(
    () =>
      previewPages[previewIndex]
        ? previewPages[previewIndex].toDataURL('image/jpeg', 0.95)
        : '',
    [previewPages, previewIndex]
  );

  const handleExportPDF = async () => {
    const el = reportRef.current;
    if (!el) return;

    try {
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

      const raw = await html2canvas(el, {
        scale: 2,
        useCORS: true,
        backgroundColor: '#ffffff',
        scrollY: 0,
        scrollX: 0,
        width: el.scrollWidth,
        height: el.scrollHeight,
      });

      const headerTitle = 'Reports & Analytics';
      const headerSubtitle =
        `Period: ${filterPeriod} · Venue: ${filterVenue} · User type: ${filterUserType}` +
        ` · Exported: ${new Date().toLocaleDateString('en-MY')}`;

      const withHeader = addHeaderToCanvas(raw, headerTitle, headerSubtitle);
      const pages = sliceCanvasToA4Pages(withHeader, 210, 297);
      setPreviewPages(pages);
      setPreviewIndex(0);
    } catch (err) {
      console.error('PDF export failed:', err);
      alert('Failed to export PDF: ' + (err?.message || err));
    }
  };

  const downloadFromPreview = () => {
    if (!previewPages.length) return;

    const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
    const pageW = pdf.internal.pageSize.getWidth();
    const pageH = pdf.internal.pageSize.getHeight();

    previewPages.forEach((canvas, i) => {
      if (i > 0) pdf.addPage();
      const imgData = canvas.toDataURL('image/jpeg', 0.95);
      pdf.addImage(imgData, 'JPEG', 0, 0, pageW, pageH);
    });

    pdf.save(`reports-analytics-${new Date().toISOString().slice(0, 10)}.pdf`);
    setPreviewPages([]);
  };

  return (
    <div className="flex h-screen bg-[#F6F4F5] overflow-hidden relative">
      <MPPSidebar
        isMobileMenuOpen={isMobileMenuOpen}
        setIsMobileMenuOpen={setIsMobileMenuOpen}
        setIsProfileOpen={setIsProfileOpen}
      />

      <main className="flex-1 min-w-0 overflow-y-auto">
        <div className="p-4 md:p-10">
          <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4 mb-6">
            <div>
              <h1 className="text-2xl md:text-[28px] font-bold text-[#1F1A1C]">
                Reports &amp; Analytics
              </h1>
              <p className="mt-1 text-sm text-[#6B6468]">
                Monitor booking activity, venue usage and financial performance
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Link
                to="/mpp-dashboard/reports/view"
                className="inline-flex items-center gap-2 h-10 px-5 rounded-lg border border-[#7A1F3D] bg-white text-[#7A1F3D] text-sm font-semibold hover:bg-[#FAF3F6] cursor-pointer transition-colors"
              >
                View detailed reports →
              </Link>
              <button
                onClick={handleExportPDF}
                className="inline-flex items-center gap-2 h-10 px-5 rounded-lg bg-[#7A1F3D] text-white text-sm font-semibold hover:bg-[#651830] cursor-pointer shadow-sm transition-colors"
              >
                Export PDF
              </button>
            </div>
          </div>

          <div ref={reportRef} className="report-export-root">
            <div className="rounded-xl border border-[#E3DEE0] bg-white p-4 mb-6">
              <div className="flex flex-wrap items-end gap-4">
                <div className="flex-1 min-w-[140px]">
                  <label className="block text-[10px] font-semibold text-[#6B6468] uppercase tracking-wider mb-1.5">
                    Period
                  </label>
                  <select
                    value={filterPeriod}
                    onChange={(e) => setFilterPeriod(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-[#E3DEE0] bg-white text-[13px] text-[#1F1A1C] outline-none focus:border-[#7A1F3D] cursor-pointer"
                  >
                    <option value="all">All time</option>
                    <option value="month">This month</option>
                    <option value="3months">Last 3 months</option>
                    <option value="year">This year</option>
                  </select>
                </div>
                <div className="flex-1 min-w-[140px]">
                  <label className="block text-[10px] font-semibold text-[#6B6468] uppercase tracking-wider mb-1.5">
                    Venue
                  </label>
                  <select
                    value={filterVenue}
                    onChange={(e) => setFilterVenue(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-[#E3DEE0] bg-white text-[13px] text-[#1F1A1C] outline-none focus:border-[#7A1F3D] cursor-pointer"
                  >
                    <option value="all">All venues</option>
                    {uniqueVenues.map((v) => (
                      <option key={v} value={v}>{v}</option>
                    ))}
                  </select>
                </div>
                <div className="flex-1 min-w-[140px]">
                  <label className="block text-[10px] font-semibold text-[#6B6468] uppercase tracking-wider mb-1.5">
                    User type
                  </label>
                  <select
                    value={filterUserType}
                    onChange={(e) => setFilterUserType(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-[#E3DEE0] bg-white text-[13px] text-[#1F1A1C] outline-none focus:border-[#7A1F3D] cursor-pointer"
                  >
                    <option value="all">All users</option>
                    <option value="student">Students</option>
                    <option value="club_representative">Clubs</option>
                  </select>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setFilterPeriod('all');
                    setFilterVenue('all');
                    setFilterUserType('all');
                  }}
                  disabled={!hasActiveFilters}
                  className="h-9 px-4 rounded-lg border border-[#E3DEE0] bg-white text-[12px] font-semibold text-[#7A1F3D] hover:bg-[#FAF3F6] cursor-pointer disabled:text-[#6B6468] disabled:cursor-not-allowed disabled:hover:bg-white transition-colors"
                >
                  Reset
                </button>
              </div>
              {hasActiveFilters && (
                <p className="mt-3 pt-3 border-t border-[#E3DEE0] text-[11px] text-[#6B6468]">
                  Showing <strong className="text-[#1F1A1C]">{periodFilteredBookings.length}</strong> of{' '}
                  <strong className="text-[#1F1A1C]">{bookings.length}</strong> bookings
                </p>
              )}
            </div>

            {loading && (
              <div className="rounded-xl border border-[#E3DEE0] bg-white p-10 text-center">
                <div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-[#7A1F3D] border-t-transparent" />
                <p className="mt-3 text-sm text-[#6B6468]">Loading analytics…</p>
              </div>
            )}

            {!loading && error && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-red-700">
                <p className="text-sm font-semibold">Error loading analytics</p>
                <p className="mt-1 text-xs">{error}</p>
              </div>
            )}

            {!loading && !error && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
                  <KpiCard label="Total bookings" value={stats.total} accentColor="#7A1F3D" />
                  <KpiCard label="Confirmed" value={stats.confirmed} accentColor="#17703A" />
                  <KpiCard label="Cancelled" value={stats.cancelled} accentColor="#A12632" />
                  <KpiCard
                    label="Revenue"
                    value={fmtMoney(stats.revenue)}
                    accentColor="#7A1F3D"
                    subtitle="Booking fee only"
                  />
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-5 gap-6 mb-6">
                  <section className="lg:col-span-3 rounded-xl border border-[#E3DEE0] bg-white overflow-hidden">
                    <header className="border-b border-[#E3DEE0] bg-[rgba(122,31,61,0.06)] px-5 py-3">
                      <h2 className="text-sm font-bold text-[#1F1A1C]">Venue usage</h2>
                      <p className="text-xs text-[#6B6468] mt-0.5">Events scheduled per venue</p>
                    </header>
                    <div className="p-5">
                      {venueUsage.length === 0 ? (
                        <p className="text-xs text-[#6B6468] py-6 text-center">
                          No venue bookings in this period.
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

                  <section className="lg:col-span-2 rounded-xl border border-[#E3DEE0] bg-white overflow-hidden">
                    <header className="border-b border-[#E3DEE0] bg-[rgba(122,31,61,0.06)] px-5 py-3">
                      <h2 className="text-sm font-bold text-[#1F1A1C]">Financial summary</h2>
                      <p className="text-xs text-[#6B6468] mt-0.5">Payments collected and refunded</p>
                    </header>

                    <dl className="p-5 space-y-4 text-sm">
                      <div className="space-y-3">
                        <p className="text-[10px] font-semibold text-[#6B6468] uppercase tracking-wider">
                          Revenue
                        </p>
                        <div className="flex justify-between items-baseline gap-3">
                          <dt className="text-[#1F1A1C] font-semibold">Booking fees collected</dt>
                          <dd className="font-bold text-[#7A1F3D] text-base text-right whitespace-nowrap">
                            {fmtMoney(financial.bookingFees)}
                          </dd>
                        </div>
                        <p className="text-[11px] text-[#6B6468] -mt-1">
                          Non-refundable rental fees
                        </p>
                      </div>

                      <div className="space-y-3 border-t border-[#E3DEE0] pt-4">
                        <p className="text-[10px] font-semibold text-[#6B6468] uppercase tracking-wider">
                          Deposits
                        </p>
                        <div className="flex justify-between items-baseline gap-3">
                          <dt className="text-[#6B6468]">Deposits collected</dt>
                          <dd className="font-semibold text-[#1F1A1C] text-right whitespace-nowrap">
                            {fmtMoney(financial.depositsCollected)}
                          </dd>
                        </div>
                        <div className="flex justify-between items-baseline gap-3 pl-3 border-l-2 border-[#F2B705]">
                          <dt className="text-[#8A6D00] flex items-center gap-1.5">
                            <span className="inline-block h-1.5 w-1.5 rounded-full bg-[#F2B705]" />
                            Deposit to be refunded
                          </dt>
                          <dd className="font-semibold text-[#8A6D00] text-right whitespace-nowrap">
                            {fmtMoney(financial.depositsNotRefunded)}
                          </dd>
                        </div>
                        <div className="flex justify-between items-baseline gap-3">
                          <dt className="text-[#6B6468]">Refunds processed</dt>
                          <dd className="font-semibold text-[#A12632] text-right whitespace-nowrap">
                            {fmtMoney(financial.refunds)}
                          </dd>
                        </div>
                      </div>

                      <div className="border-t border-[#E3DEE0] pt-4">
                        <div className="rounded-lg bg-[#FAF3F6] border border-[#E3DEE0] p-3">
                          <p className="text-[10px] font-semibold text-[#6B6468] uppercase tracking-wider mb-1.5">
                            Most booked venue
                          </p>
                          <p
                            className="font-bold text-[#7A1F3D] text-base truncate"
                            title={financial.mostBooked}
                          >
                            {financial.mostBooked}
                          </p>
                        </div>
                      </div>
                    </dl>
                  </section>
                </div>

                <section className="rounded-xl border border-[#E3DEE0] bg-white overflow-hidden">
                  <header className="border-b border-[#E3DEE0] bg-[rgba(122,31,61,0.06)] px-5 py-4 flex items-center justify-between gap-3 flex-wrap">
                    <div>
                      <h2 className="text-base font-bold text-[#1F1A1C]">
                        Monthly breakdown
                      </h2>
                      <p className="text-xs text-[#6B6468] mt-0.5">
                        Bookings, revenue and deposit pending refund per month
                      </p>
                    </div>

                    <div className="inline-flex items-center rounded-lg border border-[#E3DEE0] bg-white p-1 w-[200px]">
                      <button
                        type="button"
                        onClick={() => setMonthlyHalf('jan-jun')}
                        className={`flex-1 px-3 py-1.5 text-[11px] font-semibold rounded-md transition-all cursor-pointer text-center ${
                          monthlyHalf === 'jan-jun'
                            ? 'bg-[#7A1F3D] text-white shadow-sm'
                            : 'text-[#6B6468] hover:bg-[#FAF3F6]'
                        }`}
                      >
                        Jan–Jun
                      </button>
                      <button
                        type="button"
                        onClick={() => setMonthlyHalf('jul-dec')}
                        className={`flex-1 px-3 py-1.5 text-[11px] font-semibold rounded-md transition-all cursor-pointer text-center ${
                          monthlyHalf === 'jul-dec'
                            ? 'bg-[#7A1F3D] text-white shadow-sm'
                            : 'text-[#6B6468] hover:bg-[#FAF3F6]'
                        }`}
                      >
                        Jul–Dec
                      </button>
                    </div>
                  </header>

                  <div className="overflow-x-auto">
                    <table className="w-full table-fixed text-sm">
                      <colgroup>
                        <col className="w-[20%]" />
                        <col className="w-[18%]" />
                        <col className="w-[18%]" />
                        <col className="w-[22%]" />
                        <col className="w-[22%]" />
                      </colgroup>
                      <thead>
                        <tr className="border-b border-[#E3DEE0] bg-[#FAF9FA]">
                          <th className="px-6 py-3.5 text-left text-[11px] font-semibold text-[#6B6468] uppercase tracking-wider">
                            Month
                          </th>
                          <th className="px-6 py-3.5 text-right text-[11px] font-semibold text-[#6B6468] uppercase tracking-wider">
                            Total bookings
                          </th>
                          <th className="px-6 py-3.5 text-right text-[11px] font-semibold text-[#6B6468] uppercase tracking-wider">
                            Confirmed
                          </th>
                          <th className="px-6 py-3.5 text-right text-[11px] font-semibold text-[#6B6468] uppercase tracking-wider">
                            Revenue
                          </th>
                          <th
                            className="px-6 py-3.5 text-right text-[11px] font-semibold text-[#6B6468] uppercase tracking-wider"
                            title="Deposits paid but not yet refunded"
                          >
                            Deposit to be refunded
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {monthlyBreakdown.map((m, idx) => (
                          <tr
                            key={m.key}
                            className={`border-b border-[#E3DEE0] last:border-b-0 transition-colors hover:bg-[#FAF9FA] ${
                              idx % 2 === 1 ? 'bg-[#FCFBFC]' : ''
                            }`}
                          >
                            <td className="px-6 py-3.5 text-[#1F1A1C] font-semibold">
                              {m.label}
                            </td>
                            <td className="px-6 py-3.5 text-right text-[#1F1A1C] tabular-nums">
                              {m.total}
                            </td>
                            <td className="px-6 py-3.5 text-right text-[#1F1A1C] tabular-nums">
                              {m.confirmed}
                            </td>
                            <td className="px-6 py-3.5 text-right font-semibold text-[#7A1F3D] whitespace-nowrap tabular-nums">
                              {fmtMoney(m.revenue)}
                            </td>
                            <td className="px-6 py-3.5 text-right font-semibold text-[#8A6D00] whitespace-nowrap tabular-nums">
                              {fmtMoney(m.depositHeld)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr className="border-t-2 border-[#7A1F3D]/30 bg-[#FAF3F6]">
                          <td className="px-6 py-4 text-sm font-bold text-[#7A1F3D]">
                            Total
                          </td>
                          <td className="px-6 py-4 text-right text-sm font-bold text-[#7A1F3D] tabular-nums">
                            {monthlyTotals.total}
                          </td>
                          <td className="px-6 py-4 text-right text-sm font-bold text-[#7A1F3D] tabular-nums">
                            {monthlyTotals.confirmed}
                          </td>
                          <td className="px-6 py-4 text-right text-sm font-bold text-[#7A1F3D] whitespace-nowrap tabular-nums">
                            {fmtMoney(monthlyTotals.revenue)}
                          </td>
                          <td className="px-6 py-4 text-right text-sm font-bold text-[#8A6D00] whitespace-nowrap tabular-nums">
                            {fmtMoney(monthlyTotals.depositHeld)}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </section>
              </>
            )}
          </div>
        </div>
      </main>

      {previewPages.length > 0 && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-4xl h-[86vh] rounded-2xl bg-white shadow-2xl overflow-hidden flex flex-col">
            <div className="flex items-center justify-between border-b border-[#E3DEE0] px-5 py-3 shrink-0">
              <div>
                <h2 className="text-base font-bold text-[#1F1A1C]">Print Preview</h2>
                <p className="text-xs text-[#6B6468]">
                  A4 Portrait · {previewPages.length} {previewPages.length === 1 ? 'page' : 'pages'} · {Math.round(previewZoom * 100)}%
                </p>
              </div>
              <button
                onClick={() => setPreviewPages([])}
                className="rounded-full p-1 text-[#6B6468] hover:bg-gray-100 hover:text-[#A12632] cursor-pointer"
                aria-label="Close"
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>

            <div className="flex-1 min-h-0 flex overflow-hidden">
              <div ref={previewStageRef} className="pdf-preview-stage">
                <div
                  className="pdf-preview-sheet"
                  style={{ height: `${previewZoom * 100}%`, width: 'auto' }}
                >
                  <img
                    src={currentPreviewSrc}
                    alt={`PDF preview page ${previewIndex + 1}`}
                  />
                </div>
              </div>

              <aside className="w-[280px] shrink-0 border-l border-[#E3DEE0] bg-white p-5 flex flex-col overflow-y-auto">
                <div>
                  <p className="text-[11px] font-semibold text-[#6B6468] uppercase tracking-wider">
                    Page
                  </p>
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setPreviewIndex((i) => Math.max(0, i - 1))}
                      disabled={previewIndex === 0}
                      className="h-8 w-8 rounded-md border border-[#E3DEE0] bg-white text-sm font-semibold text-[#1F1A1C] hover:bg-[#FAF3F6] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer flex items-center justify-center"
                    >
                      ‹
                    </button>
                    <span className="text-sm font-semibold text-[#1F1A1C]">
                      {previewIndex + 1} / {previewPages.length}
                    </span>
                    <button
                      type="button"
                      onClick={() => setPreviewIndex((i) => Math.min(previewPages.length - 1, i + 1))}
                      disabled={previewIndex >= previewPages.length - 1}
                      className="h-8 w-8 rounded-md border border-[#E3DEE0] bg-white text-sm font-semibold text-[#1F1A1C] hover:bg-[#FAF3F6] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer flex items-center justify-center"
                    >
                      ›
                    </button>
                  </div>
                </div>

                <div className="mt-5 border-t border-[#E3DEE0] pt-4">
                  <p className="text-[11px] font-semibold text-[#6B6468] uppercase tracking-wider">
                    Filters applied
                  </p>
                  <dl className="mt-2 space-y-1.5 text-xs">
                    <div className="flex justify-between">
                      <dt className="text-[#6B6468]">Period</dt>
                      <dd className="font-semibold text-[#1F1A1C]">{filterPeriod}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-[#6B6468]">Venue</dt>
                      <dd className="font-semibold text-[#1F1A1C]">{filterVenue}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-[#6B6468]">User type</dt>
                      <dd className="font-semibold text-[#1F1A1C]">{filterUserType}</dd>
                    </div>
                  </dl>
                </div>

                <div className="mt-auto border-t border-[#E3DEE0] pt-4 flex flex-col gap-2">
                  <button
                    onClick={downloadFromPreview}
                    className="w-full rounded-lg bg-[#7A1F3D] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#651830] cursor-pointer"
                  >
                    Save as PDF
                  </button>
                  <button
                    onClick={() => setPreviewPages([])}
                    className="w-full rounded-lg border border-[#E3DEE0] bg-white px-4 py-2.5 text-sm font-semibold text-[#1F1A1C] hover:bg-gray-50 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </aside>
            </div>
          </div>
        </div>
      )}

      <ProfileModal
        isOpen={isProfileOpen}
        onClose={() => setIsProfileOpen(false)}
      />
    </div>
  );
}

function KpiCard({ label, value, accentColor, subtitle }) {
  return (
    <div className="rounded-xl border border-[#E3DEE0] bg-white p-4">
      <p className="text-[11px] font-semibold text-[#6B6468] uppercase tracking-wider">
        {label}
      </p>
      <p className="mt-2 text-xl md:text-2xl font-bold leading-tight" style={{ color: accentColor }}>
        {value}
      </p>
      {subtitle && <p className="mt-0.5 text-[10px] text-[#6B6468]">{subtitle}</p>}
    </div>
  );
}