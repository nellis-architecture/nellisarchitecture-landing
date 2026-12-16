/* The /projects/ hub list: show the first batch, "View more projects" adds one batch.
   At the page end the page slides up and shows the footer, as on Home.
   Without JS all items and the footer show. */
(function projectsList() {
  'use strict';

  const more = document.querySelector('.projectsMore');
  if (!more) return;
  const hub = document.querySelector('.projectsHub');
  const items = [...hub.querySelectorAll('.project__item')];
  const button = more.querySelector('.projectsMore__btn');
  const label = more.querySelector('.projectsMore__count');
  const total = items.length;
  const step = Number(more.dataset.step);
  let shown = Math.min(step, total);

  /* 20 px: the same distance as on Home. */
  function lift() {
    const end = window.scrollY + window.innerHeight + 20 >= document.documentElement.scrollHeight;
    hub.classList.toggle('is-end', end);
  }

  function update() {
    items.forEach((el, i) => el.toggleAttribute('hidden', i >= shown));
    label.textContent = shown < total
      ? `${shown} of ${total} projects` : `All ${total} projects shown`;
    button.hidden = shown >= total;
    lift();
  }

  more.hidden = false;
  hub.classList.add('is-ready');
  update();
  window.addEventListener('scroll', lift, { passive: true });
  window.addEventListener('resize', lift);
  /* Keyboard: from 1180 px the footer is fixed and shows only at the page end. */
  document.querySelector('#foot').addEventListener('focusin', () => {
    if (window.matchMedia('(min-width: 1180px)').matches) {
      window.scrollTo(0, document.documentElement.scrollHeight);
    }
  });

  button.addEventListener('click', () => {
    const from = shown;
    shown = Math.min(shown + step, total);
    update();
    items[from].querySelector('a').focus({ preventScroll: true });
  });
}());
