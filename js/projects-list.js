/* The end of the /projects/ hub: the page slides up and shows the footer, as on Home.
   Without JS the footer shows below the list. */
(function projectsList() {
  'use strict';

  const hub = document.querySelector('.projectsHub');

  /* 20 px: the same distance as on Home. */
  function lift() {
    const end = window.scrollY + window.innerHeight + 20 >= document.documentElement.scrollHeight;
    hub.classList.toggle('is-end', end);
  }

  hub.classList.add('is-ready');
  lift();
  window.addEventListener('scroll', lift, { passive: true });
  window.addEventListener('resize', lift);
  /* Keyboard: from 1180 px the footer is fixed and shows only at the page end. */
  document.querySelector('#foot').addEventListener('focusin', () => {
    if (window.matchMedia('(min-width: 1180px)').matches) {
      window.scrollTo(0, document.documentElement.scrollHeight);
    }
  });
}());
