// Slots for the Manage Venue page. Days are 'YYYY-MM-DD' in Malaysia time; hours run from 8 to 24.
import { DAY_END_HOUR, DAY_START_HOUR, dateKey } from './bookingCalendar';

const HOUR_MS = 3600000;
const SLOT_HOURS = 2;
const PENDING_STATUSES = ['pending', 'pending_approval'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const dayStart = (day) => new Date(`${day}T00:00:00+08:00`).getTime();
const utcDay = (day) => new Date(`${day}T00:00:00Z`);

export const shiftDay = (day, amount) => {
  const date = utcDay(day);
  date.setUTCDate(date.getUTCDate() + amount);
  return date.toISOString().slice(0, 10);
};

// month is 'YYYY-MM'
export const shiftMonth = (month, amount) => {
  const date = utcDay(`${month}-01`);
  date.setUTCMonth(date.getUTCMonth() + amount);
  return date.toISOString().slice(0, 7);
};

export const monthLabel = (month) => `${MONTHS[Number(month.slice(5)) - 1]} ${month.slice(0, 4)}`;

export const dayLabel = (day) =>
  `${DAYS[utcDay(day).getUTCDay()]}, ${Number(day.slice(8))} ${MONTHS[Number(day.slice(5, 7)) - 1].slice(0, 3)} ${day.slice(0, 4)}`;

// Six Sunday-first weeks that contain the month.
export const monthDays = (month) => {
  const first = `${month}-01`;
  const start = shiftDay(first, -utcDay(first).getUTCDay());
  return Array.from({ length: 42 }, (_, index) => shiftDay(start, index));
};

export const hourLabel = (hour) => `${hour % 12 || 12}:00 ${hour % 24 >= 12 ? 'PM' : 'AM'}`;

export const hourRangeLabel = (start, end) => {
  const from = hourLabel(start);
  const to = hourLabel(end);
  return from.slice(-2) === to.slice(-2) ? `${from.slice(0, -3)} – ${to}` : `${from} – ${to}`;
};

// The part of a booking or block that falls on this day, in hours. Null when none does.
const hoursOnDay = (item, day) => {
  const midnight = dayStart(day);
  const startHour = Math.max(DAY_START_HOUR, Math.floor((new Date(item.start_time).getTime() - midnight) / HOUR_MS));
  const endHour = Math.min(DAY_END_HOUR, Math.ceil((new Date(item.end_time).getTime() - midnight) / HOUR_MS));
  return startHour < endHour ? { startHour, endHour } : null;
};

const takenSlots = (day, bookings, blocks) => [
  ...bookings.map((booking) => ({
    id: `booking-${booking.booking_id}`,
    kind: PENDING_STATUSES.includes(booking.status) ? 'pending' : 'booked',
    booking,
    hours: hoursOnDay(booking, day),
  })),
  ...blocks.map((block) => ({ id: `block-${block.block_id}`, kind: 'blocked', block, hours: hoursOnDay(block, day) })),
].filter((slot) => slot.hours).map(({ hours, ...slot }) => ({ ...slot, ...hours }));

// Which dots a day gets in the calendar.
export const dayKinds = (day, bookings, blocks) => {
  const kinds = new Set(takenSlots(day, bookings, blocks).map((slot) => slot.kind));
  return ['booked', 'pending', 'blocked'].filter((kind) => kinds.has(kind));
};

// Every slot of a day in time order. Free time is cut into two-hour slots; each one also carries
// the whole free stretch it belongs to, so the admin can make it longer or shorter.
export const buildDaySlots = (day, bookings, blocks, now = new Date()) => {
  const today = dateKey(now);
  const hoursNow = (now.getTime() - dayStart(day)) / HOUR_MS;
  // First hour that has not started yet.
  const firstOpenHour = day < today ? DAY_END_HOUR : Math.max(DAY_START_HOUR, Math.floor(hoursNow) + 1);

  const taken = takenSlots(day, bookings, blocks).map((slot) => ({
    ...slot,
    started: slot.startHour < firstOpenHour,
    ended: slot.endHour <= hoursNow,
  }));

  const free = [];
  let hour = firstOpenHour;
  while (hour < DAY_END_HOUR) {
    const current = hour;
    const busy = taken.find((slot) => slot.startHour <= current && slot.endHour > current);
    if (busy) {
      hour = busy.endHour;
      continue;
    }
    const freeUntil = Math.min(DAY_END_HOUR, ...taken.filter((slot) => slot.startHour > current).map((slot) => slot.startHour));
    for (let start = hour; start < freeUntil;) {
      const end = Math.min(freeUntil, start + SLOT_HOURS - (start % SLOT_HOURS));
      free.push({ id: `free-${start}`, kind: 'available', startHour: start, endHour: end, freeFrom: hour, freeUntil });
      start = end;
    }
    hour = freeUntil;
  }

  return [...taken, ...free].sort((a, b) => a.startHour - b.startHour || a.endHour - b.endHour);
};
