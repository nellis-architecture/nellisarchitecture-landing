/* The "View more projects" button of Home: show the first projects of the list, each click adds
   the same number. A filtered list shows all its projects, without the button.
   Without JS all projects show. */
(function viewMore() {
  'use strict';

  const STEP = 12;
  const more = document.querySelector('.projectsMore');
  if (!more) return;
  const grid = document.querySelector('.projectGrid');
  const button = more.querySelector('.projectsMore__btn');
  const label = more.querySelector('.projectsMore__count');
  const full = grid.querySelectorAll('.project__item').length;
  let items = [];
  let shown = 0;

  function show(count) {
    const total = items.length;
    shown = Math.min(count, total);
    items.forEach((el, i) => el.toggleAttribute('hidden', i >= shown));
    label.textContent = shown < total
      ? `${shown} of ${total} projects` : `All ${total} projects shown`;
    button.hidden = shown >= total;
  }

  function start() {
    items = [...grid.querySelectorAll('.project__item')];
    more.hidden = items.length < full;
    show(more.hidden ? full : STEP);
  }

  button.addEventListener('click', () => {
    const from = shown;
    show(shown + STEP);
    items[from].querySelector('a').focus({ preventScroll: true });
    // The page script lifts the page at the end of the panel: the end is lower now.
    document.querySelector('.centerProject').dispatchEvent(new Event('scroll'));
  });

  start();
  new MutationObserver(start).observe(grid, { childList: true });
}());
