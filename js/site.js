/* croscat studio · site behaviour
   - Cursor: the native cursor only shows over clickable things. Inside the hero the WebGL lens
     is the cursor; everywhere else a small red ring follows the pointer.
   - Placeholder links (data-placeholder) go nowhere for now.
   - The nav turns solid after the hero. */
(() => {
  'use strict';

  // Placeholder links: social profiles and e-mail are not live yet
  document.querySelectorAll('[data-placeholder]').forEach((a) => {
    a.addEventListener('click', (e) => e.preventDefault());
  });

  // Nav gets a solid background once the hero is scrolled past
  const nav = document.querySelector('.nav');
  const heroEl = document.querySelector('.hero');
  const updateNav = () => {
    if (!nav) return;
    const past = heroEl ? heroEl.getBoundingClientRect().bottom - nav.offsetHeight <= 0 : window.scrollY > 40;
    nav.classList.toggle('nav--solid', past);
  };
  window.addEventListener('scroll', updateNav, { passive: true });
  updateNav();

  const fine = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  if (!fine) return;

  const root = document.documentElement;
  const hero = document.querySelector('.hero');
  const ring = document.createElement('div');
  ring.className = 'cursor-ring';
  ring.setAttribute('aria-hidden', 'true');
  document.body.appendChild(ring);
  root.classList.add('custom-cursor');

  const CLICKABLE = 'a, button, [role="button"], summary, label, input, select, textarea';

  window.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    ring.style.transform = `translate3d(${e.clientX}px, ${e.clientY}px, 0)`;
    root.classList.add('cursor-show');

    const overLink = !!(e.target.closest && e.target.closest(CLICKABLE));
    root.classList.toggle('cursor-link', overLink);

    // Inside the hero the lens takes over (unless WebGL is off)
    let inHero = false;
    if (hero && !root.classList.contains('no-gl')) {
      const r = hero.getBoundingClientRect();
      inHero = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    }
    root.classList.toggle('cursor-gl', inHero);
  }, { passive: true });

  document.documentElement.addEventListener('mouseleave', () => root.classList.remove('cursor-show'));
})();
