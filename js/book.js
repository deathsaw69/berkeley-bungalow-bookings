// The booking page: pick dates and rooms, hold them, pay the advance, then follow the booking.
import * as db from './db.js';
import { picker } from './picker.js';
import { goTo } from './screens.js';
import {
  $, html, raw, today, addDays, nightsOf, freeRooms, quote, sellsRooms, isOpen, takesPayment, rupees, count, oneLine, shortDay, longDay, plainDay, stayText, clock,
  roomList, roomCount, isWhole, roomText, ticker, phoneDigits, whatsapp, copy, MAP, HOLD_MS, PER_ROOM, ROOMS,
} from './core.js';
import qrcode from '../vendor/qrcode.js';

const SAVED = 'berkeley-booking';
const recall = () => { try { return JSON.parse(localStorage.getItem(SAVED)); } catch { return null; } };
const remember = v => { try { v ? localStorage.setItem(SAVED, JSON.stringify(v)) : localStorage.removeItem(SAVED); } catch { /* private window */ } };

let settings, nights, user = null, known = false, choice = { from: null, to: null, rooms: [] };
let mine = recall(), booking = null, following = null, stopFollowing = () => {};

let view = 'wait';
const show = next => {
  for (const s of document.querySelectorAll('[data-view]')) s.hidden = s.dataset.view !== next;
  if (next !== view) $('.screens').scrollTo({ top: 0, behavior: 'instant' });
  view = next;
};

/* ---------- picking ---------- */

const pick = picker({
  dates: $('#calendar'), said: $('#said'), rooms: $('#room-list'),
  min: addDays(today(), 1),
  sells: () => !settings || sellsRooms(settings),
  price: (rooms, from, to) => {
    if (!settings) return '';
    const day = addDays(today(), 1);
    const rates = Array.from({ length: 7 }, (_, i) => quote(settings, addDays(day, i), addDays(day, i + 1), rooms).total);
    if (!Math.max(...rates)) return ''; // no rates saved yet
    const each = rooms === 1 && 'a room ';
    if (from && to) return html`${rupees(quote(settings, from, to, rooms).total)}<small>${each}for ${count(nightsOf(from, to).length, 'night')}</small>`;
    return html`${Math.min(...rates) < Math.max(...rates) && 'From '}${rupees(Math.min(...rates))}<small>${each}a night</small>`;
  },
  changed: next => { choice = next; if (settings) drawChoice(); },
});

// How many are coming: two to a room, and as many as fit until the guest says otherwise.
let people = 0, extra = false;
const most = () => (choice.rooms.length || ROOMS.length) * PER_ROOM;
const guests = () => Math.min(people || most(), most());
$('#guests').innerHTML = ticker(guests(), 'Number of guests', 'guest');
function drawGuests() {
  if (guests() < most()) extra = false;
  $('#guests b').textContent = guests();
  $('#guests button').setAttribute('aria-disabled', String(guests() === 1));
  $('#extra').hidden = !extra;
  $('#note').classList.toggle('wanted', extra);
}
$('#guests').addEventListener('click', e => {
  const by = Number(e.target.closest('button')?.value);
  if (!by) return;
  extra = guests() + by > most();
  people = Math.max(1, Math.min(guests() + by, most()));
  drawGuests();
  const n = $('#guests b');
  n.classList.remove('shake');
  if (extra) { n.offsetWidth; n.classList.add('shake'); } // read its width, so that the shake starts again
});

// What the guest has chosen so far, on the last two screens.
let sending = false;
function drawChoice() {
  const { from, to, rooms } = choice, dated = Boolean(from && to), done = dated && rooms.length > 0, pays = takesPayment(settings);
  $('#to-rooms').disabled = !dated;
  $('#to-details').disabled = dated && !rooms.length;
  $('#to-details').textContent = dated ? 'Continue' : 'Pick your dates first';
  $('#hold').disabled = sending || !done;
  $('#hold').textContent = pays ? (sending ? 'Holding…' : 'Hold these dates') : sending ? 'Sending…' : 'Send booking request';
  $('#hold-note').textContent = pays ? 'You then have 30 minutes to pay by UPI.' : 'Nothing to pay now. We’ll message you with the price and how to pay the advance.';
  const bill = done && quote(settings, from, to, rooms.length);
  $('#so-far').textContent = done ? `${roomText(rooms)}, ${bill.total ? rupees(bill.total) : count(nightsOf(from, to).length, 'night')}` : dated ? 'Choose the whole bungalow or rooms.' : '';
  $('#bill').innerHTML = html`${done ? html`
    <p>${stayText(from, to)}</p>
    <div><dt>${roomText(rooms)}</dt><dd>${bill.total ? rupees(bill.total) : 'Price on request'}</dd></div>
    ${pays && html`<div class="now"><dt>Pay now</dt><dd>${rupees(bill.advance)}</dd></div>`}
    ${pays && bill.balance > 0 && html`<div><dt>Balance</dt><dd>${rupees(bill.balance)}</dd></div>`}
    ${settings.note && html`<p class="small quiet" style="margin:6px 0 0">${settings.note}</p>`}` : html`<p>Pick your dates and rooms first.</p>`}`;
  drawGuests();
}
$('#to-rooms').onclick = () => goTo($('#rooms'));
$('#to-details').onclick = () => goTo(choice.from && choice.to ? $('#details') : $('#dates'));

