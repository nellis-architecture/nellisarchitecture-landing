/* The slides of Home: the "Explore by category" block and each project group. The track is a native
   scroller with scroll snap: a swipe works without this script. The script adds the arrows, the
   counter, the line markers and the move to the next slide. */
(function explore() {
  'use strict';

  function slides(block) {
    const DELAY = 4500;
    const track = block.querySelector('.explore__track');
    const items = [...track.children];
    const markers = [...block.querySelectorAll('.explore__marker')];
    const arrows = [...block.querySelectorAll('.explore__arrow')];
    const count = block.querySelector('.explore__count');
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let current = 0; // the slide that shows
    let target = 0; // the slide the track moves to: a second click counts from here
    let moving = false; // a click or the timer moves the track, not a swipe
    let over = false;
    let timer = null;

    function show(index) {
      current = index;
      count.textContent = `${index + 1} / ${items.length}`;
      items.forEach((item, i) => item.classList.toggle('is-active', i === index));
      markers.forEach((marker, i) => marker.setAttribute('aria-current', i === index));
      arrows.forEach((arrow) => arrow
        .setAttribute('aria-disabled', !items[index + Number(arrow.dataset.step)]));
    }

    function go(index) {
      target = (index + items.length) % items.length;
      moving = true;
      track.scrollTo({ left: target * track.clientWidth, behavior: still ? 'instant' : 'smooth' });
    }

    /* The mouse or the keyboard focus on the block holds the slide. An open group has no slides. */
    function tick() {
      if (over || track.scrollWidth <= track.clientWidth) return;
      if (!block.querySelector(':focus-visible')) go(target + 1);
    }

    function start() {
      clearInterval(timer);
      if (!still) timer = setInterval(tick, DELAY);
    }

    function sync() {
      if (!track.clientWidth) return;
      const position = track.scrollLeft / track.clientWidth;
      const index = Math.round(position);
      if (index !== current) show(index);
      if (!moving) target = index;
      else if (Math.abs(position - target) < 0.01) moving = false;
    }

    track.addEventListener('scroll', sync, { passive: true });
    /* A group that opens or closes, or a new window size, can move the track. */
    new ResizeObserver(() => {
      moving = false;
      sync();
    }).observe(track);
    ['pointerdown', 'wheel'].forEach((type) => track.addEventListener(type, () => {
      moving = false;
    }, { passive: true }));
    /* As the project slides: the arrows stop at the first and at the last slide. */
    arrows.forEach((arrow) => arrow.addEventListener('click', () => {
      const index = target + Number(arrow.dataset.step);
      if (items[index]) go(index);
    }));
    markers.forEach((marker, i) => marker.addEventListener('click', () => go(i)));
    ['pointerenter', 'pointerleave'].forEach((type) => block.addEventListener(type, (event) => {
      over = type === 'pointerenter' && event.pointerType === 'mouse';
      start();
    }));

    block.querySelectorAll('.explore__controls').forEach((el) => el.removeAttribute('hidden'));
    show(0);
    start();
  }

  document.querySelectorAll('.explore, .groups__group').forEach(slides);
}());
