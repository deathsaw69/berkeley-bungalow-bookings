// Everything that talks to Firebase. The pages only ever call the functions exported here.
import { initializeApp } from '../vendor/firebase-app.js';
import { getAuth, onAuthStateChanged, signInAnonymously, signInWithEmailAndPassword, sendPasswordResetEmail, signOut } from '../vendor/firebase-auth.js';
import { getDatabase, ref, child, push, get, set, update as write, onValue, query, orderByKey, startAt, serverTimestamp } from '../vendor/firebase-database.js';
import config from '../config.js';
import { addDays, today, nightsOf, roomList } from './core.js';

export const ready = Boolean(config.apiKey && config.databaseURL);
const app = ready && initializeApp(config);
const auth = ready && getAuth(app);
const db = ready && getDatabase(app);

// The phone's clock may be wrong, and holds are timed, so use the database's clock.
let offset = 0, online = false;
if (ready) {
  onValue(ref(db, '.info/serverTimeOffset'), s => { offset = s.val() || 0; });
  onValue(ref(db, '.info/connected'), s => { online = s.val() === true; });
}
export const now = () => Date.now() + offset;
// Without a connection Firebase would keep a change and send it later, perhaps after the guest has given up.
const update = (at, changes) => (online ? write(at, changes) : Promise.reject(new Error('offline')));

const refused = e => /permission.denied/i.test(e?.code + ' ' + e?.message);
const asMap = rooms => Object.fromEntries(roomList(rooms).map(r => [r, true]));
const each = (from, to, rooms, make) =>
  Object.fromEntries(nightsOf(from, to).flatMap(d => roomList(rooms).map(r => [`nights/${d}/${r}`, make(d, r)])));

/* ---------- anyone ---------- */

export const watchSettings = (got, failed) => onValue(ref(db, 'settings'), s => got(s.val() || {}), failed);
export const watchNights = (got, failed, back = 1) =>
  onValue(query(ref(db, 'nights'), orderByKey(), startAt(addDays(today(), -back))), s => got(s.val() || {}), failed);
export const watchUser = got => onAuthStateChanged(auth, u => got(u && { uid: u.uid, guest: u.isAnonymous, email: u.email }));

/* ---------- guests ---------- */

// Tells the owner's WhatsApp alerts (alerts/Code.gs) that there is something new. The booking stands without it.
const ring = () => { set(ref(db, 'bell'), serverTimestamp()).catch(() => {}); };

export const watchBooking = (uid, id, got, failed) => onValue(ref(db, `bookings/${uid}/${id}`), s => got(s.val()), failed);

async function begin(b, s) {
  await auth.authStateReady();
  const { uid } = auth.currentUser || (await signInAnonymously(auth)).user;
  const id = push(child(ref(db), 'bookings')).key;
  return { uid, id, entry: { [`bookings/${uid}/${id}`]: { ...b, rooms: asMap(b.rooms), s, t: serverTimestamp(), src: 'Website' } } };
}

// Sends the owner a request. The nights stay open to others until the owner confirms it.
export async function askForDates(b) {
  const { uid, id, entry } = await begin(b, 'asked');
  await update(ref(db), entry);
  ring();
  return { uid, id };
}

// Writes the booking and holds its nights in one step. If any night has gone, the database refuses the lot.
export async function holdDates(b) {
  const { uid, id, entry } = await begin(b, 'hold');
  try {
    await update(ref(db), { ...entry, ...each(b.from, b.to, b.rooms, () => ({ s: 'hold', t: serverTimestamp(), u: uid, b: id })) });
  } catch (e) {
    if (refused(e)) return null;
    throw e;
  }
  return { uid, id };
}

// The rooms can be different ones from last time, because guests book a number of rooms and not a particular room.
export async function holdAgain(uid, id, b, rooms) {
  try {
    await update(ref(db), { [`bookings/${uid}/${id}/rooms`]: asMap(rooms), ...each(b.from, b.to, rooms, () => ({ s: 'hold', t: serverTimestamp(), u: uid, b: id })) });
  } catch (e) {
    if (refused(e)) return null;
    throw e;
  }
  return { ...b, rooms };
}

export async function markPaid(uid, id, b, upiRef) {
  const at = `bookings/${uid}/${id}/`;
  const claim = { [at + 's']: 'paid', [at + 'ref']: upiRef, [at + 'paidAt']: serverTimestamp() };
  try {
    await update(ref(db), { ...claim, ...each(b.from, b.to, b.rooms, () => ({ s: 'paid', t: serverTimestamp(), u: uid, b: id })) });
  } catch (e) {
    if (!refused(e)) throw e;
    // The hold ran out and someone else has these nights. Keep the payment details so the owner can sort it out.
    await update(ref(db), { ...claim, [at + 'clash']: true });
  }
  ring();
}

export async function letGo(uid, id, b, nights) {
  const mine = Object.fromEntries(Object.keys(each(b.from, b.to, b.rooms, () => null))
    .filter(path => { const [, d, r] = path.split('/'); return nights?.[d]?.[r]?.b === id; }).map(path => [path, null]));
  await update(ref(db), { [`bookings/${uid}/${id}/s`]: 'cancelled', ...mine });
}

/* ---------- the owner ---------- */

// The first account to sign in here with a password becomes the owner; the rules then keep everyone else out.
export async function isOwner(uid) {
  const spot = ref(db, 'owner');
  try { if ((await get(spot)).val() === uid) return true; } catch (e) { if (!refused(e)) throw e; }
  try { await set(spot, uid); return true; } catch (e) { if (refused(e)) return false; throw e; }
}
export const signIn = (email, password) => signInWithEmailAndPassword(auth, email, password);
export const sendReset = email => sendPasswordResetEmail(auth, email);
export const leave = () => signOut(auth);

export const watchBookings = (got, failed) => onValue(ref(db, 'bookings'), s => {
  const all = [];
  for (const [uid, list] of Object.entries(s.val() || {})) for (const [id, b] of Object.entries(list)) all.push({ ...b, uid, id });
  got(all);
}, failed);

export const confirmBooking = b => update(ref(db), {
  [`bookings/${b.uid}/${b.id}/s`]: 'confirmed',
  [`bookings/${b.uid}/${b.id}/rooms`]: asMap(b.rooms),
  [`bookings/${b.uid}/${b.id}/total`]: b.total || 0,
  [`bookings/${b.uid}/${b.id}/advance`]: b.advance || 0,
  [`bookings/${b.uid}/${b.id}/clash`]: null,
  ...each(b.from, b.to, b.rooms, () => ({ s: 'booked', t: serverTimestamp(), u: b.uid, b: b.id })),
});

export const cancelBooking = (b, nights) => letGo(b.uid, b.id, b, nights);

export const setSettled = (b, yes) => update(ref(db, `bookings/${b.uid}/${b.id}`), { settled: yes || null });

export async function addBooking(b) {
  const { uid } = auth.currentUser;
  const id = push(child(ref(db), 'bookings')).key;
  await update(ref(db), {
    [`bookings/${uid}/${id}`]: { ...b, rooms: asMap(b.rooms), s: 'confirmed', t: serverTimestamp() },
    ...each(b.from, b.to, b.rooms, () => ({ s: 'booked', t: serverTimestamp(), u: uid, b: id })),
  });
}

export const saveSettings = s => update(ref(db), { settings: s });
