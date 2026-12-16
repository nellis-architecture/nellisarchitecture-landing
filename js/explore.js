/* The "Explore by category" slides of the projects hub. The track is a native scroller with
   scroll snap: a swipe works without this script. The script adds the arrows, the counter, the
   line markers and the move to the next slide. */
(function explore() {
  'use strict';

  const DELAY = 4500;
  const block = document.querySelector('.explore');
  if (!block) return;
  const track = block.querySelector('.explore__track');
  const slides = [...track.children];
  const markers = [...block.querySelectorAll('.explore__marker')];
  const count = block.querySelector('.explore__count');
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let current = 0; // the slide that shows
  let target = 0; // the slide the track moves to: a second click counts from here
  let over = false;
  let timer = null;

  function show(index) {
    current = index;
    count.textContent = `${index + 1} / ${slides.length}`;
    slides.forEach((slide, i) => slide.classList.toggle('is-active', i === index));
    markers.forEach((marker, i) => marker.setAttribute('aria-current', i === index));
  }

  function go(index) {
    target = (index + slides.length) % slides.length;
    track.scrollTo({ left: target * track.clientWidth, behavior: still ? 'instant' : 'smooth' });
  }

  /* The mouse or the keyboard focus on the block holds the slide. */
  function tick() {
    if (!over && !block.querySelector(':focus-visible')) go(target + 1);
  }

  function start() {
    clearInterval(timer);
    if (!still) timer = setInterval(tick, DELAY);
  }

  track.addEventListener('scroll', () => {
    const position = track.scrollLeft / track.clientWidth;
    const index = Math.round(position);
    if (index !== current) show(index);
    if (Math.abs(position - index) < 0.01) target = index; // at rest, also after a swipe
  }, { passive: true });
  block.querySelectorAll('.explore__arrow').forEach((arrow) => {
    arrow.addEventListener('click', () => go(target + Number(arrow.dataset.step)));
  });
  markers.forEach((marker, i) => marker.addEventListener('click', () => go(i)));
  ['pointerenter', 'pointerleave'].forEach((type) => block.addEventListener(type, (event) => {
    over = type === 'pointerenter' && event.pointerType === 'mouse';
    start();
  }));

  block.querySelectorAll('.explore__controls').forEach((el) => el.removeAttribute('hidden'));
  show(0);
  start();
}());
