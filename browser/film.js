const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  DESKTOP, MOBILE, visit, check,
} = require('./lib/page');

const HUB = '/projects/';
const PAGES = [['home', '/'], ['hub', HUB]];
const open = (viewport = DESKTOP, options = {}, where = HUB) => visit(where, viewport, {
  film: true, ...options,
});
const ready = (page) => page.waitForFunction(() => document.querySelector('.film__burger svg')
  && document.querySelector('.film video').classList.contains('is-on'));
/* The text of the hub is in its place, also when a test scrolls at once. */
const showText = (page) => page.evaluate(() => document.querySelectorAll('.film [class^=category]')
  .forEach((text) => text.getAnimations().forEach((a) => a.finish())));
const moving = (page) => page.evaluate(() => !document.documentElement.classList
  .contains('film-wait'));
const gone = (page) => page.waitForSelector('.film', { state: 'detached' });

/* The moment the film lies on the first project: the distance of each white copy from its
   original, and of the visible film from the image. */
const landing = async (page) => {
  await page.waitForSelector('.film.is-done', { state: 'attached' });
  return page.evaluate(() => {
    const box = (s) => document.querySelector(s).getBoundingClientRect();
    const off = (a, b) => Math.max(...['left', 'top', 'right', 'bottom']
      .map((side) => Math.abs(a[side] - b[side])));
    const [a, b] = [box('.film__a'), box('.film__b')];
    const seen = {
      left: Math.max(a.left, b.left),
      top: Math.max(a.top, b.top),
      right: Math.min(a.right, b.right),
      bottom: Math.min(a.bottom, b.bottom),
    };
    return {
      film: off(seen, {
        ...box('.centerProject .project__item').toJSON(),
        bottom: Math.min(...['', ' picture']
          .map((s) => box(`.centerProject .project__item${s}`).bottom)),
      }),
      ...Object.fromEntries([...document.querySelectorAll('.film [class^=category]')]
        .map((copy) => [copy.className, off(
          copy.getBoundingClientRect(),
          box(`.projectsHub .${copy.className}`),
        )])),
      logo: off(box('.film__logo'), box('.leftbar .logo img')),
      burger: off(box('.film__burger'), box('.leftbar .burger svg')),
    };
  });
};
const landed = async (page) => Object.entries(await landing(page))
  .forEach(([name, distance]) => assert.ok(distance < 1, `${name}: ${distance}px`));

const SIZES = [
  DESKTOP, MOBILE, { width: 900, height: 800 }, { width: 1000, height: 800 },
  { width: 1920, height: 953 },
];

PAGES.forEach(([label, where]) => {
  SIZES.forEach((viewport) => {
    test(`film: fills the window, then lands (${label}, ${viewport.width})`, async () => {
      const v = await open(viewport, {}, where);
      await check(v, `film-${label}-${viewport.width}`, async () => {
        const { page } = v;
        await ready(page);
        const film = await page.evaluate(() => {
          const { width, height } = document.querySelector('.film').getBoundingClientRect();
          return { width, height, playing: !document.querySelector('.film video').paused };
        });
        assert.deepEqual(film, { ...viewport, playing: true });
        await showText(page);
        await page.mouse.move(viewport.width / 2, viewport.height / 2);
        await page.mouse.wheel(0, 120);
        await landed(page);
        await gone(page);
        await page.mouse.wheel(0, 400);
        // Home scrolls in its panel from 760 px, else in the body.
        await page.waitForFunction(() => window.scrollY + document.body.scrollTop
          + document.querySelector('.centerProject').scrollTop > 300);
      });
    });
  });

  test(`film: lands on the first project after a resize (${label})`, async () => {
    const v = await open({ width: 1920, height: 953 }, {}, where);
    await check(v, `film-resize-${label}`, async () => {
      await ready(v.page);
      await v.page.setViewportSize({ width: 1280, height: 800 });
      await v.page.waitForTimeout(100);
      await showText(v.page);
      await v.page.keyboard.press('ArrowDown');
      await landed(v.page);
    });
  });
});

SIZES.forEach((viewport) => {
  test(`film: hub text as on the page, beside the arrow (${viewport.width})`, async () => {
    const v = await open(viewport);
    await check(v, `film-text-${viewport.width}`, async () => {
      await ready(v.page);
      await showText(v.page);
      const got = await v.page.evaluate(() => {
        const style = (s) => {
          const c = getComputedStyle(document.querySelector(s));
          return [c.fontSize, c.lineHeight, c.letterSpacing];
        };
        const [arrow, intro] = ['.film__arrow', '.film .categoryIntro']
          .map((s) => document.querySelector(s).getBoundingClientRect());
        return {
          beside: intro.bottom <= arrow.top || intro.right <= arrow.left,
          film: ['.film .categoryTitle', '.film .categoryIntro'].map(style),
          page: ['.projectsHub .categoryTitle', '.projectsHub .categoryIntro'].map(style),
        };
      });
      assert.ok(got.beside, 'the intro lies on the arrow');
      assert.deepEqual(got.film, got.page);
    });
  });
});

test('film: the film goes with the page during the fade (home)', async () => {
  const v = await open(DESKTOP, {}, '/');
  await check(v, 'film-home-fade', async () => {
    const { page } = v;
    await ready(page);
    await page.keyboard.press('ArrowDown');
    await landed(page);
    await page.evaluate(() => {
      document.querySelector('.film').getAnimations().forEach((fade) => fade.pause());
      document.querySelector('.centerProject').scrollTop = 200;
      return new Promise((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(resolve));
      });
    });
    const { film } = await landing(page);
    assert.ok(film < 1, `${film}px`);
  });
});

