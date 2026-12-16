import { useState } from 'react';
import { buildBookingDetailSections } from '../utils/bookingDetails';
import { getBookingStatusStyle } from '../utils/bookingStatusStyles';

// Only ever send people to web links, never to something like a javascript: address.
const isWebLink = (value) => {
  try {
    const { protocol } = new URL(value);
    return protocol === 'https:' || protocol === 'http:';
  } catch {
    return false;
  }
};

export default function BookingDetailsModal({ booking, onClose, onGoToApproval, onSendReminder }) {
  // Result of the last reminder, remembered with its booking so it never shows on another booking.
  const [reminder, setReminder] = useState(null);

  if (!booking) return null;

  const current = reminder && reminder.bookingId === booking.booking_id ? reminder : null;
  const sending = current?.state === 'sending';

  const handleSendReminder = async () => {
    if (sending) return;
    const bookingId = booking.booking_id;
    setReminder({ bookingId, state: 'sending' });
    try {
      await onSendReminder(booking);
      setReminder({ bookingId, state: 'sent' });
    } catch (error) {
      setReminder({ bookingId, state: 'error', message: error?.message || 'Unable to send the reminder.' });
    }
  };

  const status = getBookingStatusStyle(booking.status);
  const sections = buildBookingDetailSections(booking);

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/40 p-4"
      role="presentation"
      onMouseDown={onClose}
    >
      <section
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl bg-white p-5 shadow-2xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="booking-details-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-[#7A1F3D]">
              Booking details
            </p>
            <h2 id="booking-details-title" className="mt-1 text-lg font-bold text-[#1F1A1C]">{booking.title}</h2>
            <p className="mt-2 text-sm font-semibold text-[#1F1A1C]">
              <span className={`mr-2 inline-block h-2 w-2 rounded-full ${status.dot}`} />
              {status.label}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer text-2xl leading-none text-[#6B6468]"
            aria-label="Close booking details"
          >
            &times;
          </button>
        </div>

        {sections.map((section) => (
          <div key={section.title} className="mt-5 border-t border-[#EEE8EA] pt-4">
            <h3 className="text-xs font-bold uppercase tracking-wide text-[#7A1F3D]">
              {section.title}
            </h3>
            <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2.5 text-sm">
              {section.rows.map((item) => (
                <div key={item.label} className="contents">
                  <dt className="font-semibold text-[#6B6468]">{item.label}</dt>
                  <dd className={`break-words text-[#1F1A1C] ${item.mono ? 'font-mono text-[13px]' : ''}`}>
                    {item.href ? (
                      isWebLink(item.href) ? (
                        <a
                          href={item.href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-semibold text-[#7A1F3D] underline"
                        >
                          {item.value}
                        </a>
                      ) : (
                        '—'
                      )
                    ) : (
                      item.value
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        ))}

        {/* MPP can remind the applicant to pay */}
        {booking.status === 'approved_awaiting_payment' && onSendReminder && (
          <div className="mt-6 border-t border-[#EEE8EA] pt-4">
            <button
              type="button"
              onClick={handleSendReminder}
              disabled={sending}
              className="cursor-pointer w-full rounded-lg bg-[#F2B705] px-4 py-2.5 text-sm font-semibold text-[#1F1A1C] hover:bg-yellow-500 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {sending ? 'Sending…' : 'Send Reminder'}
            </button>
            {current?.state === 'sent' && (
              <p role="status" className="mt-2 text-center text-xs font-semibold text-[#17703A]">
                Reminder sent to applicant.
              </p>
            )}
            {current?.state === 'error' && (
              <p role="alert" className="mt-2 text-center text-xs text-red-700">
                {current.message}
              </p>
            )}
          </div>
        )}

        {/* Action button for pending approval bookings */}
        {booking.status === 'pending_approval' && (
          <div className="mt-6 border-t border-[#EEE8EA] pt-4">
            <button
              type="button"
              onClick={() => onGoToApproval(booking)}
              className="cursor-pointer w-full rounded-lg bg-[#7A1F3D] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#64182F]"
            >
              Go to Approval Page
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
