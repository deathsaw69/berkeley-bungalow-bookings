// The owner's side: check payments, see who is coming, add bookings, set rates.
import * as db from './db.js';
import { picker } from './picker.js';
import {
  $, html, raw, ROOMS, PER_ROOM, MAP, today, addDays, nightsOf, quote, isOpen, takesPayment, isTaken, lapsed, rupees, count, shortDay, longDay, clock, stamp, HOLD_MS,
  roomList, roomCount, roomText, phoneDigits, showPhone, whatsapp,
} from './core.js';

const app = $('#app');
const BLOCKED = 'Blocked';
const BACK = 62; // days of past nights to load, so an old stay can still be logged
let settings, nights, bookings, news = null, stops = [];

/* ---------- words for a booking ---------- */

const span = (from, to) => {
  const [a, b] = [from, to].map(d => shortDay(d).replace(/^\S+\s/, ''));
  return a.slice(-3) === b.slice(-3) ? `${a.replace(/\s\S+$/, '')} to ${b}` : `${a} to ${b}`;
};
const soon = b => {
  const t = today();
  if (b.from === t) return 'Arrives today';
  if (b.from === addDays(t, 1)) return 'Arrives tomorrow';
  if (b.from < t && b.to === t) return 'Leaves today';
  if (b.from < t && b.to > t) return 'Staying now';
  return '';
};
const confirmation = b => `Hi ${b.name}, your stay at the Berkeley Bungalow is booked.

Check in: ${longDay(b.from)}${settings.in ? `, from ${settings.in}` : ''}
Check out: ${longDay(b.to)}${settings.out ? `, by ${settings.out}` : ''}
Booked: ${roomText(b.rooms)}, ${count(b.guests || 1, 'guest')}${b.advance ? `\nAdvance received: ${rupees(b.advance)}` : ''}${b.total > (b.advance || 0) && !b.settled ? `\nBalance: ${rupees(b.total - (b.advance || 0))}` : ''}

Map: ${MAP}`;
const calendarLink = b => {
  const text = `${b.name}, ${roomText(b.rooms)}`;
  const details = [showPhone(b.phone), b.guests && count(b.guests, 'guest'), b.total && `Total ${rupees(b.total)}, advance ${rupees(b.advance)}`, b.note].filter(Boolean).join('\n');
  const q = new URLSearchParams({ action: 'TEMPLATE', text, details, location: MAP, dates: [b.from, b.to].map(d => d.replaceAll('-', '')).join('/') });
  return 'https://calendar.google.com/calendar/render?' + q;
};
// Guests book a number of rooms, so a booking can have any rooms that nobody else has on its nights. The ones it already has come first.
const others = (b, day, r) => { const slot = nights[day]?.[r]; return slot && slot.b !== b.id && isTaken(slot, db.now()) ? slot : null; };
const roomsFor = b => {
  const had = roomList(b.rooms);
  return [...had, ...ROOMS.filter(r => !had.includes(r))].filter(r => !nightsOf(b.from, b.to).some(day => others(b, day, r)));
};
const holders = b => {
  const slots = nightsOf(b.from, b.to).flatMap(day => ROOMS.map(r => others(b, day, r))).filter(Boolean);
  const names = slots.map(slot => bookings.find(x => x.id === slot.b)).map(x => (!x ? 'another guest' : x.src === BLOCKED ? 'dates you blocked' : x.name));
  return [...new Set(names)].join(', ');
};

/* ---------- one booking ---------- */

