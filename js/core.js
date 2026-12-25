// Dates, prices and small helpers shared by every page. Nothing in here touches the network.

export const ROOMS = ['r1', 'r2', 'r3', 'r4']; // the four rooms to fill each night. Guests choose how many, never which
export const PER_ROOM = 2;
export const HOLD_MS = 30 * 60 * 1000; // the same 1800000 is written in database.rules.json
export const MAP = 'https://maps.app.goo.gl/6QfVWFZUTYqaXVKX8';

/* ---------- dates: plain 'YYYY-MM-DD' strings, so no time zone can shift them ---------- */

const utc = day => new Date(day + 'T00:00:00Z');
export const addDays = (day, n) => {
  const d = utc(day);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
export const today = (now = Date.now()) => new Date(now + 5.5 * 3600e3).toISOString().slice(0, 10); // India time
export const nightsOf = (from, to) => {
  const out = [];
  for (let d = from; d < to; d = addDays(d, 1)) out.push(d);
  return out;
};
export const isWeekend = day => [5, 6].includes(utc(day).getUTCDay()); // Friday and Saturday nights
const dayFormat = opts => {
  const f = new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', ...opts });
  return day => f.format(utc(day)).replace('Sept', 'Sep');
};
export const shortDay = dayFormat({ weekday: 'short', day: 'numeric', month: 'short' });
export const longDay = dayFormat({ weekday: 'long', day: 'numeric', month: 'long' });
export const plainDay = dayFormat({ day: 'numeric', month: 'long' });
export const fullDay = dayFormat({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
export const monthName = dayFormat({ month: 'long', year: 'numeric' });
export const clock = ms =>
  new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' }).format(ms);
export const stamp = ms =>
  new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(ms);
export const oneLine = text => String(text || '').replace(/ /g, '\u00a0');
export const count = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;

/* ---------- who has which night ---------- */

// A slot is { s: 'hold' | 'paid' | 'booked', t: time, u: guest, b: booking }. A hold lapses after 30 minutes.
export const lapsed = (slot, now) => slot.s === 'hold' && slot.t < now - HOLD_MS;
export const isTaken = (slot, now, me) =>
  Boolean(slot) && !lapsed(slot, now) && !(slot.s === 'hold' && me && slot.u === me);
export const freeRooms = (nights, from, to, now, me) =>
  ROOMS.filter(r => nightsOf(from, to).every(d => !isTaken(nights?.[d]?.[r], now, me)));

/* ---------- prices ---------- */

const rate = (settings, key, day) => {
  const r = settings.rates?.[key];
  return (r && ((isWeekend(day) && r.end) || r.day)) || 0;
};
const isPriced = settings => Boolean(settings.rates?.house?.day || settings.rates?.room?.day);
// Once there are rates, guests can take single rooms only if one room has a rate. The whole bungalow is always on offer.
export const sellsRooms = settings => !isPriced(settings) || Boolean(settings.rates.room?.day);
// All four rooms are the whole bungalow, so they cost its rate when it has one.
export const quote = (settings, from, to, rooms) => {
  let total = 0;
  for (const day of nightsOf(from, to)) {
    total += (rooms === ROOMS.length && rate(settings, 'house', day)) || rooms * rate(settings, 'room', day);
  }
  const advance = Math.ceil((total * (settings.advance ?? 50)) / 100);
  return { total, advance, balance: total - advance };
};
// Guests can book unless the owner has switched it off. With a price to charge and somewhere to pay it, they pay the advance
// on the site. Until then they send a request, and the owner replies with the price.
export const isOpen = settings => Boolean(settings && settings.open !== false);
export const takesPayment = settings => Boolean(isOpen(settings) && settings.upi && isPriced(settings));
export const rupees = n => '₹' + Math.round(n || 0).toLocaleString('en-IN');

/* ---------- words ---------- */

export const roomList = rooms => (Array.isArray(rooms) ? rooms : ROOMS.filter(r => rooms?.[r]));
export const roomCount = rooms => roomList(rooms).length;
export const isWhole = rooms => roomCount(rooms) === ROOMS.length;
export const WHOLE = `Whole bungalow (${ROOMS.length} rooms)`;
export const roomText = rooms => (isWhole(rooms) ? WHOLE : count(roomCount(rooms), 'room'));
export const phoneDigits = text => {
  const digits = String(text || '').replace(/\D/g, '').replace(/^00/, '');
  if (/^[6-9]\d{9}$/.test(digits)) return '91' + digits;
  if (/^0[6-9]\d{9}$/.test(digits)) return '91' + digits.slice(1);
  return /^\+|^00/.test(String(text).trim()) || /^91[6-9]\d{9}$/.test(digits)
    ? (digits.length >= 8 && digits.length <= 15 ? digits : '') : '';
};
export const showPhone = digits =>
  /^91\d{10}$/.test(digits || '') ? `+91 ${digits.slice(2, 7)} ${digits.slice(7)}` : digits ? '+' + digits : '';
export const whatsapp = (digits, text = '') =>
  `https://wa.me/${digits}${text ? '?text=' + encodeURIComponent(text) : ''}`;

/* ---------- safe HTML: anything put into html`...` is escaped unless it is html`...` itself ---------- */

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
class Safe {
  constructor(text) { this.text = text; }
  toString() { return this.text; }
}
export const raw = text => new Safe(text);
const flat = v =>
  Array.isArray(v) ? v.map(flat).join('') :
  v instanceof Safe ? v.text :
  v === false || v == null ? '' :
  String(v).replace(/[&<>"']/g, c => ESCAPES[c]);
export const html = (parts, ...values) =>
  raw(parts.reduce((out, part, i) => out + part + (i < values.length ? flat(values[i]) : ''), ''));

export const $ = (selector, root = document) => root.querySelector(selector);

// A stay in words. On a narrow screen the line breaks between the dates.
export const stayText = (from, to) => html`<span class="whole">${longDay(from)} –</span> <span class="whole">${longDay(to)}</span> <span class="whole">(${count(nightsOf(from, to).length, 'night')})</span>`;

// A number with a minus and a plus beside it. The buttons are named "by" and carry -1 or 1.
export const ticker = (n, of, one) => {
  const button = (by, label, path, off) => html`<button type="button" name="by" value="${by}" aria-label="${label}" aria-disabled="${String(off)}"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="${path}"/></svg></button>`;
  return html`<div class="ticker num" role="group" aria-label="${of}">${button(-1, `One ${one} fewer`, 'M1 8h14', n === 1)}<b aria-live="polite">${n}</b>${button(1, `One more ${one}`, 'M1 8h14M8 1v14', false)}</div>`;
};

// Copies text and says so on the button that was pressed.
export async function copy(button, text) {
  const label = button.dataset.label ||= button.textContent;
  try {
    await navigator.clipboard.writeText(text);
    button.textContent = 'Copied';
  } catch {
    button.textContent = 'Press and hold to copy';
  }
  setTimeout(() => { button.textContent = label; }, 1800);
}
