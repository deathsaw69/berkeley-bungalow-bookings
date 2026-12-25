// Booking alerts: a WhatsApp message to the owner for every new request or payment on the website.
//
// This runs in the owner's own Google account, at script.google.com. Every minute it looks for something new in the
// booking log and hands it to pingwa.dev, which sends it on WhatsApp. If that fails, the same alert comes by email.
// Alerts never carry a guest's name or number. The pingwa key stays in this script's private properties.
//
// To begin, run "start". Names that end in _ are helpers. The editor leaves them out of its Run menu.

const DATA = 'https://berkeley-bungalow-5d0c1-default-rtdb.asia-southeast1.firebasedatabase.app/';
const LOG = 'https://berkeley-bungalow-bookings.web.app/admin';
const PINGWA = 'https://pingwa.dev/v1/';

const store = PropertiesService.getScriptProperties();
const me_ = () => Session.getEffectiveUser().getEmail();

/* ---------- on and off ---------- */

function start() {
  ScriptApp.requireAllScopes(ScriptApp.AuthMode.FULL); // asks again if a permission was left unticked
  const { bookings } = look_(true); // stops here if this Google account can't open the bookings
  const { id, claim_token, wa_link } = answer_(ask_('registrations', 'post', { key_name: 'berkeley-bungalow' }));
  const told = JSON.stringify(bookings.map(b => b.key)); // what is in the log already is not news
  store.deleteAllProperties();
  store.setProperties({ told, joining: JSON.stringify({ id, claim_token, until: Date.now() + 1800e3 }) });
  removeTriggers_();
  ScriptApp.newTrigger('check').timeBased().everyMinutes(1).create();
  const text = `On the phone that should get the booking alerts, open this link and press send in WhatsApp:\n\n${wa_link}\n\nIt works for 30 minutes. A minute later, a message there will say that the alerts are on.`;
  email_('Turn on your booking alerts', text);
  console.log(text);
}

// Also asks pingwa to delete the number and everything else it keeps.
function stop() {
  removeTriggers_();
  if (store.getProperty('key')) ask_('me', 'delete', null, { headers: pass_() });
  store.deleteAllProperties();
  console.log('Your booking alerts are off.');
}

const removeTriggers_ = () => ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));

// The phone that sends pingwa the code in the link is the one that gets the alerts. This script then gets a key to send them with.
function join_() {
  const { id, claim_token, until } = JSON.parse(store.getProperty('joining')), mine = { headers: { 'X-Claim-Token': claim_token } };
  if (Date.now() > until) {
    removeTriggers_();
    store.deleteAllProperties();
    return email_('Your booking alerts are still off', 'The link ran out before a message came from your phone. Run "start" again to get a new one.');
  }
  if (answer_(ask_('registrations/' + id, 'get', null, mine)).status !== 'verified') return;
  store.setProperty('key', answer_(ask_(`registrations/${id}/claim`, 'post', {}, mine)).api_key).deleteProperty('joining');
  send_('Booking alerts for the Berkeley Bungalow are on. You will get a message here for every new booking.', 'start-' + id);
}

/* ---------- every minute ---------- */

function check() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  try {
    if (store.getProperty('joining')) join_();
    if (!store.getProperty('key')) return;
    tell_();
    followUp_();
    if (store.getProperty('down')) store.deleteProperty('down').deleteProperty('warned');
  } catch (e) {
    console.error(e);
    // A slip or two is normal. Say so once if it goes on for an hour.
    const down = Number(store.getProperty('down')) || Date.now();
    store.setProperty('down', String(down));
    if (Date.now() - down > 3600e3 && !store.getProperty('warned')) {
      email_('Booking alerts have stopped', `They haven’t worked for an hour, so check your booking log yourself: ${LOG}\n\nThe reason given: ${e.message}`);
      store.setProperty('warned', 'yes');
    }
  } finally {
    lock.releaseLock();
  }
}

function tell_() {
  const { bookings, bell, hour } = look_();
  if (!bookings) return;
  let told = JSON.parse(store.getProperty('told') || '[]');
  const news = bookings.filter(b => !told.includes(b.key));
  const groups = news.length > 3 ? [news] : news.map(b => [b]);
  for (const group of groups) {
    send_(group.length > 1 ? `${group.length} new bookings are waiting in your log.` : describe_(group[0]), group[0].key);
    told = told.concat(group.map(b => b.key));
    store.setProperty('told', JSON.stringify(told));
  }
  store.setProperties({ told: JSON.stringify(bookings.map(b => b.key)), bell, hour });
}

