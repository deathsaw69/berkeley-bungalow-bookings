// One section to a screen. The style sheet does the stopping; this looks after the rest.
const screens = document.querySelector('.screens');
const list = () => [...screens.children].filter(s => s.offsetHeight);
const topOf = s => s.offsetTop - screens.offsetTop;
const current = () => list().findLast(s => topOf(s) <= screens.scrollTop + screens.clientHeight / 2) || list()[0];

export const goTo = section => section.scrollIntoView();

// The bar, and the browser's own edge on a phone, take the colour of the section in view.
const TONES = ['green', 'cream', 'wall', 'oxide', 'tile', 'night', 'lamp'], edge = document.querySelector('meta[name="theme-color"]');
const front = screens.querySelector('.hero');
let shown;
const colour = () => {
  if (front) document.body.classList.toggle('at-top', screens.scrollTop < front.offsetHeight - 4); // until the next page is in place
  const now = current();
  if (now === shown) return;
  shown = now;
  for (const t of TONES) document.body.classList.toggle(t, now.classList.contains(t));
  edge.content = getComputedStyle(now).backgroundColor;
};
screens.addEventListener('scroll', colour, { passive: true });
if (front) colour(); // a reload can start further down

// A mouse wheel moves in small clicks that would each spring back, so one turn of the wheel moves one section.
let last = 0, size = 0, rest = 0;
screens.addEventListener('wheel', e => {
  if (e.ctrlKey || Math.abs(e.deltaY) <= Math.abs(e.deltaX) || getComputedStyle(screens).scrollSnapType === 'none') return;
  const down = e.deltaY > 0, all = list(), here = current(), top = screens.scrollTop;
  const more = down ? topOf(here) + here.offsetHeight > top + screens.clientHeight + 4 : topOf(here) < top - 4;
  const time = performance.now();
  if (more && time > rest) return; // a tall section still has something to show
  e.preventDefault();
  const push = Math.abs(e.deltaY), fresh = time - last > 180 || push >= 100 || push > size * 1.4;
  last = time;
  size = push;
  if (time < rest || !fresh) return;
  const next = all[all.indexOf(here) + (down ? 1 : -1)];
  if (!next) return;
  rest = time + 700;
  goTo(next);
}, { passive: false });

screens.focus({ preventScroll: true });
