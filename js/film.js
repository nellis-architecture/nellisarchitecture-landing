/* The film opening of Home (build/lib/partials/film.html). The film is a layer above the finished
   page, with white copies of the logo and the menu lines.
   The first scroll crops the layer to the first project image: its edge shows the green originals
   below. Three nested layers slide against each other, so only transform and opacity move.
   Without JS the layer stays hidden. */
(function filmOpening() {
  'use strict';

  const DIR = '/wp-content/uploads/2026/12/';
  // Seconds into the film, each just after a cut. Still: nellis-film-shot-<n>.jpg, n from 1.
  const SHOTS = [9.5, 12.35, 16, 20.7, 57.05, 65.1, 67.9, 76.6, 104.25, 110.3, 119.1, 121.85,
    135.8, 138.8, 151.8, 157.65];
  const END = 162.5; // before the closing logo of the film
  const DURATION = 2300;
  const EASE = 'cubic-bezier(.62,.02,.2,1)';
  const ZOOM = 1.13; // keeps the small logo in the corner of the footage out of view
  const KEY = 'nellis-film-shot';

  const root = document.documentElement;
  const film = document.querySelector('.film');
  const part = (name) => film.querySelector(`.film__${name}`);
  const video = film.querySelector('video');
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const toTop = () => window.scrollTo({ top: 0, behavior: 'instant' });
  const events = {};
  let placed = false;
  let state = 'open';
  let touchY = null;

  function pickShot() {
    let last = null;
    try {
      last = localStorage.getItem(KEY);
    } catch { /* no storage: any shot */ }
    const next = SHOTS.map((s, i) => i).filter((i) => String(i) !== last);
    const shot = next[Math.floor(Math.random() * next.length)];
    try {
      localStorage.setItem(KEY, shot);
    } catch { /* no storage */ }
    return shot;
  }

  /* iOS loads a video only after play(). The Low Power Mode refuses play(): the still stays. */
  function startVideo(shot) {
    video.addEventListener('timeupdate', () => {
      if (!video.seeking && video.currentTime >= SHOTS[shot]) video.classList.add('is-on');
      if (video.currentTime > END) video.currentTime = 0.05;
    });
    video.src = `${DIR}nellis-film-${root.clientWidth <= 900 ? 720 : 1080}.mp4#t=${SHOTS[shot]}`;
    video.play().catch(() => {});
  }

  /* The still of the scene loads before the large film, which then fades in above it. It is a
     background: the image protection of the theme wraps each <img> and breaks its size. */
  function startScene() {
    const shot = pickShot();
    const picture = new Image();
    const next = () => {
      if (!still && state === 'open') startVideo(shot);
    };
    picture.addEventListener('load', () => {
      part('still').style.backgroundImage = `url("${picture.src}")`;
      part('still').classList.add('is-on');
      next();
    });
    picture.addEventListener('error', next);
    picture.fetchPriority = 'high';
    picture.src = `${DIR}nellis-film-shot-${shot + 1}.jpg`;
  }

  const boxOf = (selector) => document.querySelector(selector).getBoundingClientRect();

  /* The part of the first project image that shows: the card can crop it or be a little higher. */
  function frameBox() {
    const {
      left, top, right, width, bottom,
    } = boxOf('.centerProject .project__item');
    const end = Math.min(bottom, boxOf('.centerProject .project__item picture').bottom);
    return {
      left, top, right, width, bottom: end, height: end - top,
    };
  }

  function put(el, {
    left, top, width, height,
  }) {
    Object.entries({
      left, top, width, height,
    }).forEach(([name, value]) => {
      el.style.setProperty(name, `${value}px`);
    });
  }

  /* The copies lie on their originals. */
  function layout() {
    if (state !== 'open') return;
    placed = true;
    const logo = boxOf('.leftbar .logo img');
    put(part('logo'), logo);
    put(part('burger'), boxOf('.leftbar .burger svg'));
    const margin = `${Math.max(20, logo.left)}px`;
    part('arrow').style.right = margin;
    part('text').style.setProperty('--margin', margin);
  }

  /* The film lies exactly on the first project: free the scroll, fade into the project image. */
  function settle() {
    state = 'done';
    Object.entries(events).forEach(([name, fn]) => window.removeEventListener(name, fn));
    film.classList.add('is-done');
    // From 760 px Home scrolls in this panel: the film goes with it, and the keys scroll it.
    const panel = document.querySelector('.centerProject');
    const { activeElement } = document;
    panel.tabIndex = -1;
    if (!activeElement || activeElement === document.body || film.contains(activeElement)) {
      panel.focus({ preventScroll: true });
    }
    panel.addEventListener('scroll', () => {
      film.style.transform = `translateY(${-panel.scrollTop}px)`;
    });
    film.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: still ? 300 : 1000, easing: 'ease-in-out', fill: 'forwards',
    }).onfinish = () => {
      video.pause();
      video.removeAttribute('src');
      video.load();
      film.remove();
      root.classList.remove('film-on');
    };
  }

  function go() {
    if (state !== 'open' || !placed) return;
    toTop();
    layout();
    state = 'moving';
    root.classList.remove('film-wait');
    if (still) {
      settle();
      return;
    }
    const move = { duration: DURATION, easing: EASE, fill: 'forwards' };
    const width = film.clientWidth;
    const height = film.clientHeight;
    const frame = frameBox();
    const full = Math.max(height, frame.bottom);
    const right = width - frame.right;
    const under = full - frame.bottom;
    const shift = frame.left + (frame.width - width) / 2;
    const scale = ZOOM * Math.max(frame.width / width, frame.height / height);
    const slide = (name, x, y) => part(name).animate([
      { transform: 'translate(0px, 0px)' }, { transform: `translate(${x}px, ${y}px)` },
    ], move);

    film.style.height = `${full}px`;
    part('arrow').style.animation = 'none';
    ['arrow', 'text'].forEach((name) => part(name)
      .animate([{ opacity: 1 }, { opacity: 0 }], { duration: 250, fill: 'forwards' }));
    part('view').animate([
      { transform: `scale(${ZOOM})` },
      { transform: `translate(${shift}px, ${frame.top}px) scale(${scale})` },
    ], move);
    part('tint').animate([
      { opacity: 1 }, { opacity: 1, offset: 0.55 }, { opacity: 0 },
    ], { duration: DURATION, fill: 'forwards' });
    slide('a', frame.left, frame.top);
    slide('b', -frame.left - right, -frame.top - under);
    slide('c', right, under).onfinish = settle;
  }

  function onWheel(event) {
    if (event.ctrlKey) return;
    event.preventDefault();
    if (event.deltaY > 0) go();
  }

  function onTouchStart() {
    touchY = null;
  }

  function onTouchMove(event) {
    if (event.touches.length > 1) return;
    if (event.cancelable) event.preventDefault();
    const y = event.touches[0].clientY;
    if (touchY === null) touchY = y;
    if (touchY - y > 8) go();
  }

  function onKey(event) {
    if (!['ArrowDown', 'PageDown', 'End', ' '].includes(event.key)) return;
    if (event.target.closest('.consentBanner')) return;
    if (event.key === ' ' && film.contains(event.target)) return; // Space presses the button
    event.preventDefault();
    go();
  }

  function onScroll() {
    if (window.scrollY === 0) return;
    toTop();
    go();
  }

  function onFocus(event) {
    if (!event.target.closest('.film, .consentBanner')) go();
  }

  Object.assign(events, {
    wheel: onWheel,
    touchstart: onTouchStart,
    touchmove: onTouchMove,
    keydown: onKey,
    scroll: onScroll,
    focusin: onFocus,
    resize: () => placed && layout(),
  });

  window.history.scrollRestoration = 'manual';
  root.classList.add('film-on', 'film-wait');
  film.hidden = false;
  startScene();
  Object.entries(events).forEach(([name, fn]) => {
    window.addEventListener(name, fn, { passive: false });
  });
  part('arrow').addEventListener('click', go);
  part('burger').addEventListener('click', () => {
    document.querySelector('.leftbar .burger').click();
    go();
  });
  document.addEventListener('DOMContentLoaded', () => {
    part('burger').append(document.querySelector('.leftbar .burger svg').cloneNode(true));
    layout();
    // The logo is lazy: its box is final after the load.
    document.querySelector('.leftbar .logo img').addEventListener('load', layout);
    document.fonts.ready.then(layout);
  });
  window.addEventListener('load', layout);
}());
