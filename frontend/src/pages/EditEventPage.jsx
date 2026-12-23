import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { supabase } from '../supabaseClient';
import TopNavbar from '../components/TopNavbar';
import ProfileModal from '../components/ProfileModal';

const API = import.meta.env.VITE_API_URL || 'http://localhost:5000';

const ALLOWED_CATEGORIES = [
  'Leadership', 'Award', 'Career', 'Academic', 'Volunteer',
  'Cultural', 'Sustainability', 'Entrepreneurship', 'Sport', 'Donation', 'Innovation'
];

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

function toISO(d) {
  if (!d) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(d)) return d;
  const p = new Date(d);
  return isNaN(p) ? '' : p.toISOString().slice(0, 10);
}

export default function EditEventPage() {
  const { eventId } = useParams();
  const navigate = useNavigate();
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState({});
  const [notFound, setNotFound] = useState(false);

  const [form, setForm] = useState({
    event_name: '',
    description: '',
    category: '',
    event_date: '',
    end_date: '',
    start_time: '',
    end_time: '',
    location: '',
    expected_attendees: '',
    registration_link: '',
    contact_email: '',
    poster_url: '',
    activity_status: 'Upcoming',
  });

  useEffect(() => {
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
          if (!cancelled) setNotFound(true);
          return;
        }

        if (!cancelled) {
          setForm({
            event_name: data.event_name || '',
            description: data.description || '',
            category: cleanCategory(data.category) || '',
            event_date: toISO(data.event_date),
            end_date: toISO(data.end_date) || toISO(data.event_date),
            start_time: data.start_time ? String(data.start_time).slice(0, 5) : '',
            end_time: data.end_time ? String(data.end_time).slice(0, 5) : '',
            location: data.location || '',
            expected_attendees: data.expected_attendees ?? '',
            registration_link: data.registration_link || '',
            contact_email: data.contact_email || '',
            poster_url: data.poster_url || '',
            activity_status: data.activity_status || 'Upcoming',
          });
        }
      } catch (err) {
        if (!cancelled) setErrors({ _global: err.message });
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    if (eventId) fetchEvent();
    return () => { cancelled = true; };
  }, [eventId]);

  const update = (k, v) => {
    setForm(prev => ({ ...prev, [k]: v }));
    if (errors[k]) setErrors(prev => ({ ...prev, [k]: '' }));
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
    if (!form.start_time) e.start_time = 'Required';
    if (!form.end_time) e.end_time = 'Required';
    if (form.start_time && form.end_time && form.end_time <= form.start_time)
      e.end_time = 'End time must be after start time';
    if (!form.location.trim()) e.location = 'Required';
    if (!form.contact_email.trim()) e.contact_email = 'Required';
    else if (!isValidContact(form.contact_email))
      e.contact_email = 'Enter a valid email or phone number';
    if (form.registration_link && !/^https?:\/\/.+\..+/.test(form.registration_link))
      e.registration_link = 'Must be a valid URL';
    if (form.expected_attendees && Number(form.expected_attendees) < 1)
      e.expected_attendees = 'Must be positive';

    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const handleSave = async () => {
    if (!validate()) return;

    setSaving(true);
    try {
      const payload = {
        event_name: form.event_name.trim(),
        description: form.description.trim(),
        category: cleanCategory(form.category) || null,
        event_date: form.event_date,
        end_date: form.end_date,
        start_time: form.start_time,
        end_time: form.end_time,
        location: form.location.trim(),
        expected_attendees: form.expected_attendees ? Number(form.expected_attendees) : null,
        poster_url: form.poster_url || null,
        registration_link: form.registration_link.trim() || null,
        contact_email: form.contact_email.trim(),
      };

      const { error } = await supabase
        .from('events')
        .update(payload)
        .eq('event_id', eventId);
      if (error) throw error;

      navigate('/club/events');
    } catch (err) {
      alert('Failed to save event: ' + err.message);
    } finally {
      setSaving(false);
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

  if (notFound) {
    return (
      <div className="min-h-screen bg-[#F6F4F5] font-inter text-[#1F1A1C]">
        <TopNavbar role="club_representative" onProfileOpen={setIsProfileOpen} />
        <main className="mx-auto max-w-[1280px] px-4 pb-24 pt-7 sm:px-8 md:px-[60px]">
          <div className="rounded-xl border border-[#E3DEE0] bg-white p-8 text-center">
            <p className="text-[#6B6468]">Event not found.</p>
            <button
              onClick={() => navigate('/club/events')}
              className="mt-4 rounded-lg bg-[#7A1F3D] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#651830] cursor-pointer"
            >
              Back to Events
            </button>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F6F4F5] font-inter text-[#1F1A1C]">
      <TopNavbar role="club_representative" onProfileOpen={setIsProfileOpen} />

      <main className="mx-auto max-w-[1280px] px-4 pb-24 pt-7 sm:px-8 md:px-[60px]">
        <div className="mb-6 flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold sm:text-[28px]">Edit Event</h1>
            <p className="mt-1 text-sm text-[#6B6468]">Update your event details</p>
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

        <div className="rounded-xl border border-[#E3DEE0] bg-white p-4 sm:p-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Event name *" error={errors.event_name}>
              <input
                value={form.event_name}
                onChange={e => update('event_name', e.target.value)}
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

            <Field label="Start Time *" error={errors.start_time}>
              <input
                type="time"
                value={form.start_time}
                onChange={e => update('start_time', to24h(e.target.value))}
                className={INPUT_CLS}
              />
            </Field>

            <Field label="End Time *" error={errors.end_time}>
              <input
                type="time"
                value={form.end_time}
                onChange={e => update('end_time', to24h(e.target.value))}
                className={INPUT_CLS}
              />
            </Field>

            <Field label="Venue / Location *" error={errors.location}>
              <input
                value={form.location}
                onChange={e => update('location', e.target.value)}
                className={INPUT_CLS}
              />
            </Field>

            <Field label="Contact (Email or Phone) *" error={errors.contact_email}>
              <input
                value={form.contact_email}
                onChange={e => update('contact_email', e.target.value)}
                className={INPUT_CLS}
              />
            </Field>

            <Field label="Expected Attendees" error={errors.expected_attendees}>
              <input
                type="number"
                min={1}
                value={form.expected_attendees}
                onChange={e => update('expected_attendees', e.target.value)}
                className={INPUT_CLS}
              />
            </Field>

            <div className="sm:col-span-2">
              <Field label="Description *" error={errors.description}>
                <textarea
                  rows={3}
                  value={form.description}
                  onChange={e => update('description', e.target.value)}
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

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              onClick={handleSave}
              disabled={saving}
              className="rounded-lg bg-[#7A1F3D] px-6 py-3 text-sm font-semibold text-white hover:bg-[#651830] disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Saving…' : 'Save Changes'}
            </button>
            <button
              onClick={() => navigate('/club/events')}
              disabled={saving}
              className="rounded-lg border border-[#E3DEE0] bg-white px-6 py-3 text-sm font-semibold text-[#1F1A1C] hover:bg-[#FAF3F6] disabled:opacity-50 cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      </main>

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