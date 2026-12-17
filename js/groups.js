/* The project groups of Home. A closed group shows its projects one after another. A click opens
   the group in place: its projects are links, the other groups move to the side.
   Without JS all projects show as links. */
(function projectGroups() {
  'use strict';

  const DELAY = 6000;
  const block = document.querySelector('.groups');
  if (!block) return;
  const groups = [...block.querySelectorAll('.groups__group')];
  const heads = [...block.querySelectorAll('.groups__head')];
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let open = null;
  let over = false;
  let turn = 0;

  function apply() {
    block.classList.toggle('is-open', Boolean(open));
    groups.forEach((group) => {
      group.classList.toggle('is-open', group === open);
      group.querySelector('.groups__btn').setAttribute('aria-expanded', group === open);
      group.querySelector('.groups__list').toggleAttribute('inert', group !== open);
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

  /* The mouse or the keyboard focus on the block holds the projects. */
  function tick() {
    if (open || over || block.querySelector(':focus-visible')) return;
    turn += 1;
    groups.forEach((group) => {
      const items = [...group.querySelectorAll('.groups__item')];
      items.forEach((item, i) => item.classList.toggle('is-active', i === turn % items.length));
    });
  }

  groups.forEach((group) => group.querySelector('.groups__btn')
    .addEventListener('click', () => toggle(group)));
  ['pointerenter', 'pointerleave'].forEach((type) => block.addEventListener(type, (event) => {
    over = type === 'pointerenter' && event.pointerType === 'mouse';
  }));

  apply();
  if (!still) setInterval(tick, DELAY);
}());
