// The home and gallery pages: one section to a screen, words with their pictures, prices and the WhatsApp link.
import { $, ROOMS, html, raw, rupees, whatsapp } from './core.js';
import { fetchSettings } from './settings.js';
import './screens.js';
import './halves.js';
import { opener, picture } from './viewer.js';
import groups from '../photos.js';

/* ---------- gallery ---------- */

const gallery = $('#gallery');
if (gallery) {
  gallery.innerHTML = html`${groups.map((g, i) => html`<section class="plate ${g.tone}">
    <div class="pics n${Math.min(g.photos.length, 3)}">${g.photos.map(p => html`<button class="pic" type="button" data-file="${p.file}">${picture(p, i < 2, p.at)}</button>`)}</div>
    <div class="words">${raw(i ? '<h2>' : '<h1>')}${g.title}${raw(i ? '</h2>' : '</h1>')}</div>
  </section>`)}`;
  gallery.addEventListener('click', e => {
    const b = e.target.closest('[data-file]');
    if (b) opener(b.dataset.file);
  });
}

/* ---------- prices and contact, from the owner's settings ---------- */

const settings = await fetchSettings();
if (settings) {
  const low = keys => {
    const all = keys.flatMap(k => [settings.rates?.[k]?.day, settings.rates?.[k]?.end]).filter(Boolean);
    return all.length ? rupees(Math.min(...all)) : '';
  };
  const house = low(['house']), room = low(ROOMS);
  if ($('#price')) {
    $('#price').textContent = house && room ? `Rooms from ${room} a night, the house from ${house}.`
      : house ? `From ${house} a night.` : room ? `Rooms from ${room} a night.` : '';
  }
  if (settings.whatsapp) {
    for (const link of document.querySelectorAll('[data-whatsapp]')) {
      link.href = whatsapp(settings.whatsapp, 'Hi, I have a question about staying at the Berkeley Bungalow.');
      link.hidden = false;
    }
  }
}
