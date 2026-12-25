// Half picture, half words. A phrase shows its picture, and a swiped picture lights up its phrase.
import { opener } from './viewer.js';
const screens = document.querySelector('.screens');
const still = matchMedia('(prefers-reduced-motion: reduce)');
const PACE = 3600; // on the first look, the pictures keep up with the reading

for (const half of document.querySelectorAll('.half')) {
  const reel = half.querySelector('.reel'), pics = [...reel.children];
  const words = pics.map(p => half.querySelector(`.words a[href="#${p.id}"]`));
  let now = 0, aim = null, timer = 0, read = pics.length < 2;

  const mark = i => {
    now = i;
    words.forEach((a, n) => n === i ? a?.setAttribute('aria-current', 'true') : a?.removeAttribute('aria-current'));
  };
  const show = (i, how = still.matches ? 'instant' : 'smooth') => {
    aim = Math.abs(reel.scrollLeft - i * reel.clientWidth) > 2 ? i : null; // nothing to wait for if it is already there
    mark(i);
    pics[i].firstElementChild.loading = 'eager';
    reel.scrollTo({ left: i * reel.clientWidth, behavior: how });
  };
  const stop = () => { clearTimeout(timer); read = true; };
  const turn = () => {
    if (read || still.matches) return;
    timer = setTimeout(() => { show(now + 1); read = now === pics.length - 1; turn(); }, PACE);
  };

  if (pics.length > 1) mark(0);
  reel.addEventListener('scroll', () => {
    const i = Math.round(reel.scrollLeft / reel.clientWidth);
    if (aim !== null && Math.abs(reel.scrollLeft - aim * reel.clientWidth) > 2) return; // still on its way there
    aim = null;
    if (i !== now) mark(i);
  }, { passive: true });
  reel.addEventListener('pointerdown', () => { aim = null; stop(); });
  words.forEach((a, i) => {
    a?.addEventListener('click', e => { e.preventDefault(); stop(); show(i); });
    a?.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') { stop(); show(i); } });
  });
  pics.forEach(p => p.addEventListener('click', () => { // all of the photo, not just the half shown here
    const img = p.firstElementChild;
    opener(img.dataset.full || img.getAttribute('src').split('/').pop());
  }));
  new ResizeObserver(() => reel.scrollTo({ left: now * reel.clientWidth, behavior: 'instant' })).observe(reel);

  // Start when the section comes into view, and have the next section's pictures ready.
  new IntersectionObserver(([e]) => {
    clearTimeout(timer);
    if (!e.isIntersecting) return;
    for (const s of [half, half.nextElementSibling]) s?.querySelectorAll('img').forEach(i => { i.loading = 'eager'; });
    turn();
  }, { root: screens, threshold: .7 }).observe(half);
}
// The first section's pictures come right after the front page.
document.querySelectorAll('#house img').forEach(i => { i.loading = 'eager'; });
