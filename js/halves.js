// Half photo, half words. The photos are swiped sideways, and the first one nudges aside to show it. With a mouse there is an arrow.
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

  let timer = 0, swiped = pics.length < 2; // it nudges on every visit, until the guest has swiped here
  const hush = () => { clearTimeout(timer); timer = 0; reel.classList.remove('nudge'); };
  const nudge = async () => {
    await photo(1).decode().catch(() => {}); // so that a photo shows at the edge, not a blank
    if (timer && !still.matches) reel.classList.add('nudge');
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
      const to = (now + 1) % pics.length;
      photo(to).loading = 'eager';
      reel.scrollTo({ left: to * reel.clientWidth, behavior: still.matches ? 'instant' : 'smooth' });
    });
    reel.addEventListener('scroll', () => {
      swiped = true;
      hush();
      now = Math.round(reel.scrollLeft / reel.clientWidth);
      point();
    }, { passive: true });
    reel.addEventListener('pointerdown', hush);
    reel.addEventListener('animationend', () => reel.classList.remove('nudge'));
    point();
    reel.after(more);
  }

  // Have this section's and the next one's photos ready, and start the clock once the section is in view.
  new IntersectionObserver(([e]) => {
    hush();
    if (!e.isIntersecting) return;
    for (const s of [half, half.nextElementSibling]) s?.querySelectorAll('img').forEach(i => { i.loading = 'eager'; });
    if (!swiped) timer = setTimeout(nudge, WAIT);
  }, { root: screens, threshold: .7 }).observe(half);
}
// The first section's photos come right after the front page.
document.querySelectorAll('#house img').forEach(i => { i.loading = 'eager'; });
