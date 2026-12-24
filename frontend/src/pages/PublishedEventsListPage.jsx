import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../supabaseClient';
import TopNavbar from '../components/TopNavbar';
import ProfileModal from '../components/ProfileModal';

const STATUS_STYLES = {
  Upcoming:  { bg: '#D4F1DC', text: '#17703A' },
  Ongoing:   { bg: '#CAF2F4', text: '#384DD8' },
  Past:      { bg: '#FFF3CD', text: '#000' },
  Cancelled: { bg: '#FADADD', text: '#A12632' },
};

const FILTERS = ['All Events', 'Upcoming', 'Ongoing', 'Past', 'Cancelled'];

// Priority for sorting: active first, past/cancelled at the back
const STATUS_PRIORITY = {
  Ongoing: 0,
  Upcoming: 1,
  Past: 2,
  Cancelled: 3,
};

function formatDate(d) {
  if (!d) return '—';
  return new Intl.DateTimeFormat('en-MY', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kuala_Lumpur',
  }).format(new Date(d));
}

function formatTime(t) {
  if (!t) return '—';
  return String(t).slice(0, 5); // HH:MM
}

export default function PublishedEventsListPage() {
  const navigate = useNavigate();
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('All Events');

  const [cancellingId, setCancellingId] = useState(null);
  const [confirmCancelEvent, setConfirmCancelEvent] = useState(null);

  const fetchEvents = async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('Not signed in');

      const { data, error: qErr } = await supabase
        .from('events')
        .select('event_id, event_name, event_date, end_date, start_time, end_time, location, poster_url, activity_status')
        .eq('created_by', user.id)
        .order('event_date', { ascending: false });

      if (qErr) throw qErr;
      setEvents(data || []);
      setError('');
    } catch (err) {
      if (!silent) setError(err.message);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  // Initial load
  useEffect(() => {
    fetchEvents();
  }, []);

  // Realtime subscription for UPDATE/INSERT/DELETE on events
  useEffect(() => {
    const channel = supabase
      .channel('events-live-status')
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'events' },
        (payload) => {
          const updated = payload.new;
          setEvents(prev =>
            prev.map(ev =>
              ev.event_id === updated.event_id
                ? { ...ev, ...updated }
                : ev
            )
          );
        }
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'events' },
        () => fetchEvents(true)
      )
      .on(
        'postgres_changes',
        { event: 'DELETE', schema: 'public', table: 'events' },
        (payload) => {
          setEvents(prev => prev.filter(ev => ev.event_id !== payload.old.event_id));
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  // Fallback polling every 15s in case cron/Realtime lags
  useEffect(() => {
    const id = setInterval(() => fetchEvents(true), 15_000);
    return () => clearInterval(id);
  }, []);

  const filtered = useMemo(() => {
    const list =
      filter === 'All Events'
        ? events.filter(e => e.activity_status !== 'Cancelled')
        : events.filter(e => e.activity_status === filter);

    return [...list].sort((a, b) => {
      const pa = STATUS_PRIORITY[a.activity_status] ?? 99;
      const pb = STATUS_PRIORITY[b.activity_status] ?? 99;
      if (pa !== pb) return pa - pb;
      // Within same status: newest event_date first
      return new Date(b.event_date) - new Date(a.event_date);
    });
  }, [events, filter]);

  const handleCancelConfirm = async () => {
    if (!confirmCancelEvent) return;
    setCancellingId(confirmCancelEvent.event_id);
    try {
      const { error: rpcErr } = await supabase.rpc('cancel_club_event', {
        p_event_id: confirmCancelEvent.event_id,
      });
      if (rpcErr) throw rpcErr;

      setEvents(prev =>
        prev.map(ev =>
          ev.event_id === confirmCancelEvent.event_id
            ? { ...ev, activity_status: 'Cancelled' }
            : ev
        )
      );
      setConfirmCancelEvent(null);
    } catch (err) {
      alert('Failed to cancel event: ' + err.message);
    } finally {
      setCancellingId(null);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F4F5] font-inter text-[#1F1A1C]">
      <TopNavbar role="club_representative" onProfileOpen={setIsProfileOpen} />

      <main className="mx-auto max-w-[1280px] px-4 pb-24 pt-7 sm:px-8 md:px-[60px]">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold sm:text-[28px]">My Published Events</h1>
            <p className="mt-1 text-sm text-[#6B6468]">
              Manage and update your club's published events.
            </p>
          </div>
          <button
            onClick={() => navigate('/club/events/new')}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#F2B705] px-5 py-3 text-sm font-semibold text-[#1F1A1C] hover:bg-yellow-400 cursor-pointer"
          >
            + Publish New Event
          </button>
        </div>

        <div className="mt-6 flex flex-wrap gap-2">
          {FILTERS.map(f => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`rounded-full px-4 py-2 text-xs font-semibold cursor-pointer transition-colors ${
                filter === f
                  ? 'bg-[#7A1F3D] text-white'
                  : 'bg-[#E0E0E0] text-[#1F1A1C] hover:bg-[#d0d0d0]'
              }`}
            >
              {f}
            </button>
          ))}
        </div>

        <div className="mt-6 rounded-xl border border-[#E3DEE0] bg-white p-4 sm:p-6">
          {loading ? (
            <p className="py-10 text-center text-sm text-[#6B6468]">Loading events…</p>
          ) : error ? (
            <p className="py-10 text-center text-sm text-red-700">{error}</p>
          ) : filtered.length === 0 ? (
            <div className="py-10 text-center">
              <p className="text-sm text-[#6B6468]">No events found.</p>
              {filter !== 'Cancelled' && (
                <button
                  onClick={() => navigate('/club/events/new')}
                  className="mt-3 rounded-lg bg-[#7A1F3D] px-5 py-2 text-sm font-semibold text-white hover:bg-[#651830]"
                >
                  Publish your first event
                </button>
              )}
            </div>
          ) : (
            <>
              <p className="mb-4 text-sm text-[#6B6468]">
                Showing <strong className="text-[#1F1A1C]">{filtered.length}</strong> event{filtered.length === 1 ? '' : 's'}
              </p>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 items-stretch">
                {filtered.map(ev => {
                  const status = ev.activity_status || 'Upcoming';
                  const badge = STATUS_STYLES[status] || STATUS_STYLES.Upcoming;

                  const startLabel = `${formatDate(ev.event_date)} · ${formatTime(ev.start_time)}`;
                  const endLabel = `${formatDate(ev.end_date || ev.event_date)} · ${formatTime(ev.end_time)}`;

                  const isCancelled = status === 'Cancelled';
                  const isPast = status === 'Past';
                  const canEdit = status === 'Upcoming' || status === 'Ongoing';
                  const canCancel = status === 'Upcoming';

                  return (
                    <div
                      key={ev.event_id}
                      className="rounded-xl border border-[#E3DEE0] bg-white overflow-hidden flex flex-col h-full"
                    >
                      <div className="w-full h-[140px] bg-[#F0EBED] flex items-center justify-center shrink-0">
                        {ev.poster_url ? (
                          <img
                            src={ev.poster_url}
                            alt={ev.event_name}
                            className={`w-full h-full object-cover ${isCancelled ? 'opacity-50 grayscale' : ''}`}
                          />
                        ) : (
                          <p className="text-xs text-[#6B6468]">No poster</p>
                        )}
                      </div>

                      <div className="p-4 flex-1 flex flex-col justify-between">
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <h3
                              className={`text-base font-bold leading-tight min-h-[2.5rem] line-clamp-2 ${
                                isCancelled ? 'text-[#6B6468] line-through' : ''
                              }`}
                              title={ev.event_name}
                            >
                              {ev.event_name}
                            </h3>
                            <span
                              className="shrink-0 rounded-lg px-2.5 py-1 text-[10px] font-semibold"
                              style={{ backgroundColor: badge.bg, color: badge.text }}
                            >
                              {status}
                            </span>
                          </div>

                          {/* Start & End Date/Time */}
                          <div className="mt-2 text-xs text-[#6B6468] space-y-0.5">
                            <p className="truncate"><span className="font-semibold text-[#1F1A1C]">Start:</span> {startLabel}</p>
                            <p className="truncate"><span className="font-semibold text-[#1F1A1C]">End:</span> {endLabel}</p>
                            <p className="truncate">{ev.location || '—'}</p>
                          </div>
                        </div>

                        <div className="mt-4 flex items-center gap-2">
                          {isCancelled ? (
                            <p className="w-full rounded-lg bg-[#FADADD]/60 px-3 py-2 text-center text-xs font-semibold text-[#A12632]">
                              This event has been cancelled
                            </p>
                          ) : (
                            <>
                              {canEdit && (
                                <button
                                  onClick={() => navigate(`/club/events/${ev.event_id}/edit`)}
                                  className="flex-1 rounded-lg bg-[#7A1F3D] px-3 py-2 text-xs font-semibold text-white hover:bg-[#651830] cursor-pointer"
                                >
                                  Edit
                                </button>
                              )}
                              <button
                                onClick={() => navigate(`/events/${ev.event_id}`)}
                                className={`${
                                  isPast ? 'w-full' : 'flex-1'
                                } rounded-lg bg-[#B8B2B5] px-3 py-2 text-xs font-semibold text-black hover:bg-[#a39d9f] cursor-pointer`}
                              >
                                View
                              </button>
                              {canCancel && (
                                <button
                                  onClick={() => setConfirmCancelEvent(ev)}
                                  disabled={cancellingId === ev.event_id}
                                  className="flex-1 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs font-semibold text-[#A12632] hover:bg-red-100 disabled:opacity-50 cursor-pointer"
                                >
                                  {cancellingId === ev.event_id ? '…' : 'Cancel'}
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </main>

      {/* Cancel Confirmation Modal */}
      {confirmCancelEvent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-sm rounded-xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-bold text-[#1F1A1C]">Cancel Event?</h3>
            <p className="mt-2 text-sm text-[#6B6468]">
              Are you sure you want to cancel{' '}
              <strong className="text-[#1F1A1C]">{confirmCancelEvent.event_name}</strong>?
              It will be marked as Cancelled and hidden from your active events list.
            </p>
            <div className="mt-6 flex justify-end gap-3">
              <button
                onClick={() => setConfirmCancelEvent(null)}
                disabled={cancellingId !== null}
                className="rounded-lg border border-[#E3DEE0] bg-white px-4 py-2 text-sm font-semibold text-[#1F1A1C] hover:bg-[#FAF3F6] cursor-pointer"
              >
                Keep Event
              </button>
              <button
                onClick={handleCancelConfirm}
                disabled={cancellingId !== null}
                className="rounded-lg bg-[#A12632] px-4 py-2 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-50 cursor-pointer"
              >
                {cancellingId ? 'Cancelling…' : 'Cancel Event'}
              </button>
            </div>
          </div>
        </div>
      )}

      <ProfileModal isOpen={isProfileOpen} onClose={() => setIsProfileOpen(false)} />
    </div>
  );
}