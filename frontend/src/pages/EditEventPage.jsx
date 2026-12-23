import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { supabase } from '../supabaseClient';
import TopNavbar from '../components/TopNavbar';
import ProfileModal from '../components/ProfileModal';

export default function EditEventPage() {
  const { eventId } = useParams();
  const navigate = useNavigate();
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState({});
  const [form, setForm] = useState({
    event_name: '', description: '', category: '',
    event_date: '', start_time: '', end_time: '',
    location: '', expected_attendees: '',
    registration_link: '', contact_email: '',
    activity_status: 'Upcoming',
  });

  useEffect(() => {
    (async () => {
      try {
        const { data, error } = await supabase
          .from('events')
          .select('*')
          .eq('event_id', eventId)
          .maybeSingle();
        if (error) throw error;
        if (!data) throw new Error('Event not found');

        setForm({
          event_name: data.event_name || '',
          description: data.description || '',
          category: data.category || '',
          event_date: data.event_date || '',
          start_time: data.start_time?.slice(0, 5) || '',
          end_time: data.end_time?.slice(0, 5) || '',
          location: data.location || '',
          expected_attendees: data.expected_attendees || '',
          registration_link: data.registration_link || '',
          contact_email: data.contact_email || '',
          activity_status: data.activity_status || 'Upcoming',
        });
      } catch (err) {
        alert(err.message);
        navigate('/club/events');
      } finally {
        setLoading(false);
      }
    })();
  }, [eventId, navigate]);

  const update = (k, v) => {
    setForm(prev => ({ ...prev, [k]: v }));
    if (errors[k]) setErrors(prev => ({ ...prev, [k]: '' }));
  };

  const validate = () => {
    const e = {};
    if (!form.event_name.trim()) e.event_name = 'Required';
    if (!form.description.trim() || form.description.length < 10)
      e.description = 'Min 10 characters';
    if (!form.event_date) e.event_date = 'Required';
    if (!form.start_time) e.start_time = 'Required';
    if (!form.end_time) e.end_time = 'Required';
    if (form.start_time && form.end_time && form.end_time <= form.start_time)
      e.end_time = 'End time must be after start time';
    if (form.registration_link && !/^https?:\/\/.+\..+/.test(form.registration_link))
      e.registration_link = 'Must be a valid URL';
    if (form.contact_email && !/^\S+@\S+\.\S+$/.test(form.contact_email))
      e.contact_email = 'Invalid email';
    if (form.expected_attendees && Number(form.expected_attendees) < 1)
      e.expected_attendees = 'Must be positive';
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const handleSave = async () => {
    if (!validate()) return;
    setSaving(true);
    try {
      const { error } = await supabase
        .from('events')
        .update({
          event_name: form.event_name.trim(),
          description: form.description.trim(),
          category: form.category.trim() || null,
          event_date: form.event_date,
          start_time: form.start_time,
          end_time: form.end_time,
          location: form.location.trim() || null,
          expected_attendees: form.expected_attendees ? Number(form.expected_attendees) : null,
          registration_link: form.registration_link.trim() || null,
          contact_email: form.contact_email.trim() || null,
          activity_status: form.activity_status,
          updated_at: new Date().toISOString(),
        })
        .eq('event_id', eventId);
      if (error) throw error;
      alert('Event updated successfully!');
      navigate('/club/events');
    } catch (err) {
      alert('Failed to save: ' + err.message);
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F6F4F5] flex items-center justify-center">
        <div className="w-10 h-10 border-4 border-[#7A1F3D] border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F6F4F5] font-inter text-[#1F1A1C]">
      <TopNavbar role="club_representative" onProfileOpen={setIsProfileOpen} />

      <main className="mx-auto max-w-[1280px] px-4 pb-24 pt-7 sm:px-8 md:px-[60px]">
        <div className="mb-6">
          <h1 className="text-2xl font-bold sm:text-[28px]">Edit Published Event</h1>
          <p className="mt-1 text-sm text-[#6B6468]">
            Update event details and save changes.
          </p>
        </div>

        <div className="rounded-xl border border-[#E3DEE0] bg-white p-4 sm:p-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Event name *" error={errors.event_name}>
              <input value={form.event_name} onChange={e => update('event_name', e.target.value)} className="input" />
            </Field>

            <Field label="Category">
              <input value={form.category} onChange={e => update('category', e.target.value)} className="input" />
            </Field>

            <Field label="Date *" error={errors.event_date}>
              <input type="date" value={form.event_date} onChange={e => update('event_date', e.target.value)} className="input" />
            </Field>

            <Field label="Start Time *" error={errors.start_time}>
              <input type="time" value={form.start_time} onChange={e => update('start_time', e.target.value)} className="input" />
            </Field>

            <Field label="End Time *" error={errors.end_time}>
              <input type="time" value={form.end_time} onChange={e => update('end_time', e.target.value)} className="input" />
            </Field>

            <Field label="Venue / Location">
              <input value={form.location} onChange={e => update('location', e.target.value)} className="input" />
            </Field>

            <Field label="Contact Email" error={errors.contact_email}>
              <input value={form.contact_email} onChange={e => update('contact_email', e.target.value)} className="input" />
            </Field>

            <Field label="Expected Attendees" error={errors.expected_attendees}>
              <input type="number" min={1} value={form.expected_attendees} onChange={e => update('expected_attendees', e.target.value)} className="input" />
            </Field>

            <div className="sm:col-span-2">
              <Field label="Description *" error={errors.description}>
                <textarea rows={3} value={form.description} onChange={e => update('description', e.target.value)} className="input resize-none" />
              </Field>
            </div>

            <Field label="Registration Link" error={errors.registration_link}>
              <input value={form.registration_link} onChange={e => update('registration_link', e.target.value)} className="input" />
            </Field>

            <Field label="Activity Status">
              <select value={form.activity_status} onChange={e => update('activity_status', e.target.value)} className="input">
                <option value="Upcoming">Upcoming</option>
                <option value="Ongoing">Ongoing</option>
                <option value="Past">Past</option>
                <option value="Cancelled">Cancelled</option>
              </select>
            </Field>
          </div>

          <div className="mt-6 flex flex-wrap gap-3">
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
              className="rounded-lg border border-[#E3DEE0] bg-white px-6 py-3 text-sm font-semibold text-[#1F1A1C] hover:bg-[#FAF3F6] cursor-pointer"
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