test('film: no text over the film on Home', async () => {
  const v = await open(DESKTOP, {}, '/');
  await check(v, 'film-home-text', async () => {
    await ready(v.page);
    assert.equal((await v.page.locator('.film').innerText()).trim(), '');
  });
});

test('film: Home with a remembered filter lands on its first project', async () => {
  const v = await open(DESKTOP, {}, '/');
  await check(v, 'film-home-filter', async () => {
    const { page } = v;
    const first = () => page.evaluate(() => document.querySelector('.center .project__link')
      .getAttribute('href'));
    await ready(page);
    const all = await first();
    await page.mouse.wheel(0, 120);
    await gone(page);
    await page.locator('.nav__project_item a:visible', { hasText: 'master planning' }).click();
    await page.waitForFunction((href) => document.querySelector('.center .project__link')
      .getAttribute('href') !== href, all);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await ready(page);
    await page.waitForFunction((href) => document.querySelector('.center .project__link')
      .getAttribute('href') !== href, all);
    await page.keyboard.press('ArrowDown');
    await landed(page);
  });
});

const WAYS = {
  'Page Down': (page) => page.keyboard.press('PageDown'),
  Space: (page) => page.keyboard.press(' '),
  'the arrow': (page) => page.click('.film__arrow'),
  // The first Tab goes to the arrow of the film, the next one into the page.
  Tab: async (page) => {
    await page.keyboard.press('Tab');
    assert.ok(await page.evaluate(() => document.activeElement.matches('.film__arrow')));
    assert.equal(await moving(page), false);
    await page.keyboard.press('Tab');
  },
  touch: (page) => page.evaluate(() => {
    const send = (type, y) => {
      const touch = new Touch({
        identifier: 1, target: document.body, clientX: 9, clientY: y,
      });
      document.body.dispatchEvent(new TouchEvent(type, {
        bubbles: true, cancelable: true, touches: [touch],
      }));
    };
    send('touchstart', 500);
    send('touchmove', 500);
    send('touchmove', 480);
  }),
};

Object.entries(WAYS).forEach(([name, start]) => {
  test(`film: ${name} starts the move`, async () => {
    const v = await open();
    await check(v, `film-way-${name.replace(/\W/g, '-')}`, async () => {
      await ready(v.page);
      assert.equal(await moving(v.page), false);
      await start(v.page);
      assert.equal(await moving(v.page), true);
      await gone(v.page);
    });
  });
});

PAGES.forEach(([label, where]) => {
  test(`film: the menu lines open the menu, then the real button works (${label})`, async () => {
    const v = await open(DESKTOP, {}, where);
    await check(v, `film-menu-${label}`, async () => {
      const { page } = v;
      const isOpen = () => page.evaluate(() => document.querySelector('.nav__items')
        .classList.contains('navOpened'));
      await ready(page);
      await page.click('.film__burger');
      assert.equal(await isOpen(), true);
      await gone(page);
      await page.click('.leftbar .burger');
      assert.equal(await isOpen(), false);
      await page.click('.leftbar .burger');
      assert.equal(await isOpen(), true);
    });
  });

  test(`film: the sidebar waits for the move, then shows (${label})`, async () => {
    const v = await open(DESKTOP, {}, where);
    await check(v, `film-sidebar-${label}`, async () => {
      const side = () => v.page.evaluate(() => ['.leftbar .leftbar__projects', '.leftbar__bottom']
        .map((s) => getComputedStyle(document.querySelector(s)).opacity)
        .concat(getComputedStyle(document.querySelector('.leftbar__container')).borderRightColor));
      await ready(v.page);
      assert.deepEqual(await side(), ['0', '0', 'rgba(0, 0, 0, 0)']);
      await v.page.mouse.wheel(0, 120);
      await gone(v.page);
      assert.deepEqual(await side(), ['1', '1', 'rgb(227, 199, 141)']);
    });
  });
});

test('film: never the same shot two times in a row', async () => {
  const v = await open();
  await check(v, 'film-shots', async () => {
    const shot = () => v.page.evaluate(() => localStorage.getItem('nellis-film-shot'));
    const seen = [await shot()];
    for (let i = 0; i < 8; i += 1) {
      // eslint-disable-next-line no-await-in-loop
      await v.page.reload({ waitUntil: 'domcontentloaded' });
      // eslint-disable-next-line no-await-in-loop
      seen.push(await shot());
    }
    seen.slice(1).forEach((value, i) => assert.notEqual(value, seen[i]));
  });
});

test('film: the cookie banner works with the keyboard', async () => {
  const v = await open(DESKTOP, { timezoneId: 'Europe/Berlin' });
  await check(v, 'film-consent', async () => {
    await ready(v.page);
    await v.page.focus('.consentBanner button[data-consent="denied"]');
    await v.page.keyboard.press(' ');
    assert.equal(await v.page.locator('.consentBanner').isVisible(), false);
    assert.equal(await moving(v.page), false);
  });
});

test('film: reduced motion shows a still image, then a fade', async () => {
  const v = await open(DESKTOP, { reducedMotion: 'reduce' });
  await check(v, 'film-still', async () => {
    await ready(v.page);
    assert.ok(await v.page.evaluate(() => document.querySelector('.film video').paused));
    await v.page.mouse.wheel(0, 120);
    await v.page.waitForSelector('.film', { state: 'detached', timeout: 1500 });
  });
});

test('film: stays hidden without JS', async () => {
  const v = await open(DESKTOP, { javaScriptEnabled: false });
  await check(v, 'film-no-js', async () => {
    assert.equal(await v.page.locator('.film').isVisible(), false);
    assert.equal(await v.page.locator('.hubTypes').isVisible(), true);
  });
});
