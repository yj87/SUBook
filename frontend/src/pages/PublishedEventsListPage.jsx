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

const FILTERS = ['All Events', 'Upcoming', 'Ongoing', 'Completed'];

export default function PublishedEventsListPage() {
  const navigate = useNavigate();
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('All Events');

  const [deletingId, setDeletingId] = useState(null);
  const [confirmDeleteEvent, setConfirmDeleteEvent] = useState(null);

  useEffect(() => {
    (async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) throw new Error('Not signed in');

        const { data, error: qErr } = await supabase
          .from('events')
          .select('event_id, event_name, event_date, start_time, location, poster_url, activity_status')
          .eq('created_by', user.id)
          .order('event_date', { ascending: false });

        if (qErr) throw qErr;
        setEvents(data || []);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const filtered = useMemo(() => {
    if (filter === 'All Events') return events;
    if (filter === 'Completed') return events.filter(e => e.activity_status === 'Past');
    return events.filter(e => e.activity_status === filter);
  }, [events, filter]);

  const handleDeleteConfirm = async () => {
    if (!confirmDeleteEvent) return;
    setDeletingId(confirmDeleteEvent.event_id);
    try {
      const { error: rpcErr } = await supabase.rpc('delete_club_event', {
        p_event_id: confirmDeleteEvent.event_id,
      });
      if (rpcErr) throw rpcErr;

      setEvents(prev => prev.filter(ev => ev.event_id !== confirmDeleteEvent.event_id));
      setConfirmDeleteEvent(null);
    } catch (err) {
      alert('Failed to delete event: ' + err.message);
    } finally {
      setDeletingId(null);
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
              <button
                onClick={() => navigate('/club/events/new')}
                className="mt-3 rounded-lg bg-[#7A1F3D] px-5 py-2 text-sm font-semibold text-white hover:bg-[#651830]"
              >
                Publish your first event
              </button>
            </div>
          ) : (
            <>
              <p className="mb-4 text-sm text-[#6B6468]">
                Showing <strong className="text-[#1F1A1C]">{filtered.length}</strong> event{filtered.length === 1 ? '' : 's'}
              </p>

              {/* items-stretch ensures every card in the same row has equal height */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 items-stretch">
                {filtered.map(ev => {
                  const badge = STATUS_STYLES[ev.activity_status] || STATUS_STYLES.Upcoming;
                  const dateLabel = ev.event_date
                    ? new Intl.DateTimeFormat('en-MY', { day: 'numeric', month: 'short', timeZone: 'Asia/Kuala_Lumpur' }).format(new Date(ev.event_date))
                    : '—';
                  const timeLabel = ev.start_time ? ev.start_time.slice(0, 5) : '—';

                  return (
                    <div
                      key={ev.event_id}
                      className="rounded-xl border border-[#E3DEE0] bg-white overflow-hidden flex flex-col h-full"
                    >
                      {/* Fixed-height poster */}
                      <div className="w-full h-[140px] bg-[#F0EBED] flex items-center justify-center shrink-0">
                        {ev.poster_url ? (
                          <img src={ev.poster_url} alt={ev.event_name} className="w-full h-full object-cover" />
                        ) : (
                          <p className="text-xs text-[#6B6468]">No poster</p>
                        )}
                      </div>

                      {/* flex-1 + justify-between pushes actions to the bottom */}
                      <div className="p-4 flex-1 flex flex-col justify-between">
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <h3
                              className="text-base font-bold leading-tight min-h-[2.5rem] line-clamp-2"
                              title={ev.event_name}
                            >
                              {ev.event_name}
                            </h3>
                            <span
                              className="shrink-0 rounded-lg px-2.5 py-1 text-[10px] font-semibold"
                              style={{ backgroundColor: badge.bg, color: badge.text }}
                            >
                              {ev.activity_status === 'Past' ? 'Completed' : ev.activity_status}
                            </span>
                          </div>
                          <p className="mt-1 text-xs text-[#6B6468] truncate">
                            {dateLabel} · {timeLabel} · {ev.location || '—'}
                          </p>
                        </div>

                        {/* 3 buttons in one row, aligned across all cards */}
                        <div className="mt-4 flex items-center gap-2">
                          <button
                            onClick={() => navigate(`/club/events/${ev.event_id}/edit`)}
                            className="flex-1 rounded-lg bg-[#7A1F3D] px-3 py-2 text-xs font-semibold text-white hover:bg-[#651830] cursor-pointer"
                          >
                            Edit
                          </button>
                          <button
                            onClick={() => navigate(`/events/${ev.event_id}`)}
                            className="flex-1 rounded-lg bg-[#B8B2B5] px-3 py-2 text-xs font-semibold text-black hover:bg-[#a39d9f] cursor-pointer"
                          >
                            View
                          </button>
                          <button
                            onClick={() => setConfirmDeleteEvent(ev)}
                            disabled={deletingId === ev.event_id}
                            className="flex-1 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs font-semibold text-[#A12632] hover:bg-red-100 disabled:opacity-50 cursor-pointer"
                          >
                            {deletingId === ev.event_id ? '…' : 'Delete'}
                          </button>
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

      {/* Delete Confirmation Modal */}
      {confirmDeleteEvent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-sm rounded-xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-bold text-[#1F1A1C]">Delete Event?</h3>
            <p className="mt-2 text-sm text-[#6B6468]">
              Are you sure you want to delete{' '}
              <strong className="text-[#1F1A1C]">{confirmDeleteEvent.event_name}</strong>?
              This action cannot be undone.
            </p>
            <div className="mt-6 flex justify-end gap-3">
              <button
                onClick={() => setConfirmDeleteEvent(null)}
                disabled={deletingId !== null}
                className="rounded-lg border border-[#E3DEE0] bg-white px-4 py-2 text-sm font-semibold text-[#1F1A1C] hover:bg-[#FAF3F6] cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={handleDeleteConfirm}
                disabled={deletingId !== null}
                className="rounded-lg bg-[#A12632] px-4 py-2 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-50 cursor-pointer"
              >
                {deletingId ? 'Deleting…' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      <ProfileModal isOpen={isProfileOpen} onClose={() => setIsProfileOpen(false)} />
    </div>
  );
}