$('#details').addEventListener('submit', async e => {
  e.preventDefault();
  const err = $('#details-err');
  const name = $('#name').value.trim(), phone = phoneDigits($('#phone').value);
  const stop = (text, field) => { err.textContent = text; $(field)?.focus(); };
  if (!name) return stop('Add your name.', '#name');
  if (!phone) return stop('Check the WhatsApp number. It needs 10 digits, or + and the country code.', '#phone');
  err.textContent = '';
  sending = true;
  drawChoice();
  document.activeElement?.blur();
  try {
    const { from, to, rooms: { length: many } } = choice, { total, advance } = quote(settings, from, to, many);
    const note = $('#note').value.trim(), send = takesPayment(settings) ? db.holdDates : db.askForDates;
    const wish = { from, to, name, phone, guests: guests(), total, advance, ...(note && { note }) };
    // Someone else can take one of these rooms a moment before us. By then the choice holds other free ones, so try those too.
    let held = null;
    for (let i = 0; i < 3 && !held && choice.rooms.length === many; i++) held = await send({ ...wish, rooms: choice.rooms });
    if (held) { mine = held; remember(mine); follow(); }
    else stop('Someone just took one of those nights. Go back to the calendar, which is up to date, and pick again.');
  } catch {
    stop('That didn’t go through. Check your connection and try again.');
  }
  sending = false;
  drawChoice();
});

/* ---------- a booking made on this phone ---------- */

function follow() {
  if (!mine || user?.uid !== mine.uid) return draw();
  if (following === mine.id) return;
  stopFollowing();
  following = mine.id;
  stopFollowing = db.watchBooking(mine.uid, mine.id, b => {
    booking = b;
    if (!b || b.to < today()) forget();
    draw();
  }, restart);
}
function forget() {
  stopFollowing();
  stopFollowing = () => {};
  mine = booking = following = null;
  remember(null);
}
const restart = () => { forget(); draw(); goTo($('#dates')); };

const facts = b => html`<dl class="facts">
  <div><dt>Check in</dt><dd>${longDay(b.from)}${settings.in && `, from ${oneLine(settings.in)}`}</dd></div>
  <div><dt>Check out</dt><dd>${longDay(b.to)}${settings.out && `, by ${oneLine(settings.out)}`}</dd></div>
  <div><dt>Rooms</dt><dd>${isWhole(b.rooms) ? roomText(b.rooms) : roomCount(b.rooms)}</dd></div>
  <div><dt>Guests</dt><dd>${b.guests}</dd></div>
  <div><dt>Name</dt><dd>${b.name}</dd></div>
  ${b.total > 0 && html`<div><dt>Total</dt><dd class="num">${rupees(b.total)}</dd></div>`}
  ${b.advance > 0 && html`<div><dt>Advance</dt><dd class="num">${rupees(b.advance)}</dd></div>`}
  ${b.total > b.advance && html`<div><dt>Balance</dt><dd class="num">${rupees(b.total - b.advance)}</dd></div>`}
</dl>`;
const chat = (text, words = 'Message us on WhatsApp', pale) =>
  settings.whatsapp && html`<a class="btn${pale ? ' pale' : ''}" target="_blank" rel="noopener" href="${whatsapp(settings.whatsapp, text)}">${words}</a>`;
const about = b => `${isWhole(b.rooms) ? 'the whole Berkeley Bungalow' : `${roomText(b.rooms)} at the Berkeley Bungalow`}, ${shortDay(b.from)} to ${shortDay(b.to)}, for ${count(b.guests, 'guest')}. Name: ${b.name}.`;

