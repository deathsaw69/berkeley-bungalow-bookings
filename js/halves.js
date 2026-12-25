// Half photo, half words. The photos are swiped sideways: a small arrow says there are more, and the first one nudges aside to show it.
import { opener } from './viewer.js';
const screens = document.querySelector('.screens');
const still = matchMedia('(prefers-reduced-motion: reduce)');
const WAIT = 2000; // on the first photo, before it nudges

for (const half of document.querySelectorAll('.half')) {
  const reel = half.querySelector('.reel'), pics = [...reel.children], photo = i => pics[i].querySelector('img');
  let now = 0;

  reel.addEventListener('click', e => { // all of the photo, not just the half shown here
    const img = e.target.closest('.pic')?.querySelector('img');
    if (img) opener(img.dataset.full || img.getAttribute('src').split('/').pop());
  });
  new ResizeObserver(() => reel.scrollTo({ left: now * reel.clientWidth, behavior: 'instant' })).observe(reel);

  let timer = 0, nudged = pics.length < 2;
  const stop = () => { clearTimeout(timer); nudged = true; reel.classList.remove('nudge'); };
  const nudge = async () => {
    await photo(1).decode().catch(() => {}); // so that a photo shows at the edge, not a blank
    if (nudged || still.matches) return;
    nudged = true;
    reel.classList.add('nudge');
  };

  if (pics.length > 1) {
    const more = document.createElement('button');
    more.type = 'button';
    more.className = 'more';
    more.innerHTML = '<svg viewBox="0 0 26 12" aria-hidden="true"><path d="M0 6h25M20 1l5 5-5 5"/></svg>';
    const point = () => { // on to the next photo, and from the last one back to the first
      const last = now === pics.length - 1;
      more.classList.toggle('back', last);
      more.setAttribute('aria-label', last ? 'First photo' : 'Next photo');
    };
    more.addEventListener('click', () => {
      stop();
      const to = (now + 1) % pics.length;
      photo(to).loading = 'eager';
      reel.scrollTo({ left: to * reel.clientWidth, behavior: still.matches ? 'instant' : 'smooth' });
    });
    reel.addEventListener('scroll', () => {
      stop();
      now = Math.round(reel.scrollLeft / reel.clientWidth);
      point();
    }, { passive: true });
    reel.addEventListener('pointerdown', stop);
    reel.addEventListener('animationend', () => reel.classList.remove('nudge'));
    point();
    reel.after(more);
  }

  // Have this section's and the next one's photos ready, and start the clock once the section is in view.
  new IntersectionObserver(([e]) => {
    clearTimeout(timer);
    if (!e.isIntersecting) return;
    for (const s of [half, half.nextElementSibling]) s?.querySelectorAll('img').forEach(i => { i.loading = 'eager'; });
    if (!nudged) timer = setTimeout(nudge, WAIT);
  }, { root: screens, threshold: .7 }).observe(half);
}
// The first section's photos come right after the front page.
document.querySelectorAll('#house img').forEach(i => { i.loading = 'eager'; });
