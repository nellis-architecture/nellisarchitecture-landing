/* The project groups of Home. A closed group shows its projects as slides (js/explore.js). A click
   opens the group in place: its projects are links, the other groups move to the side. */
(function projectGroups() {
  'use strict';

  const block = document.querySelector('.groups');
  if (!block) return;
  const groups = [...block.querySelectorAll('.groups__group')];
  const heads = [...block.querySelectorAll('.groups__head')];
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let open = null;

  function apply() {
    block.classList.toggle('is-open', Boolean(open));
    groups.forEach((group) => {
      group.classList.toggle('is-open', group === open);
      group.querySelector('.groups__btn').setAttribute('aria-expanded', group === open);
      const list = group.querySelector('.groups__list');
      list.setAttribute('aria-hidden', group !== open);
      list.setAttribute('tabindex', -1); // a scroller without links is a Tab stop in Chrome
      group.querySelectorAll('.groups__item a').forEach((a) => {
        a.setAttribute('tabindex', group === open ? 0 : -1);
      });
    });
  }

  function toggle(group) {
    const from = heads.map((el) => el.getBoundingClientRect());
    open = group === open ? null : group;
    apply();
    /* On a phone the group above can close: the title must not go out of the window. */
    if (group.getBoundingClientRect().top < 82) {
      group.scrollIntoView({ block: 'start', behavior: 'instant' });
    }
    // The page script lifts the page at the end of the panel: the end moved now.
    document.querySelector('.centerProject').dispatchEvent(new Event('scroll'));
    if (still) return;
    heads.forEach((el, i) => {
      el.getAnimations().forEach((animation) => animation.cancel());
      const to = el.getBoundingClientRect();
      const move = `translate(${from[i].left - to.left}px, ${from[i].top - to.top}px)`;
      el.animate([{ transform: move, opacity: 0.6 }, { transform: 'none', opacity: 1 }], {
        duration: 700, easing: 'cubic-bezier(.22, .61, .36, 1)',
      });
    });
  }

  /* A click on any part of a closed group opens it, except the arrows and the lines. The title
     closes an open group. */
  groups.forEach((group) => group.addEventListener('click', (event) => {
    const on = (part) => event.target.closest(part);
    if (group === open ? !on('.groups__btn') : on('.groups__foot')) return;
    event.preventDefault();
    toggle(group);
  }));

  apply();
}());
