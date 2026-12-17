import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { supabase } from '../supabaseClient';
import TopNavbar from '../components/TopNavbar';
import ProfileModal from '../components/ProfileModal';
import FloatingChatButton from '../components/FloatingChatButton';

const fmtDateTime = (d) =>
  d
    ? new Intl.DateTimeFormat('en-MY', {
        day: 'numeric', month: 'short', year: 'numeric',
        hour: 'numeric', minute: '2-digit', hour12: true,
        timeZone: 'Asia/Kuala_Lumpur',
      }).format(new Date(d))
    : '—';

const timeAgo = (d) => {
  if (!d) return '';
  const diff = (Date.now() - new Date(d).getTime()) / 1000;
  if (diff < 60) return 'just now';
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  if (diff < 604800) return `${Math.floor(diff / 86400)}d ago`;
  return fmtDateTime(d);
};

export default function NotificationPage() {
  const navigate = useNavigate();
  const [role, setRole] = useState(null);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('all'); // all | unread
  const [acting, setActing] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [selected, setSelected] = useState(null); // notification for the modal
  const [searchParams, setSearchParams] = useSearchParams();
  const openId = searchParams.get('open');

  // ── Resolve role ─────────────────────────────────────────────────
  useEffect(() => {
    let cancelled = false;
    const loadRole = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        if (!cancelled) navigate('/login', { replace: true });
        return;
      }
      const { data, error: roleErr } = await supabase
        .from('profiles')
        .select('role')
        .eq('profile_id', user.id)
        .single();
      if (roleErr) {
        if (!cancelled) setError(roleErr.message);
        return;
      }
      if (!cancelled) setRole(data?.role || null);
    };
    loadRole();
    return () => { cancelled = true; };
  }, [navigate]);

  // ── Load notifications ───────────────────────────────────────────
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setError('');
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) throw new Error('Not authenticated');

        const { data, error: fetchErr } = await supabase
          .from('notifications')
          .select(`
            notification_id,
            title,
            message,
            is_read,
            created_at,
            booking_id,
            booking:bookings ( booking_id, booking_ref, event_name )
          `)
          .eq('profile_id', user.id)
          .order('created_at', { ascending: false });

        if (fetchErr) throw fetchErr;
        if (!cancelled) setItems(data || []);
      } catch (err) {
        if (!cancelled) setError(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => { cancelled = true; };
  }, []);

  // ── Realtime ─────────────────────────────────────────────────────
  useEffect(() => {
    let channel = null;
    let cancelled = false;

    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user || cancelled) return;

      channel = supabase
        .channel(`notifications-stream-${user.id}-${Math.random().toString(36).slice(2)}`)
        .on(
          'postgres_changes',
          { event: 'INSERT', schema: 'public', table: 'notifications', filter: `profile_id=eq.${user.id}` },
          (payload) => setItems((prev) => [payload.new, ...prev])
        )
        .on(
          'postgres_changes',
          { event: 'UPDATE', schema: 'public', table: 'notifications', filter: `profile_id=eq.${user.id}` },
          (payload) =>
            setItems((prev) =>
              prev.map((n) => n.notification_id === payload.new.notification_id
          ? { ...n, ...payload.new }   // ← merge, keep `booking`
          : n
        )
            )
        )
        .subscribe();
    })();

    return () => {
      cancelled = true;
      if (channel) {
        supabase.removeChannel(channel);
        channel = null;
      }
    };
  }, []);

  // ── Derived ──────────────────────────────────────────────────────
  const unreadCount = useMemo(() => items.filter((n) => !n.is_read).length, [items]);

  const visible = useMemo(
    () => (filter === 'unread' ? items.filter((n) => !n.is_read) : items),
    [items, filter]
  );

  // ── Actions ──────────────────────────────────────────────────────
const markRead = async (notification_id) => {
  setItems((prev) =>
    prev.map((n) => (n.notification_id === notification_id ? { ...n, is_read: true } : n))
  );
  const { error: upErr } = await supabase
    .from('notifications')
    .update({ is_read: true })
    .eq('notification_id', notification_id);
  if (upErr) {
    setItems((prev) =>
      prev.map((n) => (n.notification_id === notification_id ? { ...n, is_read: false } : n))
    );
    return;
  }
  window.dispatchEvent(new CustomEvent('notifications:changed'));
};

