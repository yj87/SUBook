import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  ArcElement,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
} from 'chart.js';
import { Bar, Doughnut, Line } from 'react-chartjs-2';
import html2canvas from 'html2canvas-pro';
import jsPDF from 'jspdf';
import { supabase } from '../supabaseClient';
import MPPSidebar from '../components/MPPSidebar';
import ProfileModal from '../components/ProfileModal';

const barDataLabelsPlugin = {
  id: 'barDataLabels',
  afterDatasetsDraw(chart) {
    const { ctx } = chart;
    const opts = chart.options.plugins?.barDataLabels;
    if (!opts || opts.display === false) return;

    ctx.save();
    ctx.font = opts.font || '600 11px system-ui, sans-serif';
    ctx.textBaseline = 'middle';

    chart.data.datasets.forEach((dataset, datasetIndex) => {
      const meta = chart.getDatasetMeta(datasetIndex);
      if (meta.hidden || meta.type !== 'bar') return;

      meta.data.forEach((element, index) => {
        const raw = dataset.data[index];
        if (raw == null || raw === 0) return;

        const value = opts.formatter ? opts.formatter(raw) : raw;
        const color =
          opts.color || dataset.borderColor || dataset.backgroundColor || '#1F1A1C';
        ctx.fillStyle = color;

        const { x, y } = element.getProps(['x', 'y'], true);
        if (chart.options.indexAxis === 'y') {
          ctx.textAlign = 'left';
          ctx.fillText(value, x + 6, y);
        } else {
          ctx.textAlign = 'center';
          ctx.fillText(value, x, y - 8);
        }
      });
    });

    ctx.restore();
  },
};

ChartJS.register(
  CategoryScale,
  LinearScale,
  BarElement,
  ArcElement,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
  barDataLabelsPlugin
);

const MONTH_NAMES = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

const STATUS_LIST = [
  { key: 'pending_approval',          label: 'Pending approval',    color: '#F59E0B' },
  { key: 'approved_awaiting_payment', label: 'Awaiting payment',    color: '#3B82F6' },
  { key: 'payment_submitted',         label: 'Payment submitted',   color: '#06B6D4' },
  { key: 'confirmed',                 label: 'Confirmed',           color: '#10B981' },
  { key: 'rejected',                  label: 'Rejected',            color: '#EF4444' },
  { key: 'expired',                   label: 'Expired',             color: '#6B7280' },
  { key: 'refunded',                  label: 'Refunded',            color: '#8B5CF6' },
];

const TABS = [
  { key: 'status', label: 'Booking Status' },
  { key: 'venue', label: 'Venue Usage' },
  { key: 'financial', label: 'Financial' },
];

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

