const FORMAT = new Intl.DateTimeFormat('en-MY', {
  day: 'numeric', month: 'short', year: 'numeric',
  hour: 'numeric', minute: '2-digit', hour12: true,
  timeZone: 'Asia/Kuala_Lumpur',
});

// sentAt: undefined while loading, null when nothing was sent, otherwise an ISO time.
export default function LastReminderNote({ sentAt }) {
  if (sentAt === undefined) return null;

  return (
    <p className="mt-3 text-xs text-[#6B6468]">
      {sentAt ? `Last reminder sent: ${FORMAT.format(new Date(sentAt))}` : 'No reminder sent yet.'}
    </p>
  );
}