// Auto-open notification details when arriving via bell dropdown
useEffect(() => {
  if (!openId) return;
  if (loading) return;              // wait for initial fetch to finish
  if (items.length === 0) return;   // nothing to match

  const target = items.find((n) => n.notification_id === openId);
  if (!target) {
    // Param points at a missing/foreign notification — clear it
    const next = new URLSearchParams(searchParams);
    next.delete('open');
    setSearchParams(next, { replace: true });
    return;
  }

  (async () => {
    if (!target.is_read) await markRead(target.notification_id);
    setSelected(target);
    const next = new URLSearchParams(searchParams);
    next.delete('open');
    setSearchParams(next, { replace: true });
  })();
  // eslint-disable-next-line react-hooks/exhaustive-deps
}, [openId, loading, items.length]);

const markAllRead = async () => {
  const unreadIds = items.filter((n) => !n.is_read).map((n) => n.notification_id);
  if (unreadIds.length === 0) return;
  setActing(true);
  setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
  const { error: upErr } = await supabase
    .from('notifications')
    .update({ is_read: true })
    .in('notification_id', unreadIds);
  if (upErr) {
    setError(upErr.message);
  } else {
    window.dispatchEvent(new CustomEvent('notifications:changed'));
  }
  setActing(false);
};

  const handleViewDetails = async (n) => {
    if (!n.is_read) await markRead(n.notification_id);
    setSelected(n);
  };

  return (
    <div className="min-h-screen bg-[#F6F4F5] font-inter text-[#1F1A1C]">
      {role ? (
        <TopNavbar role={role} onProfileOpen={setIsProfileOpen} />
      ) : (
        <div className="h-16 w-full bg-white border-b border-[#E3DEE0]" />
      )}

      <main className="mx-auto max-w-[1280px] px-5 pb-24 pt-7 sm:px-[60px]">
        <h1 className="text-[28px] font-bold">Notifications</h1>
        <p className="mt-1 text-sm text-[#6B6468]">
          Stay up to date with your venue bookings and event activity.
        </p>

        {/* Filters row */}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-lg border border-[#E3DEE0] bg-white p-0.5">
            <button
              onClick={() => setFilter('all')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                filter === 'all' ? 'bg-[#F6E9EE] text-[#7A1F3D]' : 'text-[#6B6468]'
              }`}
            >
              All
            </button>
            <button
              onClick={() => setFilter('unread')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                filter === 'unread' ? 'bg-[#F6E9EE] text-[#7A1F3D]' : 'text-[#6B6468]'
              }`}
            >
              Unread ({unreadCount})
            </button>
          </div>
          <button
            onClick={markAllRead}
            disabled={acting || unreadCount === 0}
            className="rounded-lg border border-[#E3DEE0] bg-white px-3 py-2 text-xs font-semibold text-[#1F1A1C] hover:bg-gray-50 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
          >
            Mark all as read
          </button>
        </div>

        {/* Notifications table */}
        <div className="mt-6 overflow-hidden rounded-xl border border-[#E3DEE0] bg-white">
          {loading && (
            <p className="p-6 text-center text-sm text-[#6B6468]">Loading notifications…</p>
          )}

          {!loading && error && (
            <p className="p-6 text-center text-sm text-red-700">{error}</p>
          )}

          {!loading && !error && visible.length === 0 && (
            <div className="p-10 text-center">
              <p className="text-sm text-[#6B6468]">
                {filter === 'unread'
                  ? "You're all caught up — no unread notifications."
                  : 'No notifications yet.'}
              </p>
            </div>
          )}

          {!loading && !error && visible.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[800px] text-left text-sm">
                <thead className="border-b border-[#E3DEE0] bg-[#FAF9FA]">
                  <tr>
                    <th className="px-6 py-3 text-xs font-semibold text-[#6B6468]">Title</th>
                    <th className="px-6 py-3 text-xs font-semibold text-[#6B6468]">Message</th>
                    <th className="px-6 py-3 text-xs font-semibold text-[#6B6468]">Related Booking</th>
                    <th className="px-6 py-3 text-xs font-semibold text-[#6B6468]">Received</th>
                    <th className="px-6 py-3 text-xs font-semibold text-[#6B6468]">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((n) => {
                    const isUnread = !n.is_read;
                    return (
                      <tr
                        key={n.notification_id}
                        className={`border-b border-[#E3DEE0] last:border-b-0 ${
                          isUnread ? 'bg-[#FDF6F9]' : 'bg-white'
                        }`}
                      >
                        <td className="px-6 py-4">
                          <p className={`text-[#1F1A1C] ${isUnread ? 'font-bold' : 'font-semibold'}`}>
                            {n.title}
                          </p>
                        </td>
                        <td className="px-6 py-4">
                          <p className="text-[#6B6468] line-clamp-2 max-w-[360px]">{n.message}</p>
                        </td>
                        <td className="px-6 py-4">
                          {n.booking?.booking_ref ? (
                            <>
                              <p className="font-mono text-xs font-semibold text-[#7A1F3D]">
                                {n.booking.booking_ref}
                              </p>
                              {n.booking.event_name && (
                                <p className="mt-0.5 text-xs text-[#6B6468] truncate max-w-[200px]">
                                  {n.booking.event_name}
                                </p>
                              )}
                            </>
                          ) : (
                            <span className="text-xs text-[#6B6468]">—</span>
                          )}
                        </td>
                        <td className="px-6 py-4 text-[#6B6468]">
                          <p className="text-[#1F1A1C]">{timeAgo(n.created_at)}</p>
                          <p className="mt-0.5 text-xs" title={fmtDateTime(n.created_at)}>
                            {fmtDateTime(n.created_at)}
                          </p>
                        </td>
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => handleViewDetails(n)}
                              className="cursor-pointer whitespace-nowrap rounded-lg bg-[#7A1F3D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#651830]"
                            >
                              View Details
                            </button>
                            {isUnread && !n.booking_id && (
                              <button
                                onClick={() => markRead(n.notification_id)}
                                className="whitespace-nowrap rounded-lg bg-[#D9D9D9] px-4 py-2 text-xs font-semibold text-[rgba(31,26,28,0.82)] hover:bg-gray-300 cursor-pointer"
                              >
                                Mark as Read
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
      </main>

      {/* Notification Details Modal */}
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
            aria-labelledby="notification-details-title"
          >
            <div className="flex items-start justify-between border-b border-[#E3DEE0] bg-[#FAF9FA] p-5">
              <div>
                <h2 id="notification-details-title" className="text-lg font-bold text-[#1F1A1C]">
                  Notification Details
                </h2>
                <p className="mt-1 text-xs text-[#6B6468]">
                  Received {fmtDateTime(selected.created_at)}
                </p>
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

            <div className="p-5 space-y-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-[#6B6468]">Title</p>
                <p className="mt-1 text-base font-bold text-[#1F1A1C]">{selected.title}</p>
              </div>

              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-[#6B6468]">Message</p>
                <p className="mt-1 text-sm leading-relaxed text-[#1F1A1C] whitespace-pre-wrap">
                  {selected.message}
                </p>
              </div>

              {selected.booking?.booking_ref && (
                <div className="rounded-lg border border-[#E3DEE0] bg-[#FAF9FA] p-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-[#6B6468]">Related Booking</p>
                  <p className="mt-1 font-mono text-sm font-semibold text-[#7A1F3D]">
                    {selected.booking.booking_ref}
                  </p>
                  {selected.booking.event_name && (
                    <p className="mt-0.5 text-sm text-[#1F1A1C]">{selected.booking.event_name}</p>
                  )}
                </div>
              )}
            </div>

            <div className="flex gap-3 border-t border-[#E3DEE0] bg-white p-4">
              <button
                onClick={() => setSelected(null)}
                className="flex-1 rounded-lg border border-[#E3DEE0] bg-white py-2.5 text-sm font-semibold text-[#1F1A1C] hover:bg-gray-50 cursor-pointer"
              >
                Close
              </button>
              {selected.booking_id && (
                <button
                  onClick={() => {
                    const id = selected.booking_id;
                    setSelected(null);
                    navigate(`/booking/${id}`);
                  }}
                  className="flex-1 rounded-lg bg-[#7A1F3D] py-2.5 text-sm font-semibold text-white hover:bg-[#651830] cursor-pointer"
                >
                  Go to Booking Details
                </button>
              )}
            </div>
          </div>
        </div>
      )}
      <FloatingChatButton />
      <ProfileModal isOpen={isProfileOpen} onClose={() => setIsProfileOpen(false)} />
    </div>
  );
}