function entry(b) {
  const nightsText = count(nightsOf(b.from, b.to).length, 'night');
  const block = b.src === BLOCKED;
  const free = roomsFor(b).length, clash = ['asked', 'paid', 'hold'].includes(b.s) && free < roomCount(b.rooms);
  const price = b.s === 'paid' ? quote(settings, b.from, b.to, roomCount(b.rooms)).total : 0;
  const due = (b.total || 0) - (b.advance || 0);
  const chat = (words, text, main) => b.phone && html`<a class="btn${main ? '' : ' pale'}" target="_blank" rel="noopener" href="${whatsapp(b.phone, text)}">${words}</a>`;
  const hello = `Hi ${b.name}, this is the Berkeley Bungalow, about your booking for ${shortDay(b.from)} to ${shortDay(b.to)}.`;
  const past = b.to < today();
  const slot = b.s === 'hold' && nights[b.from]?.[roomList(b.rooms)[0]];
  const held = slot && slot.b === b.id && !lapsed(slot, db.now()) && slot.t + HOLD_MS;
  const act = {
    asked: html`${chat('Message on WhatsApp', hello, true)}${!clash && html`<button class="btn pale" data-do="agree">Confirm booking</button>`}<button class="link" data-do="ask">Decline</button>`,
    paid: html`${!clash && html`<button class="btn" data-do="confirm">Confirm booking</button>`}${chat('WhatsApp', hello)}<button class="link" data-do="ask">Decline</button>`,
    hold: html`${chat('WhatsApp', hello)}${!clash && html`<button class="btn pale" data-do="confirm">They’ve paid, confirm</button>`}<button class="link" data-do="ask">Cancel</button>`,
    confirmed: block ? html`<button class="link" data-do="ask">Unblock these dates</button>` : html`
      ${!past && chat('Send confirmation', confirmation(b))}
      ${!past && html`<a class="btn pale" target="_blank" rel="noopener" href="${calendarLink(b)}">Add to calendar</a>`}
      ${due > 0 && html`<button class="btn pale" data-do="${b.settled ? 'unsettle' : 'settle'}">${b.settled ? 'Balance not paid yet' : 'Balance received'}</button>`}
      ${!past && html`<button class="link" data-do="ask">Cancel booking</button>`}`,
    cancelled: '',
  }[b.s];
  return html`<article class="entry${['asked', 'paid'].includes(b.s) ? ' check' : ''}" data-id="${b.id}">
    <div class="when num">${span(b.from, b.to)}<small>${soon(b) && b.s === 'confirmed' ? html`<b>${soon(b)}</b>, ` : ''}${nightsText}</small></div>
    <div>
      <h3>${block ? 'Blocked' : b.name}</h3>
      <p>${roomText(b.rooms)}${!block && b.guests ? `, ${count(b.guests, 'guest')}` : ''}</p>
      ${!block && html`<p>${b.phone && html`<a href="tel:+${b.phone}">${showPhone(b.phone)}</a>. `}${b.src && html`<span class="quiet">Booked through: ${b.src}</span>`}</p>`}
      ${b.note && html`<p>“${b.note}”</p>`}
      ${!block && b.total > 0 && html`<div class="money num"><span>Total <b>${rupees(b.total)}</b></span><span>${b.s === 'confirmed' || b.s === 'cancelled' ? 'Advance' : 'Advance due'} <b>${rupees(b.advance)}</b></span>${due > 0 && html`<span>${b.settled ? 'Balance paid' : 'Balance'} <b>${rupees(due)}</b></span>`}</div>`}
      ${b.ref && html`<p>UPI reference <b class="num">${b.ref}</b>${b.paidAt && `, sent ${stamp(b.paidAt)}`}</p>`}
      ${b.s === 'asked' && html`<p class="quiet">Sent ${stamp(b.t)}</p>`}
      ${b.s === 'hold' && html`<p class="quiet">${held ? `Paying now, held until ${clock(held)}` : 'The 30 minutes ran out'}</p>`}
      ${clash && html`<p class="warn">${free ? `Only ${count(free, 'room')} ${free === 1 ? 'is' : 'are'}` : 'No room is'} free on these dates now. Already booked: ${holders(b)}. Offer other dates${b.s === 'paid' ? ' or return the advance' : ''}.</p>`}
      ${price > 0 && price !== b.total && html`<p class="warn">Your rates come to ${rupees(price)} for this stay, but this booking says ${rupees(b.total)}. Check before you confirm.</p>`}
      <div class="actions">${act}</div>
    </div>
  </article>`;
}

