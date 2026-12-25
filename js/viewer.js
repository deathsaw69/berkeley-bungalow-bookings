// Photos full screen: swipe, arrow keys or the buttons to move on.
import { html } from './core.js';
import groups from '../photos.js';
export const all = groups.flatMap(g => g.photos);
export const picture = (p, first, at = '50% 50%') => html`<img src="photos/${p.file}" srcset="photos/small/${p.file} 1200w, photos/${p.file} ${p.w}w" sizes="(max-width: 700px) 340px, ${p.w}px" width="${p.w}" height="${p.h}" alt="${p.text}" loading="${first ? 'eager' : 'lazy'}" decoding="async" style="object-position:${at}">`;

let open;
const make = () => {
  const viewer = document.createElement('dialog');
  viewer.className = 'viewer';
  viewer.id = 'viewer';
  viewer.setAttribute('aria-label', 'Photo viewer');
  viewer.innerHTML = html`<div class="top"><button class="prev" type="button">Previous</button><button class="next" type="button">Next</button><button class="close" type="button">Close</button></div>
  <div class="strip" tabindex="0">${all.map(p => html`<figure>${picture(p)}<figcaption>${p.text}</figcaption></figure>`)}</div>`;
  document.body.append(viewer);
  const strip = viewer.querySelector('.strip');
  const go = (i, smooth) => strip.scrollTo({ left: i * strip.clientWidth, behavior: smooth ? 'smooth' : 'instant' });
  const step = n => go((Math.round(strip.scrollLeft / strip.clientWidth) + n + all.length) % all.length, true);
  viewer.querySelector('.prev').onclick = () => step(-1);
  viewer.querySelector('.next').onclick = () => step(1);
  viewer.querySelector('.close').onclick = () => viewer.close();
  viewer.addEventListener('keydown', e => {
    const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (by) { e.preventDefault(); step(by); }
  });
  return i => { viewer.showModal(); go(i, false); };
};
export const opener = file => (open ??= make())(Math.max(0, all.findIndex(p => p.file === file)));
