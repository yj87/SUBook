// Slots for the Manage Venue page. Days are 'YYYY-MM-DD' in Malaysia time; hours run from 8 to 24.
import { DAY_END_HOUR, DAY_START_HOUR, dateKey } from './bookingCalendar';

const HOUR_MS = 3600000;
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

const hourLabel = (hour) => `${hour % 12 || 12}:00 ${hour % 24 >= 12 ? 'PM' : 'AM'}`;

export const hourRangeLabel = (start, end) => {
  const from = hourLabel(start);
  const to = hourLabel(end);
  return from.slice(-2) === to.slice(-2) ? `${from.slice(0, -3)} – ${to}` : `${from} – ${to}`;
};

// Which hours are selected after clicking one. Same rules as the booking page: a neighbour extends the
// selection, either end shrinks it, a slot in the middle cuts it there, and any other slot starts again.
export const pickHour = (current, hour) => {
  const picked = [...current].sort((a, b) => a - b);
  const first = picked[0];
  const last = picked.at(-1);
  // Whole day can have gaps where bookings are; clicking a slot then starts a normal selection.
  if (picked.length === 0 || last - first !== picked.length - 1) return [hour];
  if (hour === first) return picked.slice(1);
  if (hour === last) return picked.slice(0, -1);
  if (hour > first && hour < last) return picked.filter((item) => item < hour);
  if (hour === first - 1 || hour === last + 1) return [...picked, hour];
  return [hour];
};

// Joins selected hours that touch: [8, 9, 18] becomes 8-10 and 18-19.
export const hoursToRanges = (hours) => {
  const ranges = [];
  [...hours].sort((a, b) => a - b).forEach((hour) => {
    const last = ranges.at(-1);
    if (last?.endHour === hour) last.endHour = hour + 1;
    else ranges.push({ startHour: hour, endHour: hour + 1 });
  });
  return ranges;
};

export const rangesLabel = (ranges) => {
  const text = ranges.map((range) => hourRangeLabel(range.startHour, range.endHour)).join(', ');
  const wholeDay = ranges.length === 1 && ranges[0].startHour === DAY_START_HOUR && ranges[0].endHour === DAY_END_HOUR;
  return wholeDay ? `Whole day (${text})` : text;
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

// Every slot of a day in time order, one hour each. A booking or block of several hours gets one slot
// per hour, with its whole time in fullStart and fullEnd.
export const buildDaySlots = (day, bookings, blocks, now = new Date()) => {
  const today = dateKey(now);
  const hoursNow = (now.getTime() - dayStart(day)) / HOUR_MS;
  // First hour that has not started yet.
  const firstOpenHour = day < today ? DAY_END_HOUR : Math.max(DAY_START_HOUR, Math.floor(hoursNow) + 1);

  const taken = takenSlots(day, bookings, blocks);
  const takenHours = taken.flatMap((slot) =>
    Array.from({ length: slot.endHour - slot.startHour }, (_, index) => {
      const startHour = slot.startHour + index;
      return {
        ...slot,
        id: `${slot.id}-${startHour}`,
        startHour,
        endHour: startHour + 1,
        fullStart: slot.startHour,
        fullEnd: slot.endHour,
        started: startHour < firstOpenHour,
        ended: slot.endHour <= hoursNow, // The whole booking or block
      };
    }));

  const free = [];
  for (let hour = firstOpenHour; hour < DAY_END_HOUR; hour += 1) {
    if (!takenHours.some((slot) => slot.startHour === hour)) {
      free.push({ id: `free-${hour}`, kind: 'available', startHour: hour, endHour: hour + 1 });
    }
  }

  return [...takenHours, ...free].sort((a, b) => a.startHour - b.startHour);
};
