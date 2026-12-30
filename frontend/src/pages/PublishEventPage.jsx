import { useState, useEffect, useRef } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { supabase } from '../supabaseClient';
import TopNavbar from '../components/TopNavbar';
import ProfileModal from '../components/ProfileModal';

const API = import.meta.env.VITE_API_URL || 'http://localhost:5000';

const ALLOWED_CATEGORIES = [
  'Career', 'Award', 'Sport', 'Innovation', 'Cultural', 'Academic',
  'Volunteer', 'Entrepreneurship', 'Sustainability', 'Donation', 'Leadership',
];

const EMPTY_FORM = {
  event_name: '',
  description: '',
  category: '',
  event_date: '',
  end_date: '',
  registration_close_date: '',
  start_time: '',
  end_time: '',
  location: '',
  expected_attendees: '',
  registration_link: '',
  contact_email: '',
};

const INPUT_CLS =
  'w-full h-10 rounded-lg border border-[#E3DEE0] bg-white px-3 text-[13px] text-[#1F1A1C] outline-none transition-colors focus:border-[#7A1F3D]';

function cleanCategory(raw) {
  if (!raw) return '';
  const parts = String(raw).split(/[,/|]/).map(s => s.trim()).filter(Boolean);
  for (const p of parts) {
    const match = ALLOWED_CATEGORIES.find(c => c.toLowerCase() === p.toLowerCase());
    if (match) return match;
  }
  return '';
}

function isValidContact(v) {
  if (!v) return false;
  const s = String(v).trim();
  const emailRe = /^\S+@\S+\.\S+$/;
  const phoneRe = /^[+\d][\d\s\-()]{6,}$/;
  return emailRe.test(s) || phoneRe.test(s);
}

function toISO(d) {
  if (!d) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(d)) return d;
  const p = new Date(d);
  return isNaN(p) ? '' : p.toISOString().slice(0, 10);
}

function to24h(t) {
  if (!t) return '';
  const m = String(t).trim().toUpperCase().match(/^(\d{1,2})(?::(\d{2}))?\s*(AM|PM)?$/);
  if (!m) return '';
  let h = Number(m[1]);
  const min = m[2] || '00';
  const ap = m[3];
  if (ap === 'PM' && h < 12) h += 12;
  if (ap === 'AM' && h === 12) h = 0;
  return `${String(h).padStart(2, '0')}:${min}`;
}

