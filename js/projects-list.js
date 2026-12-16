/* The /projects/ hub list: show the first batch, "View more projects" adds one batch.
   Without JS all items show. */
(function projectsList() {
  'use strict';

  const more = document.querySelector('.projectsMore');
  if (!more) return;
  const items = [...document.querySelectorAll('.projectsHub .project__item')];
  const button = more.querySelector('.projectsMore__btn');
  const label = more.querySelector('.projectsMore__count');
  const total = items.length;
  const step = Number(more.dataset.step);
  let shown = Math.min(step, total);

  function update() {
    items.forEach((el, i) => el.toggleAttribute('hidden', i >= shown));
    label.textContent = shown < total
      ? `${shown} of ${total} projects` : `All ${total} projects shown`;
    button.hidden = shown >= total;
    /* The back to top arrow reads the page height again on resize. */
    window.dispatchEvent(new Event('resize'));
  }

  more.hidden = false;
  update();

  button.addEventListener('click', () => {
    const from = shown;
    shown = Math.min(shown + step, total);
    update();
    items[from].querySelector('a').focus({ preventScroll: true });
  });
}());