export default function MPPReportView() {
  const navigate = useNavigate();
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
  const [pageLabels, setPageLabels] = useState([]);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewIndex, setPreviewIndex] = useState(0);
  const [selectedPages, setSelectedPages] = useState([]);
  const [previewZoom, setPreviewZoom] = useState(1);

  const [activeTab, setActiveTab] = useState('status');
  const [selectedMonth, setSelectedMonth] = useState('all');
  const [selectedYear, setSelectedYear] = useState('all');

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

  const yearOptions = useMemo(() => {
    const set = new Set();
    bookings.forEach((b) => {
      if (b.submitted_at) set.add(b.submitted_at.slice(0, 4));
    });
    return [...set].sort().reverse();
  }, [bookings]);

  const hasMonthYearFilter = selectedMonth !== 'all' || selectedYear !== 'all';

  const scopedBookings = useMemo(() => {
    let result = bookings;
    if (selectedYear !== 'all') {
      result = result.filter((b) => (b.submitted_at || '').startsWith(selectedYear));
    }
    if (selectedMonth !== 'all') {
      const mm = String(selectedMonth).padStart(2, '0');
      result = result.filter((b) => (b.submitted_at || '').slice(5, 7) === mm);
    }
    return result;
  }, [bookings, selectedMonth, selectedYear]);

  const scopedBookingIds = useMemo(
    () => new Set(scopedBookings.map((b) => b.booking_id)),
    [scopedBookings]
  );

  const scopedPayments = useMemo(
    () => payments.filter((p) => scopedBookingIds.has(p.booking_id)),
    [payments, scopedBookingIds]
  );

  const paymentStatusLookup = useMemo(() => {
    const verifiedIds = new Set();
    const refundedIds = new Set();
    const paidIds = new Set();
    scopedPayments.forEach((p) => {
      if (p.payment_status === 'verified') {
        verifiedIds.add(p.booking_id);
        paidIds.add(p.booking_id);
      } else if (p.payment_status === 'refunded') {
        refundedIds.add(p.booking_id);
        paidIds.add(p.booking_id);
      }
    });
    return { verifiedIds, refundedIds, paidIds };
  }, [scopedPayments]);

  const { verifiedIds, paidIds } = paymentStatusLookup;

  const isRevenueEligible = (b) =>
    REVENUE_BOOKING_STATUSES.includes(b.status) && paidIds.has(b.booking_id);

  const trendYear = useMemo(() => {
    if (selectedYear !== 'all') return Number(selectedYear);
    return new Date().getFullYear();
  }, [selectedYear]);

  const trendBookings = useMemo(() => {
    return bookings.filter((b) => (b.submitted_at || '').startsWith(String(trendYear)));
  }, [bookings, trendYear]);

  const trendPaymentStatusLookup = useMemo(() => {
    const trendIds = new Set(trendBookings.map((b) => b.booking_id));
    const verified = new Set();
    const refunded = new Set();
    payments.forEach((p) => {
      if (!trendIds.has(p.booking_id)) return;
      if (p.payment_status === 'verified') verified.add(p.booking_id);
      else if (p.payment_status === 'refunded') refunded.add(p.booking_id);
    });
    return { verifiedIds: verified, refundedIds: refunded };
  }, [trendBookings, payments]);

  const fmtMoney = (n) =>
    `RM ${Number(n || 0).toLocaleString('en-MY', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;

  const filterLabel = useMemo(() => {
    if (selectedMonth === 'all' && selectedYear === 'all') return 'all time';
    if (selectedMonth === 'all') return `Year ${selectedYear}`;
    if (selectedYear === 'all') return `Every ${MONTH_NAMES[selectedMonth - 1]}`;
    return `${MONTH_NAMES[selectedMonth - 1]} ${selectedYear}`;
  }, [selectedMonth, selectedYear]);

  const visiblePages = useMemo(
    () => selectedPages.map((idx) => previewPages[idx]).filter(Boolean),
    [selectedPages, previewPages]
  );

  const safePreviewIndex = Math.min(previewIndex, Math.max(0, visiblePages.length - 1));

  const currentPreviewSrc = useMemo(
    () =>
      visiblePages[safePreviewIndex]
        ? visiblePages[safePreviewIndex].toDataURL('image/jpeg', 0.95)
        : '',
    [visiblePages, safePreviewIndex]
  );

  const captureAllPages = async () => {
    const el = reportRef.current;
    if (!el) return;

    const prevAnim = ChartJS.defaults.animation;
    ChartJS.defaults.animation = false;

    setPreviewLoading(true);
    const originalTab = activeTab;

    try {
      const canvases = [];
      const labels = [];

      for (const tab of TABS) {
        setActiveTab(tab.key);
        await new Promise((r) => setTimeout(r, 400));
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

        const headerTitle = 'Detailed Reports';
        const headerSubtitle =
          `Period: ${filterLabel} · Exported: ${new Date().toLocaleDateString('en-MY')}`;

        const withHeader = addHeaderToCanvas(raw, headerTitle, headerSubtitle);
        const pages = sliceCanvasToA4Pages(withHeader, 210, 297);
        pages.forEach((p) => {
          canvases.push(p);
          labels.push(tab.label);
        });
      }

      setPreviewPages(canvases);
      setPageLabels(labels);
      setSelectedPages(canvases.map((_, i) => i));
      setPreviewIndex(0);
    } catch (err) {
      console.error('PDF export failed:', err);
      alert('Failed to export PDF: ' + (err?.message || err));
    } finally {
      ChartJS.defaults.animation = prevAnim;
      setActiveTab(originalTab);
      setPreviewLoading(false);
    }
  };

  const handleExportPDF = async () => {
    await captureAllPages();
  };

  const togglePage = (idx) => {
    setSelectedPages((prev) => {
      const next = prev.includes(idx)
        ? prev.filter((i) => i !== idx)
        : [...prev, idx].sort((a, b) => a - b);
      return next;
    });
  };

  const selectAllPages = () => {
    if (selectedPages.length === previewPages.length) {
      setSelectedPages([]);
    } else {
      setSelectedPages(previewPages.map((_, i) => i));
    }
  };

  useEffect(() => {
    if (previewIndex >= visiblePages.length) {
      setPreviewIndex(Math.max(0, visiblePages.length - 1));
    }
  }, [visiblePages.length, previewIndex]);

  const downloadFromPreview = () => {
    if (!visiblePages.length) return;

    const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
    const pageW = pdf.internal.pageSize.getWidth();
    const pageH = pdf.internal.pageSize.getHeight();

    visiblePages.forEach((canvas, i) => {
      if (i > 0) pdf.addPage();
      const imgData = canvas.toDataURL('image/jpeg', 0.95);
      pdf.addImage(imgData, 'JPEG', 0, 0, pageW, pageH);
    });

    pdf.save(`detailed-report-${filterLabel.replace(/\s+/g, '-')}.pdf`);
    setPreviewPages([]);
  };

  const statusBreakdown = useMemo(() => {
    return STATUS_LIST.map((s) => {
      const matching = scopedBookings.filter((b) => b.status === s.key);
      const count = matching.length;
      const pct = scopedBookings.length === 0 ? 0 : (count / scopedBookings.length) * 100;

      const revenue =
        s.key === 'confirmed' || s.key === 'refunded'
          ? matching
              .filter((b) => paidIds.has(b.booking_id))
              .reduce((sum, b) => sum + Number(b.quoted_rate || 0), 0)
          : 0;

      return { ...s, count, pct, revenue };
    });
  }, [scopedBookings, paidIds]);

  const statusTotals = useMemo(() => {
    return statusBreakdown.reduce(
      (acc, s) => ({
        count: acc.count + s.count,
        revenue: acc.revenue + s.revenue,
      }),
      { count: 0, revenue: 0 }
    );
  }, [statusBreakdown]);

  const statusDonutData = useMemo(() => {
    const nonZero = statusBreakdown.filter((s) => s.count > 0);
    return {
      labels: nonZero.map((s) => s.label),
      datasets: [
        {
          data: nonZero.map((s) => s.count),
          backgroundColor: nonZero.map((s) => s.color),
          borderColor: '#fff',
          borderWidth: 2,
        },
      ],
    };
  }, [statusBreakdown]);

  const monthlyTrend = useMemo(() => {
    const counts = Array(12).fill(0);
    trendBookings.forEach((b) => {
      const d = new Date(b.submitted_at);
      if (d.getFullYear() === trendYear) {
        counts[d.getMonth()] += 1;
      }
    });

    const upto = selectedMonth === 'all' ? 11 : Number(selectedMonth) - 1;
    const labels = MONTH_NAMES.slice(0, upto + 1);
    const data = counts.slice(0, upto + 1);

    return {
      labels,
      datasets: [
        {
          label: `Bookings (${trendYear})`,
          data,
          backgroundColor: 'rgba(122, 31, 61, 0.75)',
          borderColor: '#7A1F3D',
          borderWidth: 1,
          borderRadius: 4,
        },
      ],
    };
  }, [trendBookings, trendYear, selectedMonth]);

  const venueBreakdown = useMemo(() => {
    const map = new Map();
    scopedBookings.forEach((b) => {
      const name = b.venues?.venue_name || 'Unknown';
      if (!map.has(name)) {
        map.set(name, { venue_name: name, bookings: 0, confirmed: 0, revenue: 0, depositPending: 0 });
      }
      const entry = map.get(name);
      entry.bookings += 1;
      if (REVENUE_BOOKING_STATUSES.includes(b.status)) entry.confirmed += 1;
    });

    const totalBookings = scopedBookings.length || 1;

    return [...map.values()]
      .map((r) => {
        const ids = new Set(
          scopedBookings
            .filter((b) => (b.venues?.venue_name || 'Unknown') === r.venue_name)
            .map((b) => b.booking_id)
        );

        const revenue = scopedBookings
          .filter((b) => ids.has(b.booking_id) && isRevenueEligible(b))
          .reduce((s, b) => s + Number(b.quoted_rate || 0), 0);

        const depositPending = scopedBookings
          .filter(
            (b) =>
              ids.has(b.booking_id) &&
              b.status === 'confirmed' &&
              verifiedIds.has(b.booking_id)
          )
          .reduce((s, b) => s + Number(b.quoted_deposit || 0), 0);

        return {
          ...r,
          revenue,
          depositPending,
          pct: (r.bookings / totalBookings) * 100,
        };
      })
      .sort((a, b) => b.bookings - a.bookings);
  }, [scopedBookings, verifiedIds, paidIds]);

  const venueChartData = useMemo(() => {
    const top = venueBreakdown.slice(0, 8);
    return {
      labels: top.map((v) => v.venue_name),
      datasets: [
        {
          label: 'Bookings',
          data: top.map((v) => v.bookings),
          backgroundColor: 'rgba(122, 31, 61, 0.75)',
          borderColor: '#7A1F3D',
          borderWidth: 1,
          borderRadius: 4,
        },
      ],
    };
  }, [venueBreakdown]);

  const venueChartOptions = useMemo(
    () => ({
      indexAxis: 'y',
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      plugins: {
        legend: { display: false },
        barDataLabels: { display: true, color: '#7A1F3D' },
      },
      scales: {
        x: { beginAtZero: true, ticks: { precision: 0 } },
        y: { ticks: { autoSkip: false } },
      },
    }),
    []
  );

  const financialByMonthAll = useMemo(() => {
    const months = Array.from({ length: 12 }, (_, i) => ({
      monthIndex: i,
      label: `${MONTH_NAMES[i]} ${trendYear}`,
      fees: 0,
      depositsCollected: 0,
      depositPending: 0,
      refunds: 0,
    }));

    trendBookings.forEach((b) => {
      const d = new Date(b.submitted_at);
      if (d.getFullYear() !== trendYear) return;
      const m = months[d.getMonth()];

      const isVerified = trendPaymentStatusLookup.verifiedIds.has(b.booking_id);
      const isRefunded = trendPaymentStatusLookup.refundedIds.has(b.booking_id);

      if (REVENUE_BOOKING_STATUSES.includes(b.status) && (isVerified || isRefunded)) {
        m.fees += Number(b.quoted_rate || 0);
      }

      if (b.status === 'confirmed' && isVerified) {
        m.depositPending += Number(b.quoted_deposit || 0);
      }

      if (isRefunded) {
        m.refunds += Number(b.quoted_deposit || 0);
      }

      if ((b.status === 'confirmed' && isVerified) || isRefunded) {
        m.depositsCollected += Number(b.quoted_deposit || 0);
      }
    });

    return months;
  }, [trendBookings, trendYear, trendPaymentStatusLookup]);

  const financialByMonth = useMemo(() => {
    if (selectedMonth === 'all') return financialByMonthAll;
    const monthIdx = Number(selectedMonth) - 1;
    return financialByMonthAll.filter((m) => m.monthIndex === monthIdx);
  }, [financialByMonthAll, selectedMonth]);

  const financialTotals = useMemo(() => {
    return financialByMonth.reduce(
      (acc, m) => ({
        fees: acc.fees + m.fees,
        depositsCollected: acc.depositsCollected + m.depositsCollected,
        depositPending: acc.depositPending + m.depositPending,
        refunds: acc.refunds + m.refunds,
      }),
      { fees: 0, depositsCollected: 0, depositPending: 0, refunds: 0 }
    );
  }, [financialByMonth]);

  const financialLineData = useMemo(() => {
    if (selectedMonth === 'all') {
      return {
        labels: MONTH_NAMES,
        datasets: [
          {
            label: 'Booking fees',
            data: financialByMonthAll.map((m) => m.fees),
            borderColor: '#7A1F3D',
            backgroundColor: 'rgba(122, 31, 61, 0.15)',
            tension: 0.35,
            fill: true,
          },
          {
            label: 'Deposit pending refund',
            data: financialByMonthAll.map((m) => m.depositPending),
            borderColor: '#F2B705',
            backgroundColor: 'rgba(242, 183, 5, 0.15)',
            tension: 0.35,
            fill: true,
          },
          {
            label: 'Refunds processed',
            data: financialByMonthAll.map((m) => m.refunds),
            borderColor: '#A12632',
            backgroundColor: 'rgba(161, 38, 50, 0.15)',
            tension: 0.35,
            fill: true,
          },
        ],
      };
    }

    const monthIdx = Number(selectedMonth) - 1;
    const monthBookingList = trendBookings.filter((b) => {
      const d = new Date(b.submitted_at);
      return d.getFullYear() === trendYear && d.getMonth() === monthIdx;
    });

    const weeks = Array.from({ length: 5 }, (_, i) => ({
      label: `W${i + 1}`,
      fees: 0,
      depositPending: 0,
      refunds: 0,
    }));

    monthBookingList.forEach((b) => {
      const d = new Date(b.submitted_at);
      const weekIdx = Math.min(4, Math.floor((d.getDate() - 1) / 7));
      const w = weeks[weekIdx];

      const isVerified = trendPaymentStatusLookup.verifiedIds.has(b.booking_id);
      const isRefunded = trendPaymentStatusLookup.refundedIds.has(b.booking_id);

      if (REVENUE_BOOKING_STATUSES.includes(b.status) && (isVerified || isRefunded)) {
        w.fees += Number(b.quoted_rate || 0);
      }

      if (b.status === 'confirmed' && isVerified) {
        w.depositPending += Number(b.quoted_deposit || 0);
      }

      if (isRefunded) {
        w.refunds += Number(b.quoted_deposit || 0);
      }
    });

    return {
      labels: weeks.map((w) => w.label),
      datasets: [
        {
          label: 'Booking fees',
          data: weeks.map((w) => w.fees),
          borderColor: '#7A1F3D',
          backgroundColor: 'rgba(122, 31, 61, 0.15)',
          tension: 0.35,
          fill: true,
        },
        {
          label: 'Deposit pending refund',
          data: weeks.map((w) => w.depositPending),
          borderColor: '#F2B705',
          backgroundColor: 'rgba(242, 183, 5, 0.15)',
          tension: 0.35,
          fill: true,
        },
        {
          label: 'Refunds processed',
          data: weeks.map((w) => w.refunds),
          borderColor: '#A12632',
          backgroundColor: 'rgba(161, 38, 50, 0.15)',
          tension: 0.35,
          fill: true,
        },
      ],
    };
  }, [financialByMonthAll, trendBookings, trendYear, trendPaymentStatusLookup, selectedMonth]);

  const lineOptions = useMemo(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      plugins: { legend: { position: 'bottom' } },
      scales: {
        y: {
          beginAtZero: true,
          ticks: { callback: (value) => `RM ${value}` },
        },
      },
    }),
    []
  );

  const donutOptions = useMemo(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      plugins: {
        legend: { position: 'bottom', labels: { boxWidth: 12, padding: 12 } },
      },
      cutout: '55%',
    }),
    []
  );

  const barOptions = useMemo(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      plugins: {
        legend: { display: false },
        barDataLabels: { display: true, color: '#7A1F3D' },
      },
      scales: { y: { beginAtZero: true, ticks: { precision: 0 } } },
    }),
    []
  );

  const financialTrendSubtitle =
    selectedMonth === 'all'
      ? 'Booking fees, deposits pending refund and refunds per month — ' + trendYear
      : `Booking fees, deposits pending refund and refunds per week — ${MONTH_NAMES[Number(selectedMonth) - 1]} ${trendYear}`;

  const financialReportSubtitle =
    selectedMonth === 'all'
      ? 'Monthly financial summary'
      : `Financial summary — ${MONTH_NAMES[Number(selectedMonth) - 1]} ${trendYear}`;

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
                Detailed Reports
              </h1>
              <p className="mt-1 text-sm text-[#6B6468]">
                Charts and detailed tables — {filterLabel}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Link
                to="/mpp-dashboard/reports"
                className="inline-flex items-center gap-2 h-10 px-5 rounded-lg border border-[#7A1F3D] bg-white text-[#7A1F3D] text-sm font-semibold hover:bg-[#FAF3F6] cursor-pointer transition-colors"
              >
                ← Back
              </Link>
              <button
                onClick={handleExportPDF}
                disabled={previewLoading}
                className="inline-flex items-center gap-2 h-10 px-5 rounded-lg bg-[#7A1F3D] text-white text-sm font-semibold hover:bg-[#651830] cursor-pointer shadow-sm transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {previewLoading ? 'Preparing…' : 'Export PDF'}
              </button>
            </div>
          </div>

          <div ref={reportRef} className="report-export-root">
            <div className="rounded-xl border border-[#E3DEE0] bg-white p-4 mb-6">
              <div className="flex flex-wrap items-end gap-4">
                <div className="min-w-[160px]">
                  <label className="block text-[10px] font-semibold text-[#6B6468] uppercase tracking-wider mb-1.5">
                    Month
                  </label>
                  <select
                    value={selectedMonth}
                    onChange={(e) => setSelectedMonth(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-[#E3DEE0] bg-white text-[13px] text-[#1F1A1C] outline-none focus:border-[#7A1F3D] cursor-pointer"
                  >
                    <option value="all">All months</option>
                    {MONTH_NAMES.map((name, idx) => (
                      <option key={idx + 1} value={idx + 1}>{name}</option>
                    ))}
                  </select>
                </div>

                <div className="min-w-[160px]">
                  <label className="block text-[10px] font-semibold text-[#6B6468] uppercase tracking-wider mb-1.5">
                    Year
                  </label>
                  <select
                    value={selectedYear}
                    onChange={(e) => setSelectedYear(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-[#E3DEE0] bg-white text-[13px] text-[#1F1A1C] outline-none focus:border-[#7A1F3D] cursor-pointer"
                  >
                    <option value="all">All years</option>
                    {yearOptions.map((y) => (
                      <option key={y} value={y}>{y}</option>
                    ))}
                  </select>
                </div>

                {hasMonthYearFilter && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedMonth('all');
                      setSelectedYear('all');
                    }}
                    className="h-9 px-4 rounded-lg border border-[#E3DEE0] bg-white text-[12px] font-semibold text-[#7A1F3D] hover:bg-[#FAF3F6] cursor-pointer transition-colors"
                  >
                    View all
                  </button>
                )}

                <p className="text-[11px] text-[#6B6468] ml-auto">
                  Showing <strong className="text-[#1F1A1C]">{scopedBookings.length}</strong> of{' '}
                  <strong className="text-[#1F1A1C]">{bookings.length}</strong> bookings
                </p>
              </div>
            </div>

            {loading && (
              <div className="rounded-xl border border-[#E3DEE0] bg-white p-10 text-center">
                <div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-[#7A1F3D] border-t-transparent" />
                <p className="mt-3 text-sm text-[#6B6468]">Loading reports…</p>
              </div>
            )}

            {!loading && error && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-red-700">
                <p className="text-sm font-semibold">Error loading reports</p>
                <p className="mt-1 text-xs">{error}</p>
              </div>
            )}

            {!loading && !error && (
              <>
                <div className="mb-6 flex flex-wrap gap-2">
                  {TABS.map((t) => (
                    <button
                      key={t.key}
                      onClick={() => setActiveTab(t.key)}
                      className={`px-4 py-2 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
                        activeTab === t.key
                          ? 'bg-[#7A1F3D] text-white shadow-sm'
                          : 'bg-white border border-[#E3DEE0] text-[#6B6468] hover:bg-[#FAF3F6]'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                {activeTab === 'status' && (
                  <>
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
                      <section className="rounded-xl border border-[#E3DEE0] bg-white overflow-hidden">
                        <header className="border-b border-[#E3DEE0] bg-[rgba(122,31,61,0.06)] px-5 py-3">
                          <h2 className="text-sm font-bold text-[#1F1A1C]">Booking status distribution</h2>
                          <p className="text-xs text-[#6B6468] mt-0.5">Share of bookings by status</p>
                        </header>
                        <div className="p-5" style={{ height: 340 }}>
                          {statusDonutData.labels.length === 0 ? (
                            <div className="flex items-center justify-center h-full text-xs text-[#6B6468]">
                              No data for the selected period.
                            </div>
                          ) : (
                            <Doughnut data={statusDonutData} options={donutOptions} />
                          )}
                        </div>
                      </section>

                      <section className="rounded-xl border border-[#E3DEE0] bg-white overflow-hidden">
                        <header className="border-b border-[#E3DEE0] bg-[rgba(122,31,61,0.06)] px-5 py-3">
                          <h2 className="text-sm font-bold text-[#1F1A1C]">Bookings per month</h2>
                          <p className="text-xs text-[#6B6468] mt-0.5">
                            {selectedMonth === 'all'
                              ? `${trendYear} — full year trend`
                              : `${trendYear} — Jan to ${MONTH_NAMES[Number(selectedMonth) - 1]}`}
                          </p>
                        </header>
                        <div className="p-5" style={{ height: 340 }}>
                          <Bar data={monthlyTrend} options={barOptions} />
                        </div>
                      </section>
                    </div>

                    <section className="rounded-xl border border-[#E3DEE0] bg-white overflow-hidden">
                      <header className="border-b border-[#E3DEE0] bg-[rgba(122,31,61,0.06)] px-5 py-3">
                        <h2 className="text-sm font-bold text-[#1F1A1C]">Booking status report</h2>
                        <p className="text-xs text-[#6B6468] mt-0.5">Breakdown of bookings by status</p>
                      </header>
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                          <thead>
                            <tr className="border-b border-[#E3DEE0] bg-[#FAF9FA]">
                              <th className="px-6 py-3 text-left text-[11px] font-semibold text-[#6B6468] uppercase tracking-wider">Status</th>
                              <th className="px-6 py-3 text-right text-[11px] font-semibold text-[#6B6468] uppercase tracking-wider">Count</th>
                              <th className="px-6 py-3 text-right text-[11px] font-semibold text-[#6B6468] uppercase tracking-wider">% of total</th>
                            </tr>
                          </thead>
                          <tbody>
                            {statusBreakdown.map((s) => (
                              <tr key={s.key} className="border-b border-[#E3DEE0] last:border-b-0">
                                <td className="px-6 py-3">
                                  <span className="inline-flex items-center gap-2 text-[#1F1A1C] font-medium">
                                    <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ backgroundColor: s.color }} />
                                    {s.label}
                                  </span>
                                </td>
                                <td className="px-6 py-3 text-right text-[#1F1A1C] tabular-nums">{s.count}</td>
                                <td className="px-6 py-3 text-right text-[#1F1A1C] tabular-nums">{s.pct.toFixed(1)}%</td>
                              </tr>
                            ))}
                          </tbody>
                          <tfoot>
                            <tr className="border-t-2 border-[#7A1F3D]/30 bg-[#FAF3F6]">
                              <td className="px-6 py-4 text-sm font-bold text-[#7A1F3D]">Total</td>
                              <td className="px-6 py-4 text-right text-sm font-bold text-[#7A1F3D] tabular-nums">{statusTotals.count}</td>
                              <td className="px-6 py-4 text-right text-sm font-bold text-[#7A1F3D] tabular-nums">100.0%</td>
                            </tr>
                          </tfoot>
                        </table>
                      </div>
                    </section>
                  </>
                )}

                {activeTab === 'venue' && (
                  <>
                    <section className="rounded-xl border border-[#E3DEE0] bg-white overflow-hidden mb-6">
                      <header className="border-b border-[#E3DEE0] bg-[rgba(122,31,61,0.06)] px-5 py-3">
                        <h2 className="text-sm font-bold text-[#1F1A1C]">Bookings per venue</h2>
                        <p className="text-xs text-[#6B6468] mt-0.5">Top venues by booking count</p>
                      </header>
                      <div className="p-5" style={{ height: 380 }}>
                        {venueBreakdown.length === 0 ? (
                          <div className="flex items-center justify-center h-full text-xs text-[#6B6468]">
                            No data for the selected period.
                          </div>
                        ) : (
                          <Bar data={venueChartData} options={venueChartOptions} />
                        )}
                      </div>
                    </section>

                    <section className="rounded-xl border border-[#E3DEE0] bg-white overflow-hidden">
                      <header className="border-b border-[#E3DEE0] bg-[rgba(122,31,61,0.06)] px-5 py-3">
                        <h2 className="text-sm font-bold text-[#1F1A1C]">Venue usage report</h2>
                        <p className="text-xs text-[#6B6468] mt-0.5">Detailed usage and revenue by venue</p>
                      </header>
                      <div className="overflow-x-auto">
                        <table className="w-full min-w-[820px] text-sm">
                          <thead>
                            <tr className="border-b border-[#E3DEE0] bg-[#FAF9FA]">
                              <th className="px-6 py-3 text-left text-[11px] font-semibold text-[#6B6468] uppercase tracking-wider min-w-[220px]">
                                Venue
                              </th>
                              <th className="px-6 py-3 text-right text-[11px] font-semibold text-[#6B6468] uppercase tracking-wider whitespace-nowrap">
                                Bookings
                              </th>
                              <th className="px-6 py-3 text-right text-[11px] font-semibold text-[#6B6468] uppercase tracking-wider whitespace-nowrap pr-8">
                                Confirmed
                              </th>
                              <th className="px-6 py-3 text-right text-[11px] font-semibold text-[#6B6468] uppercase tracking-wider pl-8 whitespace-nowrap min-w-[140px]">
                                Revenue
                              </th>
                              <th className="px-6 py-3 text-right text-[11px] font-semibold text-[#6B6468] uppercase tracking-wider whitespace-nowrap">
                                Deposit pending refund
                              </th>
                              <th className="px-6 py-3 text-right text-[11px] font-semibold text-[#6B6468] uppercase tracking-wider whitespace-nowrap">
                                % of total
                              </th>
                            </tr>
                          </thead>
                          <tbody>
                            {venueBreakdown.length === 0 ? (
                              <tr>
                                <td colSpan={6} className="px-6 py-8 text-center text-xs text-[#6B6468]">
                                  No venue bookings in this selection.
                                </td>
                              </tr>
                            ) : (
                              venueBreakdown.map((v) => (
                                <tr key={v.venue_name} className="border-b border-[#E3DEE0] last:border-b-0">
                                  <td className="px-6 py-3 text-[#1F1A1C] font-medium">{v.venue_name}</td>
                                  <td className="px-6 py-3 text-right text-[#1F1A1C] tabular-nums">{v.bookings}</td>
                                  <td className="px-6 py-3 text-right text-[#1F1A1C] tabular-nums pr-8">{v.confirmed}</td>
                                  <td className="px-6 py-3 text-right font-semibold text-[#7A1F3D] whitespace-nowrap tabular-nums pl-8">
                                    {fmtMoney(v.revenue)}
                                  </td>
                                  <td className="px-6 py-3 text-right font-semibold text-[#8A6D00] whitespace-nowrap tabular-nums">
                                    {fmtMoney(v.depositPending)}
                                  </td>
                                  <td className="px-6 py-3 text-right text-[#1F1A1C] tabular-nums">{v.pct.toFixed(1)}%</td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>
                    </section>
                  </>
                )}

                {activeTab === 'financial' && (
                  <>
                    <section className="rounded-xl border border-[#E3DEE0] bg-white overflow-hidden mb-6">
                      <header className="border-b border-[#E3DEE0] bg-[rgba(122,31,61,0.06)] px-5 py-3">
                        <h2 className="text-sm font-bold text-[#1F1A1C]">Financial trends</h2>
                        <p className="text-xs text-[#6B6468] mt-0.5">{financialTrendSubtitle}</p>
                      </header>
                      <div className="p-5" style={{ height: 380 }}>
                        <Line data={financialLineData} options={lineOptions} />
                      </div>
                    </section>

                    <section className="rounded-xl border border-[#E3DEE0] bg-white overflow-hidden">
                      <header className="border-b border-[#E3DEE0] bg-[rgba(122,31,61,0.06)] px-5 py-3">
                        <h2 className="text-sm font-bold text-[#1F1A1C]">Financial report</h2>
                        <p className="text-xs text-[#6B6468] mt-0.5">{financialReportSubtitle}</p>
                      </header>
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                          <thead>
                            <tr className="border-b border-[#E3DEE0] bg-[#FAF9FA]">
                              <th className="px-6 py-3 text-left text-[11px] font-semibold text-[#6B6468] uppercase tracking-wider min-w-[130px]">
                                Month
                              </th>
                              <th className="px-6 py-3 text-right text-[11px] font-semibold text-[#6B6468] uppercase tracking-wider min-w-[150px]">
                                Booking fees
                              </th>
                              <th className="px-6 py-3 text-right text-[11px] font-semibold text-[#6B6468] uppercase tracking-wider min-w-[170px]">
                                Deposits collected
                              </th>
                              <th className="px-6 py-3 text-right text-[11px] font-semibold text-[#6B6468] uppercase tracking-wider min-w-[200px]">
                                Deposit pending refund
                              </th>
                              <th className="px-6 py-3 text-right text-[11px] font-semibold text-[#6B6468] uppercase tracking-wider min-w-[130px]">
                                Refunds
                              </th>
                            </tr>
                          </thead>
                          <tbody>
                            {financialByMonth.map((m) => {
                              const isEmpty =
                                m.fees === 0 &&
                                m.depositsCollected === 0 &&
                                m.depositPending === 0 &&
                                m.refunds === 0;
                              return (
                                <tr
                                  key={m.monthIndex}
                                  className={`border-b border-[#E3DEE0] last:border-b-0 ${isEmpty ? 'opacity-50' : ''}`}
                                >
                                  <td className="px-6 py-3 text-[#1F1A1C] font-medium">{m.label}</td>
                                  <td className="px-6 py-3 text-right font-semibold text-[#7A1F3D] whitespace-nowrap tabular-nums">
                                    {fmtMoney(m.fees)}
                                  </td>
                                  <td className="px-6 py-3 text-right text-[#1F1A1C] whitespace-nowrap tabular-nums">
                                    {fmtMoney(m.depositsCollected)}
                                  </td>
                                  <td className="px-6 py-3 text-right font-semibold text-[#8A6D00] whitespace-nowrap tabular-nums">
                                    {fmtMoney(m.depositPending)}
                                  </td>
                                  <td className="px-6 py-3 text-right text-[#A12632] whitespace-nowrap tabular-nums">
                                    {fmtMoney(m.refunds)}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                          <tfoot>
                            <tr className="border-t-2 border-[#7A1F3D]/30 bg-[#FAF3F6]">
                              <td className="px-6 py-4 text-sm font-bold text-[#7A1F3D]">Total</td>
                              <td className="px-6 py-4 text-right text-sm font-bold text-[#7A1F3D] whitespace-nowrap tabular-nums">
                                {fmtMoney(financialTotals.fees)}
                              </td>
                              <td className="px-6 py-4 text-right text-sm font-bold text-[#7A1F3D] whitespace-nowrap tabular-nums">
                                {fmtMoney(financialTotals.depositsCollected)}
                              </td>
                              <td className="px-6 py-4 text-right text-sm font-bold text-[#8A6D00] whitespace-nowrap tabular-nums">
                                {fmtMoney(financialTotals.depositPending)}
                              </td>
                              <td className="px-6 py-4 text-right text-sm font-bold text-[#A12632] whitespace-nowrap tabular-nums">
                                {fmtMoney(financialTotals.refunds)}
                              </td>
                            </tr>
                          </tfoot>
                        </table>
                      </div>
                    </section>
                  </>
                )}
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
                  A4 Portrait · {visiblePages.length} {visiblePages.length === 1 ? 'page' : 'pages'} · {Math.round(previewZoom * 100)}%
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
                {visiblePages.length > 0 ? (
                  <div
                    className="pdf-preview-sheet"
                    style={{ height: `${previewZoom * 100}%`, width: 'auto' }}
                  >
                    <img
                      src={currentPreviewSrc}
                      alt={`PDF preview page ${safePreviewIndex + 1}`}
                    />
                  </div>
                ) : (
                  <p className="text-xs text-[#6B6468]">
                    Select at least one page to preview.
                  </p>
                )}
              </div>

              <aside className="w-[280px] shrink-0 border-l border-[#E3DEE0] bg-white p-5 flex flex-col overflow-y-auto">
                <div>
                  <p className="text-[11px] font-semibold text-[#6B6468] uppercase tracking-wider">
                    Page
                  </p>
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setPreviewIndex(Math.max(0, safePreviewIndex - 1))}
                      disabled={safePreviewIndex === 0 || visiblePages.length === 0}
                      className="h-8 w-8 rounded-md border border-[#E3DEE0] bg-white text-sm font-semibold text-[#1F1A1C] hover:bg-[#FAF3F6] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer flex items-center justify-center"
                    >
                      ‹
                    </button>
                    <span className="text-sm font-semibold text-[#1F1A1C]">
                      {visiblePages.length === 0 ? '0 / 0' : `${safePreviewIndex + 1} / ${visiblePages.length}`}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewIndex(Math.min(visiblePages.length - 1, safePreviewIndex + 1))
                      }
                      disabled={safePreviewIndex >= visiblePages.length - 1}
                      className="h-8 w-8 rounded-md border border-[#E3DEE0] bg-white text-sm font-semibold text-[#1F1A1C] hover:bg-[#FAF3F6] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer flex items-center justify-center"
                    >
                      ›
                    </button>
                  </div>
                </div>

                <div className="mt-5 border-t border-[#E3DEE0] pt-4">
                  <div className="flex items-center justify-between">
                    <p className="text-[11px] font-semibold text-[#6B6468] uppercase tracking-wider">
                      Pages to include
                    </p>
                    <button
                      type="button"
                      onClick={selectAllPages}
                      className="text-[11px] font-semibold text-[#7A1F3D] hover:underline cursor-pointer"
                    >
                      {selectedPages.length === previewPages.length ? 'Clear all' : 'Select all'}
                    </button>
                  </div>

                  <div className="mt-3 space-y-2">
                    {previewPages.map((_, idx) => {
                      const checked = selectedPages.includes(idx);
                      return (
                        <label
                          key={idx}
                          className="flex items-center gap-2.5 rounded-lg border border-[#E3DEE0] px-3 py-2 cursor-pointer hover:bg-[#FAF3F6]"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => togglePage(idx)}
                            className="h-4 w-4 accent-[#7A1F3D] cursor-pointer"
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-[#1F1A1C]">
                              Page {idx + 1}
                            </p>
                            <p className="text-[11px] text-[#6B6468] truncate">
                              {pageLabels[idx] || ''}
                            </p>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div className="mt-auto border-t border-[#E3DEE0] pt-4 flex flex-col gap-2">
                  <button
                    onClick={downloadFromPreview}
                    disabled={selectedPages.length === 0}
                    className="w-full rounded-lg bg-[#7A1F3D] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#651830] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    Save as PDF ({visiblePages.length})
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