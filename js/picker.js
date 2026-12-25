// Choosing dates and rooms. The guest page and the owner's page both use this.
import { ROOMS, PER_ROOM, HOLD_MS, $, html, raw, addDays, monthName, fullDay, shortDay, nightsOf, freeRooms, isTaken, count, roomName } from './core.js';

const startOf = day => day.slice(0, 8) + '01';
const nextMonth = day => startOf(addDays(startOf(day), 32));
const lastMonth = day => startOf(addDays(startOf(day), -1));

/**
 * dates, said, rooms   elements to fill: the calendar, one line about it, and the list of rooms
 * min                  first day that can be picked
 * open                 the day whose month shows first
 * price                (rooms, from, to) => what to show beside a room, or '' for nothing
 * sells                rooms => can these rooms be booked on their own?
 * changed              called with { from, to, rooms } after every choice
 */
export function picker({ dates: cal, said, rooms: rows, min, open = min, months = 12, price = () => '', sells = () => true, changed = () => {} }) {
  let nights = {}, settings = {}, now = Date.now(), me = null;
  let from = null, to = null, rooms = [];
  let view = startOf(open), focus = open;
  const last = addDays(startOf(open), months * 31);

  /* ---------- calendar ---------- */

  const left = day => ROOMS.filter(r => !isTaken(nights[day]?.[r], now, me)).length;
  // The last day a stay can end: the first full night after check-in (you leave that morning).
  const limit = () => {
    let day = from;
    while (left(day) && day < last) day = addDays(day, 1);
    return day;
  };
  const canLeave = day => from && !to && day > from && day <= limit();
  const canArrive = day => day >= min && day < last && left(day) > 0;

  function month(first, i) {
    const column = day => (new Date(day + 'T00:00:00Z').getUTCDay() + 6) % 7; // weeks start on Monday
    const monday = addDays(min, -column(min)); // weeks that are over are left out
    const cells = [], start = monday > first ? monday : first;
    for (let day = start; day < nextMonth(first); day = addDays(day, 1)) {
      const n = left(day), past = day < min;
      const cls = ['day',
        !past && !n && 'full',
        day === from && 'from',
        day === to && 'to',
        from && to && day > from && day < to && 'in'].filter(Boolean).join(' ');
      const note = past || n === ROOMS.length ? '' : n ? `${n} left` : 'Full';
      const say = [fullDay(day),
        day === from ? 'check-in' : day === to ? 'check-out' : '',
        past ? '' : n ? count(n, 'room') + ' free' : 'full'].filter(Boolean).join(', ');
      cells.push(html`<button type="button" class="${cls}" data-d="${day}" aria-label="${say}" aria-pressed="${String(day === from || day === to)}"
        tabindex="${day === focus ? 0 : -1}"${raw(canArrive(day) || canLeave(day) ? '' : ' disabled')}${raw(day === start ? ` style="grid-column-start:${column(day) + 1}"` : '')}><b>${Number(day.slice(8))}</b>${note && html`<i>${note}</i>`}</button>`);
    }
    return html`<div class="month"><header>
        ${i === 0 && html`<button type="button" class="turn back" aria-label="Previous month"${raw(first <= startOf(min) ? ' disabled' : '')}>‹</button>`}
        <span>${monthName(first)}</span>
        <button type="button" class="turn next${i === 0 ? ' inner' : ''}" aria-label="Next month"${raw(nextMonth(first) >= last ? ' disabled' : '')}>›</button>
      </header>
      <div class="grid">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => html`<span aria-hidden="true">${d}</span>`)}${cells}</div></div>`;
  }

  function drawCalendar(refocus) {
    cal.innerHTML = html`<div class="months num">${[view, nextMonth(view)].map(month)}</div>`;
    if (!$('.day[tabindex="0"]:not([disabled])', cal)) $('.day:not([disabled])', cal)?.setAttribute('tabindex', '0');
    if (refocus) $(`[data-d="${focus}"]`, cal)?.focus({ preventScroll: true });
    said.textContent = from && to
      ? `${shortDay(from)} to ${shortDay(to)}, ${count(nightsOf(from, to).length, 'night')}`
      : from ? `Check in ${shortDay(from)}. Now pick the day you leave.` : 'Pick the day you arrive.';
  }

  cal.addEventListener('click', e => {
    const turn = e.target.closest('.turn'), cell = e.target.closest('.day');
    if (turn) {
      const back = turn.classList.contains('back');
      view = back ? lastMonth(view) : nextMonth(view);
      drawCalendar();
      const again = [...cal.querySelectorAll(back ? '.back' : '.next')].find(b => b.offsetParent && !b.disabled);
      (again || $('.turn:not([disabled])', cal))?.focus({ preventScroll: true });
      return;
    }
    if (!cell || cell.disabled) return;
    const day = focus = cell.dataset.d;
    if (canLeave(day)) to = day;
    else { from = day; to = null; }
    keepFree();
    drawCalendar(true);
    drawRooms();
    tell();
  });
  cal.addEventListener('keydown', e => {
    const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    const cell = e.target.closest('.day');
    if (!by || !cell) return;
    e.preventDefault();
    let day = addDays(cell.dataset.d, by);
    for (let i = 0; i < 60 && day >= min && day < last && !canArrive(day) && !canLeave(day); i++) day = addDays(day, by);
    if (day < min || day >= last) return;
    focus = day;
    const second = cal.querySelectorAll('.month')[1].offsetHeight ? nextMonth(view) : view;
    if (startOf(day) < view || startOf(day) > second) view = startOf(day);
    drawCalendar(true);
  });

  /* ---------- rooms ---------- */

  const freeNow = () => (from && to ? freeRooms(nights, from, to, now, me) : ROOMS);
  const keepFree = () => { rooms = rooms.filter(r => freeNow().includes(r)); };

  function drawRooms() {
    const spare = freeNow(), all = spare.length === ROOMS.length;
    const row = (key, name, note, on, ok, set) => html`
      <label class="room num${ok ? '' : ' no'}">
        <input type="checkbox" value="${key}"${raw(on ? ' checked' : '')}${raw(ok ? '' : ' disabled')}>
        <span><b>${name}</b><small>${note}</small></span><b class="cost">${ok ? price(set, from, to) : 'Booked'}</b></label>`;
    const active = document.activeElement?.closest?.('.room input')?.value;
    rows.innerHTML = html`
      ${sells(ROOMS) && row('all', 'Whole bungalow', `Up to ${ROOMS.length * PER_ROOM} guests`, rooms.length === ROOMS.length, all, ROOMS)}
      ${ROOMS.filter(r => sells([r])).map(r => row(r, roomName(settings, r), `Up to ${PER_ROOM} guests`, rooms.includes(r), spare.includes(r), [r]))}
      ${from && to && !spare.length && html`<p class="notice">No room is free for every one of these nights. Try fewer nights, or different dates.</p>`}`;
    if (active) $(`.room input[value="${active}"]`, rows)?.focus({ preventScroll: true });
  }

  rows.addEventListener('change', e => {
    const key = e.target.value;
    if (key === 'all') rooms = rooms.length === ROOMS.length ? [] : [...ROOMS];
    else rooms = ROOMS.filter(r => (r === key ? !rooms.includes(r) : rooms.includes(r)));
    drawRooms();
    tell();
  });

  const tell = () => changed({ from, to, rooms: [...rooms] });

  // A hold that lapses while the page is open frees its nights without any news from the database.
  setInterval(() => {
    const later = now + 60000;
    const freed = Object.values(nights).some(n => Object.values(n).some(s => s.s === 'hold' && s.t + HOLD_MS > now && s.t + HOLD_MS <= later));
    now = later;
    if (freed) { drawCalendar(); drawRooms(); }
  }, 60000);

  return {
    update(news) {
      ({ nights = nights, settings = settings, now = now, me = me } = news);
      if (from && to && nightsOf(from, to).some(d => !left(d))) { to = null; if (!left(from)) from = null; }
      keepFree();
      drawCalendar(cal.contains(document.activeElement) && Boolean(document.activeElement.dataset.d));
      drawRooms();
      tell();
    },
    value: () => ({ from, to, rooms: [...rooms] }),
  };
}