/* ---------- the list ---------- */

function list() {
  const t = today(), byArrival = (a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : a.t - b.t);
  const pickBy = test => bookings.filter(test);
  const asked = pickBy(b => b.s === 'asked' && b.to >= t).sort((a, b) => a.t - b.t);
  const check = pickBy(b => b.s === 'paid').sort((a, b) => a.paidAt - b.paidAt);
  const next = pickBy(b => b.s === 'confirmed' && b.to >= t).sort(byArrival);
  const past = pickBy(b => b.s === 'confirmed' && b.to < t).sort(byArrival).reverse();
  const unpaid = pickBy(b => b.s === 'hold' && b.to >= t).sort((a, b) => b.t - a.t);
  const gone = pickBy(b => b.s === 'cancelled').sort((a, b) => b.t - a.t);
  const more = (title, items) => items.length > 0 && html`<details class="more" data-k="${title}"${raw(openNow.has(title) ? ' open' : '')}><summary>${title} (${items.length})</summary>${items.map(entry)}</details>`;
  const openNow = new Set([...app.querySelectorAll('details[open]')].map(d => d.dataset.k));
  const waiting = asked.length + check.length;
  document.title = `${waiting ? `(${waiting}) ` : ''}Bookings: The Berkeley Bungalow`;
  app.innerHTML = html`
    <div class="logbar"><h1>Bookings</h1><nav><a class="btn" href="#add">Add a booking</a><a class="btn pale" href="#rates">Rates and details</a></nav></div>
    ${news && html`<div class="notice${news.bad ? '' : ' good'}" role="status"><b>${news.text}</b>${news.link && html`<div class="actions" style="margin-top:10px"><a class="btn" target="_blank" rel="noopener" href="${news.link}">${news.words}</a></div>`}</div>`}
    ${!isOpen(settings) && html`<div class="notice"><b>Guests can’t book on the website.</b>You’ve switched website bookings off.<div class="actions" style="margin-top:12px"><a class="btn" href="#rates">Change that</a></div></div>`}
    ${isOpen(settings) && !takesPayment(settings) && html`<div class="notice"><b>Guests can send requests, but they don’t see a price.</b>Add your rates and UPI ID, and they’ll see prices and pay the advance on the website.<div class="actions" style="margin-top:12px"><a class="btn" href="#rates">Add rates and UPI ID</a></div></div>`}
    ${asked.length > 0 && html`<h2>New requests</h2><p style="margin:-6px 0 16px">Message each guest with the price. Confirm once the advance reaches you.</p>${asked.map(entry)}`}
    ${check.length > 0 && html`<h2>Check these payments</h2><p style="margin:-6px 0 16px">Find each amount in your bank or UPI app first, then confirm.</p>${check.map(entry)}`}
    <h2>Coming up</h2>
    ${next.length ? next.map(entry) : html`<p>No confirmed stays yet. Share the booking page, or add one you took by phone.</p>`}
    ${more('Started but not paid', unpaid)}
    ${more('Past stays', past)}
    ${more('Cancelled', gone)}
    <div class="actions" style="margin-top:34px"><button class="link" data-do="leave">Sign out</button></div>`;
}

