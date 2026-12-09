import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../supabaseClient';
import TopNavbar from '../components/TopNavbar';
import ProfileModal from '../components/ProfileModal';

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

  // ── Resolve role from the authenticated user ─────────────────────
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
              prev.map((n) => (n.notification_id === payload.new.notification_id ? payload.new : n))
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
    }
  };

  const markAllRead = async () => {
    const unreadIds = items.filter((n) => !n.is_read).map((n) => n.notification_id);
    if (unreadIds.length === 0) return;
    setActing(true);
    setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
    const { error: upErr } = await supabase
      .from('notifications')
      .update({ is_read: true })
      .in('notification_id', unreadIds);
    if (upErr) setError(upErr.message);
    setActing(false);
  };

  const handleOpen = async (n) => {
    if (!n.is_read) await markRead(n.notification_id);
    if (n.booking_id) navigate(`/booking/${n.booking_id}`);
  };

  return (
    <div className="flex flex-col min-h-screen bg-[#F6F4F5]">
      {/* TopNavbar — only render once role is known so the label/dropdown is correct */}
      {role ? (
        <TopNavbar role={role} onProfileOpen={setIsProfileOpen} />
      ) : (
        <div className="h-16 w-full bg-white border-b border-[#E3DEE0]" />
      )}

      <main className="flex-1 w-full max-w-4xl mx-auto px-4 md:px-10 py-8">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl md:text-[28px] font-bold text-[#1F1A1C]">
              Notifications
              {unreadCount > 0 && (
                <span className="ml-2 inline-flex items-center justify-center rounded-full bg-[#7A1F3D] px-2 py-0.5 text-xs font-semibold text-white align-middle">
                  {unreadCount}
                </span>
              )}
            </h1>
            <p className="text-sm text-[#6B6468]">
              Stay up to date with your venue bookings and event activity.
            </p>
          </div>

          <div className="flex items-center gap-2">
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
        </div>

        <div className="rounded-xl border border-[#E3DEE0] bg-white overflow-hidden">
          {/* Inbox header */}
          <div className="flex py-[13px] px-6 justify-between items-center bg-[rgba(122,31,61,0.21)]">
            <p className="text-[#1F1A1C] text-base font-semibold leading-[22px]">Inbox</p>
            <div className="flex py-1 px-2.5 items-center rounded-[99px]">
              <p className="text-[#7A1F3D] text-xs font-semibold leading-4">
                {unreadCount} unread
              </p>
            </div>
          </div>

          {/* List */}
          {loading ? (
            <p className="px-6 py-8 text-sm text-[#6B6468]">Loading notifications…</p>
          ) : error ? (
            <div className="m-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>
          ) : visible.length === 0 ? (
            <p className="px-6 py-10 text-sm text-[#6B6468] italic text-center">
              {filter === 'unread'
                ? "You're all caught up — no unread notifications."
                : 'No notifications yet.'}
            </p>
          ) : (
            <ul className="divide-y divide-[#E3DEE0]">
              {visible.map((n) => (
                <li key={n.notification_id}>
                  <button
                    onClick={() => handleOpen(n)}
                    className={`w-full flex py-[19px] px-6 items-center gap-4 text-left cursor-pointer transition-colors ${
                      !n.is_read ? 'bg-[#FFF]' : 'bg-[#FAF9FA] hover:bg-[#FAF8F9]'
                    }`}
                  >
                    {/* Icon */}
                    <div className={`flex justify-center items-center rounded-[10px] w-11 h-11 shrink-0 ${
                      !n.is_read ? 'bg-[#F6E9EE]' : 'bg-[#F3EEF0]'
                    }`}>
                      <svg width="22" height="22" viewBox="0 0 22 22" fill="none">
                        <path
                          d="M10.0833 11.9166H11V15.5833M14.6667 1.83325V4.58325M2.75 8.24992H19.25M7.33333 1.83325V4.58325M4.58333 2.74992H17.4167C18.4292 2.74992 19.25 3.57073 19.25 4.58325V17.4166C19.25 18.4291 18.4292 19.2499 17.4167 19.2499H4.58333C3.57081 19.2499 2.75 18.4291 2.75 17.4166V4.58325C2.75 3.57073 3.57081 2.74992 4.58333 2.74992Z"
                          strokeWidth="1.83333"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          stroke={!n.is_read ? '#7A1F3D' : '#1F1A1C'}
                        />
                      </svg>
                    </div>

                    {/* Body */}
                    <div className="flex flex-col items-start gap-[5px] flex-1 min-w-0">
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <p className={`text-[#1F1A1C] text-base leading-[22px] ${!n.is_read ? 'font-bold' : 'font-semibold'}`}>
                          {n.title}
                        </p>
                        {!n.is_read && (
                          <span className="flex py-1 px-2.5 items-center rounded-[99px] bg-[#7A1F3D]">
                            <span className="text-[#FFF] text-xs font-semibold leading-4">Unread</span>
                          </span>
                        )}
                      </div>
                      <p className="text-[#6B6468] text-sm leading-5 w-full line-clamp-2">{n.message}</p>
                      {n.booking?.booking_ref && (
                        <p className="text-[11px] text-[#7A1F3D] font-semibold">
                          {n.booking.booking_ref}
                          {n.booking.event_name ? ` · ${n.booking.event_name}` : ''}
                        </p>
                      )}
                    </div>

                    {/* Right side */}
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <p className="text-[#6B6468] text-[13px] leading-[18px]" title={fmtDateTime(n.created_at)}>
                        {timeAgo(n.created_at)}
                      </p>
                      {n.booking_id && (
                        <div className="flex items-center gap-1">
                          <p className="text-[#7A1F3D] text-[13px] font-semibold leading-[18px]">
                            View details
                          </p>
                          <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                            <path d="M6 12L10 8L6 4" strokeWidth="1.7" strokeLinecap="round" stroke="#7A1F3D" />
                          </svg>
                        </div>
                      )}
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}

          {/* Footer count */}
          {!loading && !error && visible.length > 0 && (
            <div className="flex py-3 px-6 items-center bg-[rgba(122,31,61,0.21)]">
              <p className="text-[#7A1F3D] text-[13px] leading-[18px]">
                {visible.length} notification{visible.length === 1 ? '' : 's'}
              </p>
            </div>
          )}
        </div>
      </main>

      <ProfileModal isOpen={isProfileOpen} onClose={() => setIsProfileOpen(false)} />
    </div>
  );
}