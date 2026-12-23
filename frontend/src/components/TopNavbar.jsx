import { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { supabase } from '../supabaseClient';

export default function TopNavbar({ role, onProfileOpen }) {
  const [activeDropdown, setActiveDropdown] = useState(null);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [notifLoading, setNotifLoading] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const navRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (navRef.current && !navRef.current.contains(event.target)) {
        setActiveDropdown(null);
        setIsMobileMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const toggleDropdown = (name) => {
    if (activeDropdown === name) setActiveDropdown(null);
    else setActiveDropdown(name);
  };

  // ── Notifications ─────────────────────────────────────────────────
  const loadNotifications = useCallback(async () => {
    setNotifLoading(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const { data, error } = await supabase
        .from('notifications')
        .select('notification_id, title, message, is_read, created_at, booking_id')
        .eq('profile_id', user.id)
        .order('created_at', { ascending: false })
        .limit(8);
      if (error) throw error;
      setNotifications(data || []);
    } catch (err) {
      console.error('Failed to load notifications:', err);
    } finally {
      setNotifLoading(false);
    }
  }, []);

useEffect(() => {
  let channel = null;
  let cancelled = false;

  (async () => {
    await loadNotifications();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user || cancelled) return;

    channel = supabase
      .channel(`topnav-notifications-${user.id}-${Math.random().toString(36).slice(2)}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'notifications', filter: `profile_id=eq.${user.id}` },
        () => loadNotifications()
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'notifications', filter: `profile_id=eq.${user.id}` },
        () => loadNotifications()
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
}, [loadNotifications]);

  useEffect(() => {
    const handler = () => loadNotifications();
    window.addEventListener('notifications:changed', handler);
    return () => window.removeEventListener('notifications:changed', handler);
  }, [loadNotifications]);

  const unreadCount = notifications.filter((n) => !n.is_read).length;

const handleOpenNotification = async (n) => {
  if (!n.is_read) {
    setNotifications((prev) =>
      prev.map((x) => (x.notification_id === n.notification_id ? { ...x, is_read: true } : x))
    );
    await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('notification_id', n.notification_id);
    window.dispatchEvent(new CustomEvent('notifications:changed'));
  }
  setActiveDropdown(null);
  navigate(`/notifications?open=${n.notification_id}`);
};

  const markAllRead = async () => {
    const unreadIds = notifications.filter((n) => !n.is_read).map((n) => n.notification_id);
    if (unreadIds.length === 0) return;
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    await supabase
      .from('notifications')
      .update({ is_read: true })
      .in('notification_id', unreadIds);
  };

  const handleViewAll = () => {
    setActiveDropdown(null);
    navigate('/notifications');
  };

  const timeAgo = (d) => {
    if (!d) return '';
    const diff = (Date.now() - new Date(d).getTime()) / 1000;
    if (diff < 60) return 'just now';
    if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
    if (diff < 604800) return `${Math.floor(diff / 86400)}d ago`;
    return new Date(d).toLocaleDateString('en-MY', { day: 'numeric', month: 'short' });
  };

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      sessionStorage.clear();
      localStorage.clear();
      await supabase.auth.signOut({ scope: 'global' });
    } catch (err) {
      console.error('Force logout error:', err);
    }
    window.location.replace('/login');
  };

  const isStudent = role === 'student';
  const isClub = role === 'club_representative';
  const homePath = isStudent ? '/student-dashboard' : '/club-dashboard';
  const homeLabel = isStudent ? 'Home' : 'Dashboard';
  const faqPath = isStudent ? '/student-faq' : '/club-faq';
  const roleLabel = isStudent ? 'Student' : 'Club Rep';

  const checkActive = (path) => {
    if (path === homePath) return location.pathname === homePath;
    if (path === faqPath) return location.pathname === faqPath;
    return location.pathname.startsWith(path);
  };

  return (
    <header className="w-full bg-white border-b border-[#E3DEE0] h-16 flex items-center justify-between px-6 md:px-12 shrink-0 sticky top-0 z-50 font-inter" ref={navRef}>

      <div className="flex items-center gap-4 md:gap-24">
        <button
          className="md:hidden text-[#1F1A1C] p-2 -ml-2"
          onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
        >
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M4 6h16M4 12h16M4 18h16"/></svg>
        </button>

        <div onClick={() => navigate(homePath)} className="cursor-pointer">
          <h1 className="text-[#7A1F3D] text-[22px] font-bold">SUBook</h1>
        </div>

        <nav className="hidden md:flex gap-16 text-sm font-semibold text-[#1F1A1C]">

          <button
            onClick={() => navigate(homePath)}
            className={`py-4 cursor-pointer transition-colors ${checkActive(homePath) ? "text-[#7A1F3D]" : "hover:text-[#7A1F3D]"}`}
          >
            {homeLabel}
          </button>

          <div className="relative">
            <button
              onClick={() => toggleDropdown('venue')}
              className={`flex items-center gap-1 py-4 cursor-pointer transition-colors ${
                location.pathname.startsWith('/venues') || location.pathname.startsWith('/booking-request') || activeDropdown === 'venue' ? "text-[#7A1F3D]" : "hover:text-[#7A1F3D]"
              }`}
            >
              Venue & Booking
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M12 15L7 10H17L12 15Z" fill="currentColor"/></svg>
            </button>
            {activeDropdown === 'venue' && (
              <div className="absolute top-14 left-0 w-48 bg-white border border-[#E3DEE0] rounded-lg shadow-lg py-1 flex flex-col">
                <button
                  onClick={() => { navigate('/venues'); setActiveDropdown(null); }}
                  className={`text-left px-4 py-3 hover:bg-[#FAF3F6] text-sm font-semibold cursor-pointer ${
                    location.pathname.startsWith('/venues') || location.pathname.startsWith('/booking-request') ? "text-[#7A1F3D]" : "text-[#1F1A1C]"
                  }`}
                >
                  Book Venue
                </button>
                <button
                  onClick={() => { navigate('/booking-history'); setActiveDropdown(null); }}
                  className={`text-left px-4 py-3 hover:bg-[#FAF3F6] text-sm font-semibold cursor-pointer ${
                  location.pathname.startsWith('/booking-history') ? 'text-[#7A1F3D]' : 'text-[#1F1A1C]'
                }`}
                >
                  Booking History
                </button>
              </div>
            )}
          </div>

          <div className="relative">
            <button
              onClick={() => toggleDropdown('events')}
              className={`flex items-center gap-1 py-4 cursor-pointer transition-colors ${
                location.pathname.includes('/events') || activeDropdown === 'events' ? "text-[#7A1F3D]" : "hover:text-[#7A1F3D]"
              }`}
            >
              Events
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M12 15L7 10H17L12 15Z" fill="currentColor"/></svg>
            </button>
            {activeDropdown === 'events' && (
              <div className="absolute top-14 left-0 w-56 bg-white border border-[#E3DEE0] rounded-lg shadow-lg py-1 flex flex-col">
                {isStudent && (
                  <button
                    onClick={() => { navigate('/events'); setActiveDropdown(null); }}
                    className="text-left px-4 py-3 hover:bg-[#FAF3F6] text-sm font-semibold text-[#1F1A1C] cursor-pointer"
                  >
                    Browse Events
                  </button>
                )}
                {isClub && (
                  <>
                    <button
                      onClick={() => { navigate('/club/events/new'); setActiveDropdown(null); }}
                      className={`text-left px-4 py-3 hover:bg-[#FAF3F6] text-sm font-semibold cursor-pointer ${
                        location.pathname === '/club/events/new' ? 'text-[#7A1F3D]' : 'text-[#1F1A1C]'
                      }`}
                    >
                      Publish Event
                    </button>
                    <button
                      onClick={() => { navigate('/club/events'); setActiveDropdown(null); }}
                      className={`text-left px-4 py-3 hover:bg-[#FAF3F6] text-sm font-semibold cursor-pointer ${
                        location.pathname.startsWith('/club/events') && location.pathname !== '/club/events/new'
                          ? 'text-[#7A1F3D]'
                          : 'text-[#1F1A1C]'
                      }`}
                    >
                      My Published Events
                    </button>
                    <button
                      onClick={() => { navigate('/events'); setActiveDropdown(null); }}
                      className="text-left px-4 py-3 hover:bg-[#FAF3F6] text-sm font-semibold text-[#1F1A1C] cursor-pointer"
                    >
                      Browse Events
                    </button>
                  </>
                )}
              </div>
            )}
          </div>

          <div className="relative">
            <button
              onClick={() => toggleDropdown('help')}
              className={`flex items-center gap-1 py-4 cursor-pointer transition-colors ${
                checkActive(faqPath) || activeDropdown === 'help' ? "text-[#7A1F3D]" : "hover:text-[#7A1F3D]"
              }`}
            >
              Help & Support
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M12 15L7 10H17L12 15Z" fill="currentColor"/></svg>
            </button>
            {activeDropdown === 'help' && (
              <div className="absolute top-14 left-0 w-48 bg-white border border-[#E3DEE0] rounded-lg shadow-lg py-1 flex flex-col">
                <button
                  onClick={() => { navigate(faqPath); setActiveDropdown(null); }}
                  className={`text-left px-4 py-3 hover:bg-[#FAF3F6] text-sm font-semibold cursor-pointer ${
                    checkActive(faqPath) ? "text-[#7A1F3D]" : "text-[#1F1A1C]"
                  }`}
                >
                  FAQ
                </button>
                <a href="https://docs.google.com/forms/d/e/1FAIpQLScKPJLpauxqEzx6vavNyKgUUw9oVKgYx7L5wcDPizUSjgvgig/viewform?usp=publish-editor" target="_blank" rel="noreferrer" className="px-4 py-3 hover:bg-[#FAF3F6] text-sm font-semibold text-[#1F1A1C]">Lost Item</a>
                <a href="https://docs.google.com/forms/d/e/1FAIpQLSeE1J0a6KQTBnpRSbUyvReN9HSOOXqBgGY2fvxkH32g2ULMWA/viewform?usp=publish-editor" target="_blank" rel="noreferrer" className="px-4 py-3 hover:bg-[#FAF3F6] text-sm font-semibold text-[#1F1A1C]">Feedback</a>
              </div>
            )}
          </div>
        </nav>
      </div>

      <div className="flex items-center gap-2 md:gap-4">

        {/* ── Notification Bell ───────────────────────────────────── */}
        <div className="relative">
          <button
            onClick={() => toggleDropdown('notifications')}
            className={`relative p-2 rounded-lg cursor-pointer transition-colors ${
              activeDropdown === 'notifications' ? 'bg-[#FAF3F6] text-[#7A1F3D]' : 'text-[#1F1A1C] hover:bg-[#FAF3F6]'
            }`}
            aria-label="Notifications"
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
              <path d="M13.73 21a2 2 0 0 1-3.46 0" />
            </svg>
            {unreadCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] rounded-full bg-[#7A1F3D] text-white text-[10px] font-bold flex items-center justify-center px-1 border-2 border-white">
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            )}
          </button>

          {activeDropdown === 'notifications' && (
            <div className="absolute top-12 right-0 w-80 md:w-96 bg-white border border-[#E3DEE0] rounded-lg shadow-lg overflow-hidden">
              <div className="flex items-center justify-between px-4 py-3 border-b border-[#E3DEE0]">
                <p className="text-sm font-bold text-[#1F1A1C]">
                  Notifications {unreadCount > 0 && <span className="text-[#7A1F3D]">({unreadCount})</span>}
                </p>
                {unreadCount > 0 && (
                  <button
                    onClick={markAllRead}
                    className="text-[11px] font-semibold text-[#7A1F3D] hover:underline cursor-pointer"
                  >
                    Mark all read
                  </button>
                )}
              </div>

              <div className="max-h-96 overflow-y-auto">
                {notifLoading ? (
                  <p className="px-4 py-6 text-xs text-[#6B6468] text-center">Loading…</p>
                ) : notifications.length === 0 ? (
                  <p className="px-4 py-8 text-xs text-[#6B6468] text-center italic">No notifications yet.</p>
                ) : (
                  notifications.map((n) => (
                    <button
                      key={n.notification_id}
                      onClick={() => handleOpenNotification(n)}
                      className={`w-full text-left px-4 py-3 border-b border-[#F3EEF0] hover:bg-[#FAF3F6] cursor-pointer transition-colors ${
                        !n.is_read ? 'bg-[#FDF6F9]' : 'bg-white'
                      }`}
                    >
                      <div className="flex items-start gap-2">
                        {!n.is_read && (
                          <span className="shrink-0 mt-1.5 w-2 h-2 rounded-full bg-[#7A1F3D]" />
                        )}
                        <div className={`flex-1 min-w-0 ${n.is_read ? 'pl-4' : ''}`}>
                          <div className="flex items-start justify-between gap-2">
                            <p className={`text-xs truncate ${!n.is_read ? 'font-bold text-[#1F1A1C]' : 'font-semibold text-[#344256]'}`}>
                              {n.title}
                            </p>
                            <span className="shrink-0 text-[10px] text-[#6B6468]">{timeAgo(n.created_at)}</span>
                          </div>
                          <p className="mt-0.5 text-[11px] text-[#6B6468] line-clamp-2">{n.message}</p>
                        </div>
                      </div>
                    </button>
                  ))
                )}
              </div>

              <button
                onClick={handleViewAll}
                className="w-full py-2.5 text-center text-xs font-semibold text-[#7A1F3D] bg-white hover:bg-[#FAF3F6] border-t border-[#E3DEE0] cursor-pointer transition-colors"
              >
                View all notifications
              </button>
            </div>
          )}
        </div>

        {/* ── Role Button ─────────────────────────────────────────── */}
        <div className="relative">
          <button onClick={() => toggleDropdown('role')} className="flex items-center gap-2 bg-[#7A1F3D] text-white px-4 md:px-5 py-2 rounded-lg text-[13px] font-semibold cursor-pointer">
            <span>{roleLabel}</span>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
              <path d="M7.58744 11.379C7.63331 11.4234 7.69469 11.4597 7.76629 11.4848C7.8379 11.5099 7.91758 11.523 7.99847 11.523C8.07936 11.523 8.15904 11.5099 8.23064 11.4848C8.30224 11.4597 8.36363 11.4234 8.4095 11.379L12.9099 7.04593C12.9619 6.99595 12.9925 6.93741 12.9982 6.87667C13.0039 6.81594 12.9845 6.75532 12.9421 6.70142C12.8997 6.64751 12.836 6.60237 12.7579 6.57091C12.6797 6.53945 12.5901 6.52287 12.4988 6.52296H3.49811C3.40703 6.52322 3.31777 6.54001 3.23993 6.57155C3.1621 6.60309 3.09863 6.64817 3.05636 6.70195C3.01409 6.75573 2.99462 6.81618 3.00003 6.87678C3.00544 6.93739 3.03554 6.99587 3.08708 7.04593L7.58744 11.379Z" fill="white"/>
            </svg>
          </button>
          {activeDropdown === 'role' && (
            <div className="absolute top-12 right-0 w-48 bg-white border border-[#E3DEE0] rounded-lg shadow-lg py-1 flex flex-col">
              <button onClick={() => { onProfileOpen(true); setActiveDropdown(null); }} className="text-left px-4 py-3 hover:bg-[#FAF3F6] text-sm font-semibold text-[#1F1A1C] cursor-pointer">Profile Settings</button>
              <div className="border-t border-gray-100 my-1"></div>
              <button
                onClick={handleLogout}
                disabled={loggingOut}
                className="flex items-center gap-2 text-left px-4 py-3 hover:bg-red-50 text-sm font-semibold text-red-600 disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
              >
                {loggingOut && (
                  <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-red-600 border-t-transparent" />
                )}
                {loggingOut ? 'Logging out…' : 'Logout'}
              </button>
            </div>
          )}
        </div>
      </div>

      {isMobileMenuOpen && (
        <div className="md:hidden absolute top-16 left-0 w-full bg-white border-b border-[#E3DEE0] shadow-lg z-40 flex flex-col py-2 font-inter">
          <button
            onClick={() => { setIsMobileMenuOpen(false); navigate(homePath); }}
            className={`text-left w-full px-6 py-3 text-sm font-semibold border-b border-gray-100 cursor-pointer ${
              checkActive(homePath) ? "text-[#7A1F3D]" : "text-[#1F1A1C]"
            }`}
          >
            {homeLabel}
          </button>

          <div className="px-6 py-2 border-b border-gray-100">
            <p className="text-xs text-gray-400 font-bold uppercase mb-1">Venue & Booking</p>
            <button onClick={() => { setIsMobileMenuOpen(false); navigate('/venues'); }} className="block w-full text-left py-1 text-[13px] font-semibold text-[#1F1A1C] cursor-pointer">Book Venue</button>
            <a href="#" className="block py-1 text-[13px] font-semibold text-[#1F1A1C]">Booking History</a>
          </div>

          <div className="px-6 py-2 border-b border-gray-100">
            <p className="text-xs text-gray-400 font-bold uppercase mb-1">Events</p>
            {isStudent && (
              <button
                onClick={() => { setIsMobileMenuOpen(false); navigate('/events'); }}
                className="block w-full text-left py-1 text-[13px] font-semibold text-[#1F1A1C] cursor-pointer"
              >
                Browse Events
              </button>
            )}
            {isClub && (
              <>
                <button
                  onClick={() => { setIsMobileMenuOpen(false); navigate('/club/events/new'); }}
                  className="block w-full text-left py-1 text-[13px] font-semibold text-[#1F1A1C] cursor-pointer"
                >
                  Publish Event
                </button>
                <button
                  onClick={() => { setIsMobileMenuOpen(false); navigate('/club/events'); }}
                  className="block w-full text-left py-1 text-[13px] font-semibold text-[#1F1A1C] cursor-pointer"
                >
                  My Published Events
                </button>
                <button
                  onClick={() => { setIsMobileMenuOpen(false); navigate('/events'); }}
                  className="block w-full text-left py-1 text-[13px] font-semibold text-[#1F1A1C] cursor-pointer"
                >
                  Browse Events
                </button>
              </>
            )}
          </div>

          <div className="px-6 py-2 border-b border-gray-100">
            <p className="text-xs text-gray-400 font-bold uppercase mb-1">Help & Support</p>
            <button
              onClick={() => { setIsMobileMenuOpen(false); navigate(faqPath); }}
              className={`block py-1 text-[13px] font-semibold ${
                checkActive(faqPath) ? "text-[#7A1F3D]" : "text-[#1F1A1C]"
              }`}
            >
              FAQ
            </button>
            <a href="https://docs.google.com/forms/d/e/1FAIpQLScKPJLpauxqEzx6vavNyKgUUw9oVKgYx7L5wcDPizUSjgvgig/viewform?usp=publish-editor" target="_blank" rel="noreferrer" className="block py-1 text-[13px] font-semibold text-[#1F1A1C]">Lost Item</a>
            <a href="https://docs.google.com/forms/d/e/1FAIpQLSeE1J0a6KQTBnpRSbUyvReN9HSOOXqBgGY2fvxkH32g2ULMWA/viewform?usp=publish-editor" target="_blank" rel="noreferrer" className="block py-1 text-[13px] font-semibold text-[#1F1A1C]">Feedback</a>
          </div>

          <div className="px-6 py-2">
            <p className="text-xs text-gray-400 font-bold uppercase mb-1">Account</p>
            <button
              onClick={() => { setIsMobileMenuOpen(false); navigate('/notifications'); }}
              className="flex items-center justify-between w-full py-1 text-[13px] font-semibold text-[#1F1A1C] cursor-pointer"
            >
              <span>Notifications</span>
              {unreadCount > 0 && (
                <span className="min-w-[18px] h-[18px] rounded-full bg-[#7A1F3D] text-white text-[10px] font-bold flex items-center justify-center px-1">
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </button>
          </div>
        </div>
      )}
    </header>
  );
}