app.addEventListener('click', async e => {
  const button = e.target.closest('[data-do]');
  if (!button) return;
  const what = button.dataset.do;
  if (what === 'leave') return db.leave();
  const box = button.closest('.entry'), b = bookings.find(x => x.id === box?.dataset.id);
  if (!b) return;
  const block = b.src === BLOCKED;
  if (what === 'ask') {
    $('.actions', box).innerHTML = html`<span>${block ? 'Open these dates to guests again?' : 'Cancel this and free the dates?'}</span><button class="btn" data-do="cancel">${block ? 'Yes, unblock' : 'Yes, cancel it'}</button><button class="btn pale" data-do="keep">Keep it</button>`;
    return $('.actions .btn', box).focus();
  }
  if (what === 'keep') return draw(true);
  if (what === 'agree') { // a request has no price of its own, so take down what was agreed
    const { total, advance } = b.total ? b : quote(settings, b.from, b.to, roomCount(b.rooms));
    $('.actions', box).innerHTML = html`<div class="fields" style="flex:1 1 100%">
      <div class="pair">
        <label class="field"><span>Total (₹)</span><input class="total" inputmode="numeric" maxlength="9" autocomplete="off" value="${total || ''}"></label>
        <label class="field"><span>Advance received (₹)</span><input class="advance" inputmode="numeric" maxlength="9" autocomplete="off" value="${advance || ''}"></label>
      </div>
      <p class="err" role="alert"></p>
      <div class="actions" style="margin:0"><button class="btn" data-do="confirm">Confirm booking</button><button class="btn pale" data-do="keep">Not yet</button></div></div>`;
    return $('.total', box).focus();
  }
  const sums = { ...b };
  if (what === 'confirm' && b.s === 'asked') {
    for (const k of ['total', 'advance']) sums[k] = Number($('.' + k, box).value.replace(/[^\d]/g, '')) || 0;
    if (sums.advance > sums.total) { $('.err', box).textContent = 'The advance is more than the total.'; return $('.advance', box).focus(); }
  }
  button.disabled = true;
  try {
    if (what === 'confirm') {
      const rooms = roomsFor(b).slice(0, roomCount(b.rooms));
      if (rooms.length < roomCount(b.rooms)) return draw(true);
      await db.confirmBooking({ ...sums, rooms });
      news = { text: `${b.name}’s booking is confirmed.`, ...(b.phone && { link: whatsapp(b.phone, confirmation(sums)), words: 'Send the confirmation on WhatsApp' }) };
      draw(true);
      scrollTo(0, 0);
    }
    if (what === 'cancel') { news = { text: block ? 'Those dates are open again.' : `${b.name}’s booking is cancelled and the dates are free.` }; await db.cancelBooking(b, nights); draw(true); }
    if (what === 'settle') await db.setSettled(b, true);
    if (what === 'unsettle') await db.setSettled(b, false);
  } catch {
    news = { bad: true, text: 'That didn’t save. Check your connection and try again.' };
    draw(true);
    scrollTo(0, 0);
  }
});

/* ---------- add a booking ---------- */

