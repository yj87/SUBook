import { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { supabase } from '../supabaseClient';

export default function MPPSidebar({ isMobileMenuOpen, setIsMobileMenuOpen, setIsProfileOpen }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [loggingOut, setLoggingOut] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);

  useEffect(() => {
    const fetchPendingCount = async () => {
      const { count, error } = await supabase
        .from('bookings')
        .select('*', { count: 'exact', head: true })
        .eq('status', 'pending_approval');
      
      if (!error) {
        setPendingCount(count || 0);
      }
    };

    fetchPendingCount();

    const channel = supabase
      .channel('realtime-pending-bookings')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'bookings' },
        (payload) => {
          fetchPendingCount();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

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

  // Venue Management stays highlighted while one venue is being managed.
  const isActive = (path) =>
    location.pathname === path ||
    (path === '/mpp-dashboard/venue-management' && location.pathname.startsWith(`${path}/`))||
    (path === '/mpp-dashboard/reports' && location.pathname.startsWith(`${path}/`));
  const navItems = [
    { label: 'Dashboard', path: '/mpp-dashboard' },
    { label: 'My Approval', path: '/mpp-dashboard/requests', badge: pendingCount },
    { label: 'Calendar', path: '/mpp-dashboard/calendar' },
    { label: 'All Bookings', path: '/mpp-dashboard/bookings' },
    { label: 'Venue Management', path:'/mpp-dashboard/venue-management'},
    { label: 'Transaction History', path:'/mpp-dashboard/transaction-history' },
    { label: 'Reports & Analytics', path: '/mpp-dashboard/reports' },
  ];

  return (
    <>
      {/* Mobile Overlay */}
      {isMobileMenuOpen && (
        <div 
          className="fixed inset-0 bg-black/50 z-40 md:hidden" 
          onClick={() => setIsMobileMenuOpen(false)}
        ></div>
      )}

      <aside className={`
        fixed md:sticky md:top-0 inset-y-0 left-0 z-50 w-[220px] bg-[#7A1F3D] text-white flex min-h-screen h-screen flex-col shrink-0 transition-transform duration-300 overflow-hidden
        ${isMobileMenuOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'}
      `}>
        
        {/* NEW WRAPPER: handles the scrolling */}
        <div className="flex flex-col h-full overflow-y-auto">
          
          {/* TOP SECTION */}
          <div>
            <div className="px-6 pt-6 pb-4 flex justify-between items-center">
              <div>
                <h1 className="text-[22px] font-bold">SUBook</h1>
                <p className="text-[#E9C7D3] text-xs">MPP Admin</p>
              </div>
              <button className="md:hidden text-white" onClick={() => setIsMobileMenuOpen(false)}>
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M6 18L18 6M6 6l12 12"/></svg>
              </button>
            </div>

            <nav className="flex flex-col mt-4">
              {navItems.map(({ label, path, badge }) => (
                <button
                  key={label}
                  onClick={path ? () => navigate(path) : undefined}
                  className={`flex items-center justify-between px-6 py-4 text-sm transition-colors cursor-pointer w-full ${
                    path && isActive(path) ? 'bg-[#5E1730] font-semibold' : 'hover:bg-[#5E1730]'
                  }`}
                >
                  <span>{label}</span>
                  {badge > 0 && (
                    <span className="flex h-5 min-w-[20px] px-1 items-center justify-center rounded-full bg-[#DC2626] text-[10px] font-bold text-white shadow-sm">
                      {badge > 99 ? '99+' : badge}
                    </span>
                  )}
                </button>
              ))}
            </nav>
          </div>

          {/* BOTTOM SECTION (Pinned to bottom using mt-auto) */}
          <div className="p-6 border-t border-[#5E1730] flex flex-col gap-4 mt-auto">
            <button
              onClick={() => { setIsProfileOpen(true); setIsMobileMenuOpen(false); }}
              className="text-left text-sm font-semibold hover:text-[#E9C7D3] transition-colors cursor-pointer"
            >
              Profile Settings
            </button>
            <button
              onClick={handleLogout}
              disabled={loggingOut}
              className="flex items-center gap-2 text-left text-sm font-semibold hover:text-[#E9C7D3] transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {loggingOut && (
                <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
              )}
              {loggingOut ? 'Logging out…' : 'Log Out'}
            </button>
          </div>

        </div>
      </aside>
    </>
  );
}