export default function PublishEventPage() {
  const navigate = useNavigate();
  const { eventId } = useParams();
  const isEditMode = Boolean(eventId);

  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [loading, setLoading] = useState(isEditMode);
  const [errors, setErrors] = useState({});
  const [eventStatus, setEventStatus] = useState('Upcoming');

  const [form, setForm] = useState(EMPTY_FORM);

  const fileRef = useRef(null);
  const [posterFile, setPosterFile] = useState(null);
  const [posterPreview, setPosterPreview] = useState('');
  const [posterUrl, setPosterUrl] = useState('');
  const [ocrStatus, setOcrStatus] = useState('');
  const [ocrError, setOcrError] = useState('');
  const [ocrMissingCloseDate, setOcrMissingCloseDate] = useState(false);

  useEffect(() => {
    if (!isEditMode) return;
    let cancelled = false;
    const fetchEvent = async () => {
      try {
        const { data, error } = await supabase
          .from('events')
          .select('*')
          .eq('event_id', eventId)
          .maybeSingle();

        if (error) throw error;
        if (!data) {
          if (!cancelled) setErrors({ _global: 'Event not found.' });
          return;
        }
        if (!cancelled) {
          const status = data.activity_status || 'Upcoming';
          setEventStatus(status);

          if (status === 'Past' || status === 'Cancelled') {
            navigate(`/club/events/${eventId}`, { replace: true });
            return;
          }

          setForm({
            event_name: data.event_name || '',
            description: data.description || '',
            category: cleanCategory(data.category) || '',
            event_date: toISO(data.event_date),
            end_date: toISO(data.end_date) || toISO(data.event_date),
            registration_close_date: toISO(data.registration_close_date),
            start_time: data.start_time ? String(data.start_time).slice(0, 5) : '',
            end_time: data.end_time ? String(data.end_time).slice(0, 5) : '',
            location: data.location || '',
            expected_attendees: data.expected_attendees ?? '',
            registration_link: data.registration_link || '',
            contact_email: data.contact_email || '',
          });
          setPosterUrl(data.poster_url || '');
          if (data.poster_url) {
            setPosterPreview(data.poster_url);
            setPosterFile({ type: 'image/*' });
          }
        }
      } catch (err) {
        if (!cancelled) setErrors({ _global: err.message });
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    fetchEvent();
    return () => { cancelled = true; };
  }, [eventId, isEditMode, navigate]);

  const update = (k, v) => {
    setForm(prev => ({ ...prev, [k]: v }));
    if (errors[k]) setErrors(prev => ({ ...prev, [k]: '' }));
    if (k === 'registration_close_date' && v) setOcrMissingCloseDate(false);
  };

  const handlePosterUpload = async (e) => {
    setOcrError('');
    setOcrMissingCloseDate(false);
    const file = e.target.files?.[0];
    if (!file) return;

    if (!['image/jpeg', 'image/png', 'application/pdf'].includes(file.type)) {
      setOcrError('Only JPG, PNG, or PDF allowed.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setOcrError('Max file size 5 MB.');
      return;
    }

    setPosterFile(file);
    setPosterPreview(URL.createObjectURL(file));

    setOcrStatus('uploading');
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('Not signed in');

      const ext = file.name.split('.').pop();
      const path = `${user.id}/event-posters/${Date.now()}.${ext}`;

      const { error: upErr } = await supabase.storage
        .from('event-posters')
        .upload(path, file, { upsert: true });
      if (upErr) throw upErr;

      const { data: { publicUrl } } = supabase.storage
        .from('event-posters')
        .getPublicUrl(path);

      setPosterUrl(publicUrl);

      setOcrStatus('scanning');
      const res = await fetch(`${API}/api/ocr-from-url`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: publicUrl, mode: 'event-poster' }),
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.error || `OCR failed (${res.status})`);
      }
      const extracted = await res.json();

      if (extracted?.isEventPoster === false) {
        setOcrError(
          extracted.reason
            ? `${extracted.reason} Please upload an actual event poster, or fill the form manually.`
            : 'This does not look like an event poster. Please upload a valid event poster, or fill the form manually.'
        );
        setOcrStatus('error');
        return;
      }

      const pick = (...keys) => {
        for (const k of keys) {
          const v = extracted?.[k];
          if (v !== null && v !== undefined && String(v).trim() !== '') return v;
        }
        return null;
      };

      const attendeesRaw = pick('expectedAttendees', 'expected_attendees', 'attendees');
      const attendeesNum = attendeesRaw ? Number(String(attendeesRaw).replace(/[^\d]/g, '')) : 0;

      const startDateRaw = pick('eventDate', 'event_date', 'date', 'startDate', 'start_date');
      const endDateRaw   = pick('endDate', 'end_date', 'dateEnd', 'date_end');
      const closeDateRaw = pick('registrationCloseDate', 'registration_close_date', 'registrationDeadline', 'closeDate');

      const closeDateISO = toISO(closeDateRaw);
      if (!closeDateISO) {
        setOcrMissingCloseDate(true);
      }

      setForm(prev => {
        const startDate = toISO(startDateRaw) || prev.event_date;
        const endDate   = toISO(endDateRaw)   || startDate || prev.end_date;
        return {
          ...prev,
          event_name:               pick('eventName', 'event_name', 'title')       || prev.event_name,
          category:                 cleanCategory(pick('category'))                || prev.category,
          event_date:               startDate,
          end_date:                 endDate,
          registration_close_date:  closeDateISO                                   || prev.registration_close_date,
          start_time:               to24h(pick('startTime', 'start_time'))         || prev.start_time,
          end_time:                 to24h(pick('endTime', 'end_time'))             || prev.end_time,
          location:                 pick('venue', 'location')                      || prev.location,
          description:              pick('description', 'eventPurpose')            || prev.description,
          contact_email:            pick('contact', 'contact_email', 'email')      || prev.contact_email,
          expected_attendees:       attendeesNum > 0 ? attendeesNum : prev.expected_attendees,
          registration_link:        pick('registrationLink', 'registration_link')  || prev.registration_link,
        };
      });
      setOcrStatus('done');
    } catch (err) {
      setOcrError(err.message);
      setOcrStatus('error');
    }
  };

  const validate = () => {
    const e = {};
    if (!form.event_name.trim()) e.event_name = 'Required';
    if (!form.description.trim() || form.description.length < 10)
      e.description = 'Min 10 characters';
    if (!form.category) e.category = 'Required';
    if (!form.event_date) e.event_date = 'Required';
    if (!form.end_date) e.end_date = 'Required';
    if (form.event_date && form.end_date && form.end_date < form.event_date)
      e.end_date = 'End date must be on or after start date';
    if (!form.registration_close_date) {
      e.registration_close_date = 'Required';
    } else if (form.event_date && form.registration_close_date > form.event_date) {
      e.registration_close_date = 'Close date must be on or before start date';
    }

    if (!form.start_time) e.start_time = 'Required';
    if (!form.end_time) e.end_time = 'Required';

    if (
      form.start_time &&
      form.end_time &&
      form.event_date &&
      form.end_date &&
      form.event_date === form.end_date &&
      form.end_time <= form.start_time
    ) {
      e.end_time = 'End time must be after start time';
    }

    if (!form.location.trim()) e.location = 'Required';
    if (!form.contact_email.trim()) e.contact_email = 'Required';
    else if (!isValidContact(form.contact_email)) e.contact_email = 'Enter a valid email or phone number';
    if (form.registration_link && !/^https?:\/\/.+\..+/.test(form.registration_link))
      e.registration_link = 'Must be a valid URL';
    if (form.expected_attendees && Number(form.expected_attendees) < 1)
      e.expected_attendees = 'Must be positive';

    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const handleSubmit = async () => {
    if (!validate()) return;

    setSaving(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('Not signed in');

      const payload = {
        event_name: form.event_name.trim(),
        description: form.description.trim(),
        category: cleanCategory(form.category) || null,
        event_date: form.event_date,
        end_date: form.end_date,
        registration_close_date: form.registration_close_date,
        start_time: form.start_time,
        end_time: form.end_time,
        location: form.location.trim(),
        expected_attendees: form.expected_attendees ? Number(form.expected_attendees) : null,
        poster_url: posterUrl || null,
        registration_link: form.registration_link.trim() || null,
        contact_email: form.contact_email.trim(),
        activity_status: 'Upcoming',
      };

      if (isEditMode) {
        const { error: rpcErr } = await supabase.rpc('update_club_event', {
          p_event_id: eventId,
          payload,
        });
        if (rpcErr) throw rpcErr;
      } else {
        const { error: rpcErr } = await supabase.rpc('publish_club_event', { payload });
        if (rpcErr) throw rpcErr;
      }

      navigate('/club/events');
    } catch (err) {
      alert((isEditMode ? 'Failed to save event: ' : 'Failed to publish event: ') + err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleCancelEvent = async () => {
    setCancelling(true);
    try {
      const { error } = await supabase.rpc('cancel_club_event', {
        p_event_id: eventId,
      });
      if (error) throw error;
      navigate('/club/events');
    } catch (err) {
      alert('Failed to cancel event: ' + err.message);
    } finally {
      setCancelling(false);
      setShowCancelModal(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F6F4F5] font-inter text-[#1F1A1C]">
        <TopNavbar role="club_representative" onProfileOpen={setIsProfileOpen} />
        <main className="mx-auto max-w-[1280px] px-4 pb-24 pt-7 sm:px-8 md:px-[60px]">
          <p className="text-[#6B6468]">Loading event…</p>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F6F4F5] font-inter text-[#1F1A1C]">
      <TopNavbar role="club_representative" onProfileOpen={setIsProfileOpen} />

      <main className="mx-auto max-w-[1280px] px-4 pb-24 pt-7 sm:px-8 md:px-[60px]">
        <div className="mb-6 flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold sm:text-[28px]">
              {isEditMode ? 'Edit Event' : 'Publish Event'}
            </h1>
            <p className="mt-1 text-sm text-[#6B6468]">
              {isEditMode
                ? 'Update your event details'
                : 'Upload a poster – AI OCR fills in the details'}
            </p>
          </div>
          <button
            onClick={() => navigate('/club/events')}
            className="text-sm font-semibold text-[#7A1F3D] hover:underline cursor-pointer"
          >
            ← Back to Events
          </button>
        </div>

        {errors._global && (
          <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {errors._global}
          </div>
        )}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[400px_1fr]">
          {/* LEFT: Poster + OCR */}
          <div className="rounded-xl border border-[#E3DEE0] bg-white p-4 sm:p-5 h-fit">
            <p className="text-xs font-semibold text-[#6B6468] mb-2">Event Poster</p>

            <input
              ref={fileRef}
              type="file"
              accept=".jpg,.jpeg,.png,.pdf"
              className="hidden"
              onChange={handlePosterUpload}
            />

            {!posterPreview ? (
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="w-full h-[320px] sm:h-[420px] border-2 border-dashed border-[#E3DEE0] rounded-xl flex flex-col items-center justify-center text-[#6B6468] hover:bg-[#FAF3F6] cursor-pointer"
              >
                <p className="text-sm font-semibold">Click to upload poster</p>
                <p className="text-xs mt-1">JPG, PNG or PDF · Max 5 MB</p>
              </button>
            ) : (
              <div className="space-y-3">
                <div className="rounded-[10px] overflow-hidden bg-[#F0EBED] flex items-center justify-center h-[320px] sm:h-[420px]">
                  {posterFile?.type?.startsWith('image/') ? (
                    <img src={posterPreview} alt="Poster preview" className="max-h-full max-w-full object-contain" />
                  ) : (
                    <iframe
                      src={posterPreview}
                      title="Poster Preview"
                      className="w-full h-full border-none"
                    />
                  )}
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    className="text-xs font-semibold text-[#7A1F3D] hover:underline"
                  >
                    Replace
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPosterFile(null);
                      setPosterPreview('');
                      setPosterUrl('');
                      setOcrStatus('');
                      setOcrError('');
                      setOcrMissingCloseDate(false);
                    }}
                    className="text-xs font-semibold text-red-600 hover:underline"
                  >
                    Remove
                  </button>
                </div>
              </div>
            )}

            {ocrStatus === 'scanning' && (
              <div className="mt-3 inline-flex items-center gap-2 rounded-full bg-[#FFF3CD] px-3 py-1 text-xs font-semibold text-[#8A6D00]">
                <span className="w-3 h-3 border-2 border-current border-t-transparent rounded-full animate-spin" />
                AI is extracting details…
              </div>
            )}
            {ocrStatus === 'done' && (
              <div className="mt-3 inline-flex items-center rounded-full bg-[#D4F1DC] px-3 py-1 text-xs font-semibold text-[#17703A]">
                AI OCR extracted
              </div>
            )}

            {ocrError && (
              <div className="mt-3 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2">
                <p className="text-xs font-semibold text-[#A12632]">{ocrError}</p>
              </div>
            )}
          </div>

          {/* RIGHT: Form */}
          <div className="rounded-xl border border-[#E3DEE0] bg-white p-4 sm:p-6">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Event name *" error={errors.event_name}>
                <input
                  value={form.event_name}
                  onChange={e => update('event_name', e.target.value)}
                  placeholder="e.g. Tech Talk: AI in Industry"
                  className={INPUT_CLS}
                />
              </Field>

              <Field label="Category *" error={errors.category}>
                <select
                  value={form.category}
                  onChange={e => update('category', e.target.value)}
                  className={INPUT_CLS}
                >
                  <option value="">Select category…</option>
                  {ALLOWED_CATEGORIES.map(cat => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                </select>
                {!form.category && ocrStatus === 'done' && (
                  <p className="mt-1 text-xs text-[#8A6D00]">
                    AI couldn't match a category. Please pick one manually.
                  </p>
                )}
              </Field>

              <Field label="Start Date *" error={errors.event_date}>
                <input
                  type="date"
                  value={form.event_date}
                  onChange={e => {
                    const v = e.target.value;
                    update('event_date', v);
                    if (!form.end_date || form.end_date === form.event_date) {
                      update('end_date', v);
                    }
                  }}
                  className={INPUT_CLS}
                />
              </Field>

              <Field label="End Date *" error={errors.end_date}>
                <input
                  type="date"
                  value={form.end_date}
                  min={form.event_date || undefined}
                  onChange={e => update('end_date', e.target.value)}
                  className={INPUT_CLS}
                />
              </Field>

              <Field label="Registration Close Date *" error={errors.registration_close_date}>
                <input
                  type="date"
                  value={form.registration_close_date}
                  max={form.event_date || undefined}
                  onChange={e => update('registration_close_date', e.target.value)}
                  className={INPUT_CLS}
                />
                {!form.registration_close_date && (ocrStatus === 'done' || ocrMissingCloseDate) && (
                  <p className="mt-1 text-xs text-[#8A6D00]">
                    AI couldn't find a registration close date. Please enter it manually.
                  </p>
                )}
              </Field>

              <div className="hidden sm:block" />

              <Field label="Start Time *" error={errors.start_time}>
                <input
                  type="time"
                  value={form.start_time}
                  onChange={e => update('start_time', e.target.value)}
                  className={INPUT_CLS}
                />
              </Field>

              <Field label="End Time *" error={errors.end_time}>
                <input
                  type="time"
                  value={form.end_time}
                  onChange={e => update('end_time', e.target.value)}
                  className={INPUT_CLS}
                />
              </Field>

              <Field label="Venue / Location *" error={errors.location}>
                <input
                  value={form.location}
                  onChange={e => update('location', e.target.value)}
                  placeholder="e.g. Seminar Hall, SUB"
                  className={INPUT_CLS}
                />
              </Field>

              <Field label="Contact (Email or Phone) *" error={errors.contact_email}>
                <input
                  value={form.contact_email}
                  onChange={e => update('contact_email', e.target.value)}
                  placeholder="club@utm.my or +60 12-345 6789"
                  className={INPUT_CLS}
                />
              </Field>

              <Field label="Expected Attendees" error={errors.expected_attendees}>
                <input
                  type="number"
                  min={1}
                  value={form.expected_attendees}
                  onChange={e => update('expected_attendees', e.target.value)}
                  placeholder="e.g. 50"
                  className={INPUT_CLS}
                />
              </Field>

              <div className="sm:col-span-2">
                <Field label="Description *" error={errors.description}>
                  <textarea
                    rows={3}
                    value={form.description}
                    onChange={e => update('description', e.target.value)}
                    placeholder="Describe your event…"
                    className="w-full rounded-lg border border-[#E3DEE0] bg-white px-3 py-2 text-[13px] text-[#1F1A1C] outline-none transition-colors focus:border-[#7A1F3D] resize-none"
                  />
                </Field>
              </div>

              <div className="sm:col-span-2">
                <Field label="External Registration Link" error={errors.registration_link}>
                  <input
                    value={form.registration_link}
                    onChange={e => update('registration_link', e.target.value)}
                    placeholder="https://forms.gle/…"
                    className={INPUT_CLS}
                  />
                </Field>
              </div>
            </div>

            <p className="mt-4 text-xs font-bold text-[#F52A2A]">
              *Edit any incorrect field before confirming.
            </p>

            <div className="mt-4 flex flex-wrap items-center gap-3">
              <button
                onClick={handleSubmit}
                disabled={saving || cancelling}
                className="rounded-lg bg-[#7A1F3D] px-6 py-3 text-sm font-semibold text-white hover:bg-[#651830] disabled:opacity-50 cursor-pointer"
              >
                {saving
                  ? (isEditMode ? 'Saving…' : 'Publishing…')
                  : (isEditMode ? 'Save Changes' : 'Preview & Publish Event')}
              </button>

              {isEditMode && eventStatus === 'Upcoming' && (
                <button
                  type="button"
                  onClick={() => setShowCancelModal(true)}
                  disabled={saving || cancelling}
                  className="rounded-lg border border-red-300 bg-red-50 px-6 py-3 text-sm font-semibold text-[#A12632] hover:bg-red-100 disabled:opacity-50 cursor-pointer"
                >
                  {cancelling ? 'Cancelling…' : 'Cancel Event'}
                </button>
              )}

              <p className="text-xs text-[#6B6468]">
                Registration and event payment are handled outside SUBook.
              </p>
            </div>
          </div>
        </div>
      </main>

      {showCancelModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-sm rounded-xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-bold text-[#1F1A1C]">Cancel Event?</h3>
            <p className="mt-2 text-sm text-[#6B6468]">
              Are you sure you want to cancel{' '}
              <strong className="text-[#1F1A1C]">{form.event_name || 'this event'}</strong>?
              It will be marked as Cancelled and hidden from your published events list.
            </p>
            <div className="mt-6 flex justify-end gap-3">
              <button
                onClick={() => setShowCancelModal(false)}
                disabled={cancelling}
                className="rounded-lg border border-[#E3DEE0] bg-white px-4 py-2 text-sm font-semibold text-[#1F1A1C] hover:bg-[#FAF3F6] cursor-pointer"
              >
                Keep Event
              </button>
              <button
                onClick={handleCancelEvent}
                disabled={cancelling}
                className="rounded-lg bg-[#A12632] px-4 py-2 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-50 cursor-pointer"
              >
                {cancelling ? 'Cancelling…' : 'Cancel Event'}
              </button>
            </div>
          </div>
        </div>
      )}

      <ProfileModal isOpen={isProfileOpen} onClose={() => setIsProfileOpen(false)} />
    </div>
  );
}

function Field({ label, error, children }) {
  return (
    <div>
      <label className="block text-xs font-semibold text-[#6B6468] mb-1.5">{label}</label>
      {children}
      {error && <p className="mt-1 text-xs text-[#A12632]">{error}</p>}
    </div>
  );
}