let adding = null;
function add() {
  app.innerHTML = html`
    <div class="logbar"><h1>Add a booking</h1><nav><a class="btn pale" href="#">Back to bookings</a></nav></div>
    <h2>Dates</h2>
    <div class="cal" id="a-dates"></div>
    <p class="said" id="a-said" role="status" style="margin-top:12px"></p>
    <h2>What’s booked</h2>
    <div class="rooms" id="a-rooms"></div>
    <form class="form" id="add" novalidate>
      <label class="tick"><input type="checkbox" id="a-block"><span>Just block these dates, there’s no guest</span></label>
      <div id="a-guest" class="fields">
        <label class="field"><span>Guest’s name</span><input id="a-name" maxlength="80" autocomplete="off"></label>
        <div class="pair">
          <label class="field"><span>Mobile number</span><input id="a-phone" type="tel" inputmode="tel" maxlength="20" autocomplete="off"></label>
          <label class="field"><span>Guests</span><input id="a-guests" inputmode="numeric" maxlength="2" autocomplete="off"></label>
        </div>
        <label class="field"><span>Booked through</span><select id="a-src">${['Phone or WhatsApp', 'Airbnb', 'MakeMyTrip', 'Booking.com', 'Walk-in', 'Other'].map(x => html`<option>${x}</option>`)}</select></label>
        <div class="pair">
          <label class="field"><span>Total (₹)</span><input id="a-total" inputmode="numeric" maxlength="9" autocomplete="off"></label>
          <label class="field"><span>Advance received (₹)</span><input id="a-advance" inputmode="numeric" maxlength="9" autocomplete="off"></label>
        </div>
      </div>
      <label class="field"><span>Note (optional)</span><textarea id="a-note" maxlength="500"></textarea></label>
      <p class="err" id="a-err" role="alert"></p>
      <div><button class="btn" type="submit">Save booking</button></div>
    </form>`;
  let touched = false;
  const total = ({ from, to, rooms }) => (from && to ? quote(settings, from, to, rooms.length).total : 0);
  adding = picker({
    dates: $('#a-dates'), said: $('#a-said'), rooms: $('#a-rooms'),
    min: addDays(today(), -BACK),
    open: today(),
    price: (rooms, from, to) => {
      const sum = from && to && quote(settings, from, to, rooms).total;
      return sum ? html`${rupees(sum)}${rooms === 1 && html`<small>a room</small>`}` : '';
    },
    changed: choice => { if (!touched && $('#a-total')) $('#a-total').value = total(choice) || ''; },
  });
  adding.update({ nights, settings, now: db.now() });
  $('#a-total').oninput = () => { touched = true; };
  $('#a-block').onchange = e => { $('#a-guest').hidden = e.target.checked; $('#add [type=submit]').textContent = e.target.checked ? 'Block these dates' : 'Save booking'; };
  $('#add').onsubmit = async e => {
    e.preventDefault();
    const err = $('#a-err'), stop = (text, field) => { err.textContent = text; if (field) $(field).focus(); };
    const { from, to, rooms } = adding.value(), block = $('#a-block').checked, note = $('#a-note').value.trim();
    if (!from || !to) return stop('Pick the check-in and check-out days on the calendar.');
    if (!rooms.length) return stop('Choose the whole bungalow, or how many rooms.');
    const number = id => Number($(id).value.replace(/[^\d]/g, '')) || 0;
    let b = { from, to, rooms, name: BLOCKED, src: BLOCKED };
    if (!block) {
      const name = $('#a-name').value.trim(), typed = $('#a-phone').value.trim(), phone = phoneDigits(typed);
      if (!name) return stop('Add the guest’s name.', '#a-name');
      if (typed && !phone) return stop('Check the mobile number. It needs 10 digits, or + and the country code.', '#a-phone');
      if (number('#a-advance') > number('#a-total')) return stop('The advance is more than the total.', '#a-advance');
      b = { from, to, rooms, name, src: $('#a-src').value, total: number('#a-total'), advance: number('#a-advance'),
        guests: Math.min(Math.max(number('#a-guests') || rooms.length * PER_ROOM, 1), 20), ...(phone && { phone }) };
    }
    const button = $('#add [type=submit]');
    button.disabled = true;
    try {
      await db.addBooking({ ...b, ...(note && { note }) });
      news = { text: block ? 'Those dates are blocked.' : `${b.name}’s booking is saved.`, ...(b.phone && b.to >= today() && { link: whatsapp(b.phone, confirmation(b)), words: 'Send the confirmation on WhatsApp' }) };
      location.hash = '';
    } catch {
      stop('That didn’t save. Check your connection and try again.');
      button.disabled = false;
    }
  };
}

/* ---------- rates and details ---------- */

