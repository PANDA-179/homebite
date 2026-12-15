// Motion helpers. Every motion here is feedback (something was added, a number changed) or a page entrance.
// All of them do nothing when the user asks the system for reduced motion.
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// Page entrance: cards and rows rise in a short stagger. Runs once per route, not on every redraw.
export function enter(root) {
  root.classList.remove('enter'); void root.offsetWidth; root.classList.add('enter');
  if (calm()) return;
  const items = root.querySelectorAll('.meals > *, .rail > *, .chips > *, .page-head, .stack > .card, .side > *, .grid > .card, .grid > .stat, .track');
  items.forEach((el, i) => { el.style.setProperty('--i', Math.min(i, 14)); el.classList.add('rise'); });
  setTimeout(() => items.forEach(el => el.classList.remove('rise')), 1500);   // never leave content hidden if animations are paused
}

// Restart a short CSS animation on an element (badge pop, total bump).
export function pop(el, cls = 'pop') {
  if (!el || calm()) return;
  el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls);
}

// Add to cart: a small plate flies from the button into the cart icon, then the counter pops.
export function flyToCart(from) {
  const target = [...document.querySelectorAll('[data-cart-target]')].find(t => t.offsetParent !== null);
  if (!from || !target || calm()) return Promise.resolve();
  const a = from.getBoundingClientRect(), b = target.getBoundingClientRect();
  const dot = document.createElement('div'); dot.className = 'fly';
  dot.style.left = a.left + a.width / 2 - 14 + 'px'; dot.style.top = a.top + a.height / 2 - 14 + 'px';
  document.body.append(dot);
  const dx = b.left + b.width / 2 - (a.left + a.width / 2), dy = b.top + b.height / 2 - (a.top + a.height / 2);
  const anim = dot.animate([
    { transform: 'translate(0,0) scale(1)', opacity: 1 },
    { transform: `translate(${dx * .5}px,${dy * .5 - 90}px) scale(1.15)`, opacity: 1, offset: .5 },
    { transform: `translate(${dx}px,${dy}px) scale(.35)`, opacity: .6 },
  ], { duration: 650, easing: 'cubic-bezier(.5,0,.2,1)' });
  return anim.finished.then(() => { dot.remove(); pop(target); }, () => dot.remove());
}
