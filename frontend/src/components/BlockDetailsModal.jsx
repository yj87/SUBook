import { formatDate, formatTime } from '../utils/bookingCalendar';

export default function BlockDetailsModal({ block, onClose }) {
  if (!block) return null;

  const rows = [
    ['Venue', block.venueName],
    ['Date', formatDate(block.start)],
    ['Time', `${formatTime(block.start)} – ${formatTime(block.end)}`],
    ['Reason', block.reason],
    ['Blocked by', block.profiles?.full_name],
  ].filter(([, value]) => value);

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/40 p-4" role="presentation" onMouseDown={onClose}>
      <section
        className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-xl bg-white p-5 shadow-2xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="block-details-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <h2 id="block-details-title" className="flex items-center gap-2 text-lg font-bold text-[#1F1A1C]">
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-red-600" />
            Blocked slot
          </h2>
          <button type="button" onClick={onClose} className="cursor-pointer text-2xl leading-none text-[#6B6468]" aria-label="Close blocked slot details">
            &times;
          </button>
        </div>
        <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2.5 text-sm">
          {rows.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="font-semibold text-[#6B6468]">{label}</dt>
              <dd className="break-words text-[#1F1A1C]">{value}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