function rates() {
  const s = settings, r = s.rates || {};
  const money = (id, value, label) => html`<input id="${id}" inputmode="numeric" maxlength="8" autocomplete="off" aria-label="${label}" value="${value || ''}">`;
  app.innerHTML = html`
    <div class="logbar"><h1>Rates and details</h1><nav><a class="btn pale" href="#">Back to bookings</a></nav></div>
    <form class="form" id="rates" novalidate>
      <h2 style="margin:12px 0 -6px">Rates for one night (₹)</h2>
      <div class="rate">
        <span></span><span>Any night</span><span>Fri and Sat, if different</span>
        <b>Whole bungalow</b>${money('r-house', r.house?.day, 'Whole bungalow, any night')}${money('e-house', r.house?.end, 'Whole bungalow, Friday and Saturday')}
        <b>One room</b>${money('r-room', r.room?.day, 'One room, any night')}${money('e-room', r.room?.end, 'One room, Friday and Saturday')}
      </div>
      <p class="small quiet" style="margin-top:-8px">Every room costs the same, and all four cost the whole bungalow’s rate. Leave “One room” empty if guests can only take the whole bungalow.</p>
      <h2 style="margin:18px 0 -6px">Advance</h2>
      <label class="field"><span>Advance to take, as a % of the total</span><input id="s-advance" inputmode="numeric" maxlength="3" autocomplete="off" value="${s.advance ?? 50}"></label>
      <label class="field"><span>UPI ID</span><input id="s-upi" autocapitalize="off" autocomplete="off" spellcheck="false" maxlength="60" value="${s.upi || ''}"><small>Guests copy this to pay you, so check every letter.</small></label>
      <label class="field"><span>Name on that UPI account</span><input id="s-payee" autocomplete="off" maxlength="60" value="${s.payee || ''}"><small>Guests see it, so they know they’re paying the right person.</small></label>
      <label class="field"><span>If a guest cancels</span><textarea id="s-terms" maxlength="400">${s.terms || ''}</textarea><small>Shown before they pay. Say how much you return, and until when.</small></label>
      <h2 style="margin:18px 0 -6px">Shown on the website</h2>
      <label class="field"><span>WhatsApp number</span><input id="s-whatsapp" type="tel" inputmode="tel" autocomplete="off" maxlength="20" value="${showPhone(s.whatsapp)}"><small>Guests message this number once they’ve paid.</small></label>
      <div class="pair">
        <label class="field"><span>Check in from</span><input id="s-in" autocomplete="off" maxlength="20" value="${s.in ?? '1:00 pm'}"></label>
        <label class="field"><span>Check out by</span><input id="s-out" autocomplete="off" maxlength="20" value="${s.out ?? '11:00 am'}"></label>
      </div>
      <label class="field"><span>What the price covers (optional)</span><textarea id="s-note" maxlength="300">${s.note || ''}</textarea><small>For example meals, or whether tax is extra.</small></label>
      <label class="tick"><input type="checkbox" id="s-open"${raw(s.open === false ? '' : ' checked')}><span>Take bookings on the website</span></label>
      <p class="err" id="s-err" role="alert"></p>
      <div><button class="btn" type="submit">Save</button></div>
    </form>`;
  $('#rates').onsubmit = async e => {
    e.preventDefault();
    const stop = (text, field) => { $('#s-err').textContent = text; if (field) $(field).focus(); };
    const text = id => $(id).value.trim(), number = id => Number(text(id).replace(/[^\d]/g, '')) || 0;
    const next = { open: $('#s-open').checked, advance: number('#s-advance'), rates: {} };
    for (const k of ['house', 'room']) {
      const day = number('#r-' + k), end = number('#e-' + k);
      if (end && !day) return stop('Fill in “Any night” as well as the Friday and Saturday rate.', '#r-' + k);
      if (day) next.rates[k] = end ? { day, end } : { day };
    }
    if (next.advance < 1 || next.advance > 100) return stop('The advance has to be between 1 and 100%.', '#s-advance');
    if (text('#s-upi') && !/^[\w.-]{2,}@[a-z][a-z0-9]+$/i.test(text('#s-upi'))) return stop('Check the UPI ID. It looks like name@bank.', '#s-upi');
    if (text('#s-whatsapp') && !phoneDigits(text('#s-whatsapp'))) return stop('Check the WhatsApp number. It needs 10 digits, or + and the country code.', '#s-whatsapp');
    const extra = { upi: text('#s-upi'), payee: text('#s-payee'), terms: text('#s-terms'), whatsapp: phoneDigits(text('#s-whatsapp')), in: text('#s-in'), out: text('#s-out'), note: text('#s-note') };
    for (const [k, v] of Object.entries(extra)) if (v) next[k] = v;
    const button = $('#rates [type=submit]');
    button.disabled = true;
    try {
      await db.saveSettings(next);
      news = { text: takesPayment(next) ? 'Saved. Guests now see your prices and pay the advance on the website.' : 'Saved.' };
      location.hash = '';
    } catch {
      stop('That didn’t save. Check your connection and try again.');
      button.disabled = false;
    }
  };
}