// The website changes "bell" with every new request or payment, so the whole log is only read then, and once an hour in case one was missed.
function look_(always) {
  const bell = String(read_('bell')), hour = String(Math.floor(Date.now() / 3600e3));
  if (!always && bell === store.getProperty('bell') && hour === store.getProperty('hour')) return {};
  const today = Utilities.formatDate(new Date(), 'Asia/Kolkata', 'yyyy-MM-dd');
  const bookings = Object.values(read_('bookings') || {}).flatMap(Object.entries)
    .filter(([, b]) => ['asked', 'paid'].includes(b.s) && b.to >= today)
    .map(([id, b]) => ({ ...b, key: `${id}-${b.s}` }))
    .sort((a, b) => b.t - a.t).slice(0, 200); // a property holds 9 KB, about 300 of these
  return { bookings, bell, hour };
}

function read_(path) {
  const reply = UrlFetchApp.fetch(`${DATA}${path}.json`, { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
  const code = reply.getResponseCode();
  if (code === 401 || code === 403) throw new Error('This Google account can’t open the bookings. Use the one that the Firebase project is in.');
  if (code !== 200) throw new Error('The booking log answered with error ' + code + '.');
  return JSON.parse(reply.getContentText());
}

const count_ = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const day_ = d => Utilities.formatDate(new Date(d + 'T00:00:00Z'), 'GMT', 'EEEE, d MMMM');
function describe_(b) {
  const rooms = Object.keys(b.rooms).length, nights = Math.round((new Date(b.to) - new Date(b.from)) / 864e5);
  if (!(nights > 0)) return 'A new booking came in, but its dates look wrong.';
  const stay = `${day_(b.from)} – ${day_(b.to)} (${count_(nights, 'night')}), ${rooms === 4 ? 'whole bungalow (4 rooms)' : count_(rooms, 'room')}, ${count_(b.guests, 'guest')}.`;
  if (b.s === 'asked') return 'New booking request: ' + stay;
  return b.clash ? `A guest paid, but these dates had just gone: ${stay}` : `New booking, advance paid: ${stay} Check the payment, then confirm.`;
}

/* ---------- WhatsApp, or email when that fails ---------- */

function send_(words, key) {
  const text = `${words} Open your log: ${LOG}`;
  let problem;
  try {
    const reply = ask_('notify', 'post', { text }, { headers: { ...pass_(), 'Idempotency-Key': key } }); // the same key never sends twice
    if (reply.getResponseCode() < 300) return store.setProperty('sent', JSON.stringify([...sent_(), { id: JSON.parse(reply.getContentText()).id, text, at: Date.now() }]));
    problem = reply.getContentText();
  } catch (e) {
    problem = e.message;
  }
  insteadOfWhatsApp_(text, problem);
}

// pingwa takes a message first and delivers it after, so look a moment later whether it did.
const sent_ = () => JSON.parse(store.getProperty('sent') || '[]');
function followUp_() {
  if (!sent_().length) return;
  let list;
  try {
    list = answer_(ask_('messages?limit=20', 'get', null, { headers: pass_() })).messages;
  } catch (e) {
    console.warn(e);
  }
  const waiting = sent_().filter(m => {
    const { status, error } = list ? list.find(x => x.id === m.id) || {} : { status: 'queued' };
    const late = status === 'queued' && Date.now() - m.at > 600e3;
    if (status === 'failed' || late) insteadOfWhatsApp_(m.text, error || 'It was still waiting after ten minutes.');
    return status === 'queued' && !late;
  });
  store.setProperty('sent', JSON.stringify(waiting));
}

const insteadOfWhatsApp_ = (text, problem) => email_('Booking alert from the website', `${text}\n\nThis came by email because WhatsApp didn’t take it: ${problem}`);
const email_ = (subject, text) => MailApp.sendEmail(me_(), subject, text);

const pass_ = () => ({ Authorization: 'Bearer ' + store.getProperty('key') });
const ask_ = (path, method, body, more) =>
  UrlFetchApp.fetch(PINGWA + path, { method, muteHttpExceptions: true, ...(body && { contentType: 'application/json', payload: JSON.stringify(body) }), ...more });
function answer_(reply) {
  if (reply.getResponseCode() >= 300) throw new Error('pingwa answered: ' + reply.getContentText());
  return JSON.parse(reply.getContentText());
}
