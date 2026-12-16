/* The film opening of Home and the projects hub (build/lib/partials/film.html). The film is a
   layer above the finished page, with white copies of the logo and the menu lines, and on the hub
   of the heading and the intro.
   The first scroll crops the layer to the first project image: its edge shows the green originals
   below. Three nested layers slide against each other, so only transform and opacity move.
   Without JS the layer stays hidden. */
(function filmOpening() {
  'use strict';

  const DIR = '/wp-content/uploads/2026/12/';
  // Seconds into the film, each just after a cut.
  const SHOTS = [9.5, 12.35, 16, 20.7, 57.05, 65.1, 67.9, 76.6, 104.25, 110.3, 119.1, 121.85,
    135.8, 138.8, 151.8, 157.65];
  const END = 162.5; // before the closing logo of the film
  const DURATION = 2300;
  const EASE = 'cubic-bezier(.62,.02,.2,1)';
  const ZOOM = 1.13; // keeps the small logo in the corner of the footage out of view
  const GAP = 18;
  const KEY = 'nellis-film-shot';

  const root = document.documentElement;
  const film = document.querySelector('.film');
  const part = (name) => film.querySelector(`.film__${name}`);
  const video = film.querySelector('video');
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const toTop = () => window.scrollTo({ top: 0, behavior: 'instant' });
  const events = {};
  let texts = null;
  let poses = [];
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
    return SHOTS[shot];
  }

  function startVideo() {
    const shot = pickShot();
    video.addEventListener('loadedmetadata', () => {
      video.currentTime = shot;
    }, { once: true });
    video.addEventListener('seeked', () => {
      video.classList.add('is-on');
      if (!still) video.play().catch(() => {});
    }, { once: true });
    video.addEventListener('timeupdate', () => {
      if (video.currentTime > END) video.currentTime = 0.05;
    });
    video.src = `${DIR}nellis-film-${root.clientWidth <= 900 ? 720 : 1080}.mp4`;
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

  function makeCopies() {
    part('burger').append(document.querySelector('.leftbar .burger svg').cloneNode(true));
    texts = [
      ...document.querySelectorAll('.projectsHub .categoryTitle, .projectsHub .categoryIntro'),
    ].map((page) => {
      const copy = page.cloneNode(true);
      copy.setAttribute('aria-hidden', 'true');
      part('arrow').before(copy);
      return { page, copy };
    });
  }

  /* The copies lie on their originals; the text then moves to the lower left of the film. */
  function layout() {
    if (state !== 'open') return;
    if (!texts) makeCopies();
    const logo = boxOf('.leftbar .logo img');
    const margin = Math.max(20, logo.left);
    put(part('logo'), logo);
    put(part('burger'), boxOf('.leftbar .burger svg'));
    part('arrow').style.right = `${margin}px`;
    // Up to 980 px the text is as wide as the window: it stays above the arrow.
    let bottom = film.clientHeight - (film.clientWidth <= 980 ? 128 : 48);
    poses = [...texts].reverse().map(({ page, copy }) => {
      const box = page.getBoundingClientRect();
      const pose = `translate(${margin - box.left}px, ${bottom - box.bottom}px)`;
      put(copy, box);
      copy.style.setProperty('transform', pose);
      bottom -= box.height + GAP;
      return pose;
    }).reverse();
  }

  /* The film lies exactly on the first project: free the scroll, fade into the project image. */
  function settle() {
    state = 'done';
    Object.entries(events).forEach(([name, fn]) => window.removeEventListener(name, fn));
    film.classList.add('is-done');
    // From 760 px Home scrolls in this panel: the film goes with it.
    const panel = document.querySelector('.centerProject');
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
    if (state !== 'open' || !texts) return;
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
    part('arrow').animate([{ opacity: 1 }, { opacity: 0 }], { duration: 250, fill: 'forwards' });
    video.animate([
      { transform: `scale(${ZOOM})` },
      { transform: `translate(${shift}px, ${frame.top}px) scale(${scale})` },
    ], move);
    part('tint').animate([
      { opacity: 1 }, { opacity: 1, offset: 0.55 }, { opacity: 0 },
    ], { duration: DURATION, fill: 'forwards' });
    texts.forEach(({ page, copy }, i) => {
      const path = [{ transform: poses[i] }, { transform: 'translate(0px, 0px)' }];
      copy.animate(path, move);
      page.animate(path, { duration: DURATION, easing: EASE });
    });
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
    resize: layout,
  });

  window.history.scrollRestoration = 'manual';
  root.classList.add('film-on', 'film-wait');
  film.hidden = false;
  startVideo();
  Object.entries(events).forEach(([name, fn]) => {
    window.addEventListener(name, fn, { passive: false });
  });
  part('arrow').addEventListener('click', go);
  part('burger').addEventListener('click', () => {
    document.querySelector('.leftbar .burger').click();
    go();
  });
  document.addEventListener('DOMContentLoaded', () => {
    layout();
    // The logo is lazy: its box is final after the load.
    document.querySelector('.leftbar .logo img').addEventListener('load', layout);
    document.fonts.ready.then(layout);
  });
  window.addEventListener('load', layout);
}());