/* ---------- signing in ---------- */

function door(problem = '') {
  document.title = 'Bookings: The Berkeley Bungalow';
  app.innerHTML = html`<h1>Your bookings</h1>
    <form class="form" id="door" style="max-width:400px">
      <label class="field"><span>Email</span><input id="email" type="email" autocomplete="username" required></label>
      <label class="field"><span>Password</span><input id="password" type="password" autocomplete="current-password" required></label>
      <p class="err" id="door-err" role="alert">${problem}</p>
      <div class="actions" style="margin:0"><button class="btn" type="submit">Sign in</button><button class="link" type="button" id="forgot">Forgot the password?</button></div>
    </form>`;
  $('#forgot').onclick = async () => {
    const email = $('#email').value.trim(), say = $('#door-err');
    if (!email) { say.textContent = 'Type your email first, then press this again.'; return $('#email').focus(); }
    try { await db.sendReset(email); say.textContent = `If ${email} has an account here, a reset link is on its way.`; }
    catch { say.textContent = 'That didn’t go through. Check the email and your connection.'; }
  };
  $('#door').onsubmit = async e => {
    e.preventDefault();
    const button = $('#door [type=submit]');
    button.disabled = true;
    try { await db.signIn($('#email').value.trim(), $('#password').value); }
    catch (error) {
      $('#door-err').textContent = /network/.test(error.code) ? 'Can’t reach the booking system. Check your connection.'
        : /too-many/.test(error.code) ? 'Too many tries. Wait a few minutes, then try again.' : 'That email or password isn’t right.';
      button.disabled = false;
    }
  };
}

/* ---------- putting it together ---------- */

let shown = null;
function draw(force) {
  if (!settings || !nights || !bookings) return;
  const view = { '#add': add, '#rates': rates }[location.hash] || list;
  // New data must never wipe a form that is being filled in.
  if (view === shown && view !== list) { if (view === add) adding.update({ nights, settings, now: db.now() }); return; }
  if (view === list && shown === list && !force && $('[data-do="keep"]', app)) return;
  if (view !== list) news = null;
  if (view !== shown) scrollTo(0, 0);
  shown = view;
  view();
}
addEventListener('hashchange', () => draw(true));

if (!db.ready) {
  app.innerHTML = html`<h1>Your bookings</h1><p class="lead">This page isn’t connected to a database yet. Add the Firebase details to config.js.</p>`;
} else {
  const failed = () => { app.innerHTML = html`<h1>Your bookings</h1><p class="lead">Your bookings didn’t load. Check your connection, then reload this page.</p>`; };
  db.watchUser(async user => {
    for (const stop of stops.splice(0)) stop();
    settings = nights = bookings = shown = null;
    if (!user || user.guest) return door();
    try {
      if (!await db.isOwner(user.uid)) {
        app.innerHTML = html`<h1>Your bookings</h1><p class="lead">${user.email} can’t open these bookings. Sign in with the owner’s account.</p><div class="actions"><button class="btn" data-do="leave">Sign out</button></div>`;
        return;
      }
    } catch { return failed(); }
    stops = [
      db.watchSettings(s => { settings = s; draw(); }, failed),
      db.watchNights(n => { nights = n; draw(); }, failed, BACK),
      db.watchBookings(b => { bookings = b; draw(); }, failed),
    ];
  });
}