// Once the 30 minutes are over, the booking can go on with any rooms that are still free. It is lost when there aren't enough.
function holdState(b) {
  const slots = nightsOf(b.from, b.to).flatMap(d => roomList(b.rooms).map(r => nights?.[d]?.[r]));
  const until = slots.every(s => s?.b === mine.id) ? Math.min(...slots.map(s => s.t)) + HOLD_MS : 0;
  const over = until <= db.now(), free = over ? freeRooms(nights, b.from, b.to, db.now(), mine.uid) : [];
  return { until, over, free, lost: over && free.length < roomCount(b.rooms) };
}
const holdAgain = b => db.holdAgain(mine.uid, mine.id, b, holdState(b).free.slice(0, roomCount(b.rooms)));

let drawn = '';
function drawPay(b) {
  const { until, over, free, lost } = holdState(b);
  const key = JSON.stringify([b, until, over, free.length, settings]);
  if (key === drawn) return; // nothing new, so leave what the guest is typing alone
  const typed = $('#ref')?.value || '';
  drawn = key;
  const upi = `upi://pay?pa=${encodeURIComponent(settings.upi)}&pn=${encodeURIComponent(settings.payee || 'Berkeley Bungalow')}&am=${b.advance}&cu=INR&tn=${encodeURIComponent('Berkeley Bungalow ' + shortDay(b.from))}`;
  const code = qrcode(0, 'M');
  code.addData(upi);
  code.make();
  $('#mine').innerHTML = html`
    <div class="title"><h1>${lost ? (free.length ? 'Not enough rooms left' : 'These dates have gone') : `Pay ${rupees(b.advance)}`}</h1>
      <p>${lost ? `Your 30 minutes ran out and someone else booked ${free.length ? `on these dates. ${count(free.length, 'room')} can still be booked.` : 'them.'} Please don’t pay for this booking.`
      : over ? 'Your 30 minutes are up, but these dates are still free. Hold them again before you pay.'
      : html`${roomText(b.rooms)}, ${plainDay(b.from)} – ${plainDay(b.to)}. Held for you until <b>${clock(until)}</b>.`}</p></div>
    <div class="tool">
      ${!over && html`
        <div class="copyrow num"><span>UPI ID<b>${settings.upi}</b>${settings.payee && html`<small>${settings.payee}</small>`}</span><button class="btn pale" type="button" data-copy="${settings.upi}">Copy</button></div>
        <div class="copyrow num"><span>Amount<b>${rupees(b.advance)}</b></span><button class="btn pale" type="button" data-copy="${b.advance}">Copy</button></div>
        <details class="qr"${raw(matchMedia('(orientation: landscape)').matches ? ' open' : '')}><summary>Pay by scanning a code</summary>${raw(code.createSvgTag({ scalable: true, margin: 2 }))}</details>
        ${settings.terms && html`<p class="terms"><b>If you cancel</b>${settings.terms}</p>`}`}
      ${over && html`<div class="actions">
        ${!lost && html`<button class="btn" type="button" data-do="again">Hold for 30 more minutes</button>`}
        <button class="btn${lost ? '' : ' pale'}" type="button" data-do="other">${lost && free.length ? 'Choose again' : 'Pick other dates'}</button></div>`}
    </div>
    <form class="next" id="paid" novalidate>
      <label class="field"><span>${lost ? 'Already paid? Enter the UPI reference number' : 'After paying, enter the UPI reference number'}</span>
        <input id="ref" autocomplete="off" maxlength="40" value="${typed}"></label>
      <p class="err" id="paid-err" role="alert" style="margin:10px 0 0"></p>
      <button class="btn" type="submit" style="margin-top:14px">I’ve paid</button>
      ${!lost && html`<button class="link" type="button" data-do="drop">Cancel and free these dates</button>`}
    </form>`;
}

