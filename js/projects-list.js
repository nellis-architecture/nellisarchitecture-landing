/* The /projects/ hub list: show the first batch, "View more projects" adds one batch,
   each item rises and fades in when it enters the window. Without JS all items show. */
(function projectsList() {
  'use strict';

  const list = document.querySelector('.projectsList');
  if (!list) return;
  const items = [...list.querySelectorAll('.projectsList__item')];
  const more = document.querySelector('.projectsMore');
  const button = more.querySelector('.projectsMore__btn');
  const label = more.querySelector('.projectsMore__count');
  const total = items.length;
  const step = items.filter((el) => !el.classList.contains('projectsList__item--more')).length;
  let shown = Math.min(step, total);

  const reveal = (el) => el.classList.add('is-in');
  const io = window.IntersectionObserver && new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      reveal(entry.target);
      io.unobserve(entry.target);
    });
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });

  function show(from, to) {
    items.slice(from, to).forEach((el, i) => {
      el.classList.add('is-shown');
      el.style.setProperty('--delay', `${Math.min(i, 5) * 90}ms`);
      if (io && el !== items[0]) io.observe(el);
      else reveal(el);
    });
  }

  function update() {
    label.textContent = shown < total
      ? `${shown} of ${total} projects` : `All ${total} projects shown`;
    button.hidden = shown >= total;
  }

  list.classList.add('is-ready');
  show(0, shown);
  more.hidden = false;
  update();

  button.addEventListener('click', () => {
    const from = shown;
    shown = Math.min(shown + step, total);
    show(from, shown);
    update();
    items[from].querySelector('a').focus({ preventScroll: true });
  });
}());
