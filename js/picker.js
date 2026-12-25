// Choosing dates and rooms. The guest page and the owner's page both use this.
import { ROOMS, PER_ROOM, HOLD_MS, $, html, raw, addDays, monthName, fullDay, shortDay, nightsOf, freeRooms, isTaken, count } from './core.js';

const startOf = day => day.slice(0, 8) + '01';
const nextMonth = day => startOf(addDays(startOf(day), 32));
const lastMonth = day => startOf(addDays(startOf(day), -1));

/**
 * dates, said, rooms   elements to fill: the calendar, one line about it, and the choice between the whole bungalow and some rooms
 * min                  first day that can be picked
 * open                 the day whose month shows first
 * price                (how many rooms, from, to) => what they cost, or '' for nothing
 * sells                () => can rooms be booked without taking the whole bungalow?
 * changed              called with { from, to, rooms } after every choice. The rooms are ones that are free for the whole stay
 */
export function picker({ dates: cal, said, rooms: rows, min, open = min, months = 12, price = () => '', sells = () => true, changed = () => {} }) {
  let nights = {}, now = Date.now(), me = null;
  let from = null, to = null, whole = false, many = 0, over = false; // the whole bungalow, or how many rooms, and whether the guest has tried for more
  let view = startOf(open), focus = open;
  const last = addDays(startOf(open), months * 31);

  /* ---------- calendar ---------- */

  const left = day => {
    const n = ROOMS.filter(r => !isTaken(nights[day]?.[r], now, me)).length;
    return n === ROOMS.length || sells() ? n : 0;
  };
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

  /* ---------- the whole bungalow, or a number of rooms ---------- */

  const freeNow = () => (from && to ? freeRooms(nights, from, to, now, me) : ROOMS);
  const wanted = () => (whole ? ROOMS.length : many);
  const keepFree = () => { if (wanted() > freeNow().length || (many && !sells())) { whole = false; many = 0; } };

  function drawRooms() {
    const free = freeNow().length, active = document.activeElement;
    const row = (key, name, note, on, ok, n) => html`
      <label class="room num${ok ? '' : ' no'}">
        <input type="radio" name="take" value="${key}"${raw(on ? ' checked' : '')}${raw(ok ? '' : ' disabled')}>
        <span><b>${name}</b><small>${note}</small></span>${ok ? html`<span class="cost">${price(n, from, to)}</span>` : html`<small>Not free</small>`}</label>`;
    const button = (by, label, path, off) => html`<button type="button" name="by" value="${by}" aria-label="${label}"${raw(off ? ' aria-disabled="true"' : '')}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="${path}"/></svg></button>`;
    rows.innerHTML = html`
      ${row('all', 'Whole bungalow', `Up to ${ROOMS.length * PER_ROOM} guests`, whole, free === ROOMS.length, ROOMS.length)}
      ${sells() && html`<div class="some">
        ${row('some', 'Rooms', `Up to ${PER_ROOM} guests in each`, many > 0, free > 0, 1)}
        ${many > 0 && html`<div class="ticker num" role="group" aria-label="Number of rooms">${button(-1, 'One room fewer', 'M1 8h14', many === 1)}<b>${many}</b>${button(1, 'One more room', 'M1 8h14M8 1v14')}</div>`}
        <p role="alert">${free && free < ROOMS.length ? `Only ${count(free, 'room')} ${free === 1 ? 'is' : 'are'} free for this stay.`
          : over ? `Please select whole bungalow if you want to book ${ROOMS.length} rooms.` : ''}</p>
      </div>`}
      ${!free && html`<p class="notice">No room is free for every one of these nights. Try fewer nights, or different dates.</p>`}`;
    if (active?.name && !active.isConnected) $(`[name="${active.name}"][value="${active.value}"]`, rows)?.focus({ preventScroll: true });
  }

  rows.addEventListener('change', e => {
    whole = e.target.value === 'all';
    many = whole ? 0 : 1;
    over = false;
    drawRooms();
    tell();
  });
  rows.addEventListener('click', e => {
    const by = Number(e.target.closest('[name="by"]')?.value);
    if (!by) return;
    const most = Math.min(freeNow().length, ROOMS.length - 1); // for every room there is the whole bungalow
    over = many + by > most;
    many = Math.max(1, Math.min(many + by, most));
    drawRooms();
    if (over) $('.ticker b', rows).classList.add('shake');
    tell();
  });

  const value = () => ({ from, to, rooms: freeNow().slice(0, wanted()) });
  const tell = () => changed(value());

  // A hold that lapses while the page is open frees its nights without any news from the database.
  setInterval(() => {
    const later = now + 60000;
    const freed = Object.values(nights).some(n => Object.values(n).some(s => s.s === 'hold' && s.t + HOLD_MS > now && s.t + HOLD_MS <= later));
    now = later;
    if (freed) { drawCalendar(); drawRooms(); }
  }, 60000);

  return {
    update(news) {
      ({ nights = nights, now = now, me = me } = news);
      if (from && to && nightsOf(from, to).some(d => !left(d))) { to = null; if (!left(from)) from = null; }
      keepFree();
      drawCalendar(cal.contains(document.activeElement) && Boolean(document.activeElement.dataset.d));
      drawRooms();
      tell();
    },
    value,
  };
}