function drawAfter(b) {
  drawn = '';
  const ref = b.ref ? ` UPI reference: ${b.ref}.` : '';
  const views = {
    asked: {
      title: 'Request sent',
      lead: 'We’ll message you with the price and how to pay the advance. Your stay is booked once we confirm it, and this page will say so.',
      go: chat(`Hi, I’ve asked to book ${about(b)}`, 'Message us on WhatsApp'),
    },
    paid: b.clash ? {
      title: 'Those dates have gone',
      lead: 'We have your payment details, but your 30 minutes ran out and someone else booked these dates. Message us to choose others or get your money back.',
      go: chat(`Hi, I paid ${rupees(b.advance)} but my dates were taken: ${about(b)}${ref}`),
    } : {
      title: 'Checking your payment',
      lead: `Your dates are kept for you. We’ll confirm once ${rupees(b.advance)} reaches our account, and this page will say so.`,
      go: chat(`Hi, I’ve paid the ${rupees(b.advance)} advance for ${about(b)}${ref}`, 'Tell us on WhatsApp'),
    },
    confirmed: {
      title: 'Your stay is booked',
      lead: `See you on ${longDay(b.from)}.`,
      go: html`<a class="btn" href="${MAP}" target="_blank" rel="noopener">Get directions</a>${chat(`Hi, I have a question about my booking: ${about(b)}`, 'Message us', true)}`,
    },
    cancelled: {
      title: 'This booking was cancelled',
      lead: b.ref ? 'If you have questions about your payment, message us.' : 'You can pick new dates here.',
      go: html`<button class="btn" type="button" data-do="other">Pick new dates</button>${b.ref && chat(`Hi, my booking was cancelled: ${about(b)}${ref}`, 'Message us', true)}`,
    },
  };
  const v = views[b.s];
  $('#mine').innerHTML = html`<div class="title"><h1>${v.title}</h1><p>${v.lead}</p></div>
    <div class="tool">${facts(b)}</div>
    <div class="next">${v.go && html`<div class="actions">${v.go}</div>`}
    ${b.s !== 'cancelled' && html`<button class="link" type="button" data-do="other">Make another booking</button>`}
    ${b.s === 'asked' && html`<button class="link" type="button" data-do="drop" style="margin-left:22px">Cancel this request</button><p class="err" id="paid-err" role="alert"></p>`}</div>`;
}

$('#mine').addEventListener('click', async e => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.copy) return copy(b, b.dataset.copy);
  if (b.dataset.do === 'other') return restart();
  if (!['again', 'drop'].includes(b.dataset.do)) return;
  b.disabled = true;
  try {
    if (b.dataset.do === 'again') await holdAgain(booking);
    else { await db.letGo(mine.uid, mine.id, booking, nights); restart(); }
  } catch {
    $('#paid-err').textContent = 'That didn’t go through. Check your connection and try again.';
    b.disabled = false;
  }
});
$('#mine').addEventListener('submit', async e => {
  e.preventDefault();
  const ref = $('#ref').value.trim(), err = $('#paid-err'), button = $('[type=submit]', e.target);
  if (!/^[A-Za-z0-9 -]{6,40}$/.test(ref)) { err.textContent = 'Enter the reference number from your UPI app. It has at least 6 letters or digits.'; return $('#ref').focus(); }
  err.textContent = '';
  button.disabled = true;
  document.activeElement?.blur();
  try {
    const { over, lost } = holdState(booking);
    await db.markPaid(mine.uid, mine.id, (over && !lost && await holdAgain(booking)) || booking, ref);
    goTo($('#mine'));
  }
  catch { err.textContent = 'That didn’t go through. Check your connection and try again.'; button.disabled = false; }
});

/* ---------- putting it together ---------- */

function draw() {
  if (!settings || !nights) return;
  if (mine && (!known || (user?.uid === mine.uid && !booking))) return; // still fetching this phone's booking
  for (const link of document.querySelectorAll('#wait-whatsapp')) {
    link.hidden = !settings.whatsapp;
    if (settings.whatsapp) link.href = whatsapp(settings.whatsapp, 'Hi, I’d like to stay at the Berkeley Bungalow.');
  }
  if (booking) {
    show('mine');
    return booking.s === 'hold' ? drawPay(booking) : drawAfter(booking);
  }
  if (!isOpen(settings)) {
    $('#wait-text').textContent = settings.whatsapp
      ? 'Online booking isn’t open right now. Message us and we’ll help you book.'
      : 'Online booking isn’t open right now.';
    return show('wait');
  }
  drawn = '';
  show('pick');
  pick.update({ nights, settings, now: db.now(), me: user?.uid });
}

if (!db.ready) {
  $('#wait-text').textContent = 'Online booking isn’t open right now.';
} else {
  const failed = () => {
    if (settings && nights) return;
    $('#wait-text').textContent = 'The calendar didn’t load. Check your connection and try again.';
    $('#retry').hidden = false;
  };
  $('#retry').onclick = () => location.reload();
  setTimeout(failed, 12000);
  db.watchSettings(s => { settings = s; draw(); }, failed);
  db.watchNights(n => { nights = n; draw(); }, failed);
  db.watchUser(u => { user = u; known = true; follow(); });
  setInterval(() => { if (booking?.s === 'hold') draw(); }, 5000);
}
