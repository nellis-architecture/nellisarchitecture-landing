const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  DESKTOP, MOBILE, visit, check,
} = require('./lib/page');

const open = (viewport = DESKTOP, options = {}) => visit('/', viewport, {
  film: true, ...options,
});
const ready = (page) => page.waitForFunction(() => document.querySelector('.film__burger svg')
  && document.querySelector('.film video').classList.contains('is-on'));
const moving = (page) => page.evaluate(() => !document.documentElement.classList
  .contains('film-wait'));
const gone = (page) => page.waitForSelector('.film', { state: 'detached' });

/* The moment the film lies on the first project: the distance of each white copy from its
   original, and of the visible film from the image. One call: the film fades out after it. */
const landing = async (page) => {
  const done = await page.waitForFunction(() => {
    if (!document.querySelector('.film.is-done')) return null;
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
      logo: off(box('.film__logo'), box('.leftbar .logo img')),
      burger: off(box('.film__burger'), box('.leftbar .burger svg')),
    };
  });
  return done.jsonValue();
};
const landed = async (page) => Object.entries(await landing(page))
  .forEach(([name, distance]) => assert.ok(distance < 1, `${name}: ${distance}px`));

const SIZES = [
  DESKTOP, MOBILE, { width: 900, height: 800 }, { width: 1000, height: 800 },
  { width: 1920, height: 953 },
];

SIZES.forEach((viewport) => {
  test(`film: fills the window, then lands (${viewport.width})`, async () => {
    const v = await open(viewport);
    await check(v, `film-${viewport.width}`, async () => {
      const { page } = v;
      await ready(page);
      const film = await page.evaluate(() => {
        const { width, height } = document.querySelector('.film').getBoundingClientRect();
        return { width, height, playing: !document.querySelector('.film video').paused };
      });
      assert.deepEqual(film, { ...viewport, playing: true });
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

test('film: lands on the first project after a resize', async () => {
  const v = await open({ width: 1920, height: 953 });
  await check(v, 'film-resize', async () => {
    await ready(v.page);
    await v.page.setViewportSize({ width: 1280, height: 800 });
    await v.page.waitForTimeout(100);
    await v.page.keyboard.press('ArrowDown');
    await landed(v.page);
  });
});

test('film: the film goes with the page during the fade', async () => {
  const v = await open();
  await check(v, 'film-fade', async () => {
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

test('film: after the film the keys scroll the project grid', async () => {
  const v = await open();
  await check(v, 'film-keys', async () => {
    const { page } = v;
    await ready(page);
    await page.keyboard.press('ArrowDown');
    await gone(page);
    await page.keyboard.press('PageDown');
    await page.keyboard.press('ArrowDown');
    await page.waitForFunction(() => document.querySelector('.centerProject').scrollTop > 300);
    const outline = await page.evaluate(() => getComputedStyle(document.activeElement)
      .outlineStyle);
    assert.equal(outline, 'none');
  });
});

const TEXT = ['fontFamily', 'fontSize', 'fontWeight', 'lineHeight', 'letterSpacing',
  'textTransform'];
const styles = (page, selectors) => page.evaluate(({ list, names }) => list.map((s) => {
  const el = document.querySelector(s);
  return [el.textContent, ...names.map((name) => getComputedStyle(el)[name])];
}), { list: selectors, names: TEXT });

[...SIZES, { width: 320, height: 568 }, { width: 844, height: 390 }].forEach((viewport) => {
  test(`film: the Projects text, clear of the menu and the arrow (${viewport.width})`, async () => {
    const v = await open(viewport);
    await check(v, `film-text-${viewport.width}`, async () => {
      const { page } = v;
      await ready(page);
      const clear = await page.evaluate(() => {
        document.querySelectorAll('.film__text p')
          .forEach((p) => p.getAnimations().forEach((a) => a.finish()));
        const [title, intro, logo, burger, arrow] = ['title', 'intro', 'logo', 'burger', 'arrow']
          .map((name) => document.querySelector(`.film__${name}`).getBoundingClientRect());
        return title.top > Math.max(logo.bottom, burger.bottom) && title.bottom <= intro.top
          && intro.right <= window.innerWidth
          && (intro.bottom <= arrow.top || intro.right <= arrow.left);
      });
      assert.ok(clear);
      const film = await styles(page, ['.film__title', '.film__intro']);
      await page.mouse.wheel(0, 120);
      await page.waitForTimeout(400);
      assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.film__text'))
        .opacity), '0');
      // The text stays above the first project, and goes on with its look of the projects hub.
      await gone(page);
      assert.deepEqual(film, await styles(page, ['.homeIntro__title', '.homeIntro__text']));
      const [title, intro, item, logo] = await page.evaluate(() => ['.homeIntro__title',
        '.homeIntro__text', '.centerProject .project__item', '.leftbar .logo img']
        .map((s) => document.querySelector(s).getBoundingClientRect().toJSON()));
      assert.ok(title.left >= logo.right || title.top >= logo.bottom, 'clear of the logo');
      assert.ok(title.top > 0 && title.bottom <= intro.top && intro.bottom + 20 <= item.top);
      // The gap of the projects hub. Below 1180 px the filter list is in it.
      if (viewport.width >= 1180) assert.ok(Math.abs(item.top - intro.bottom - 70) < 1);
      const look = () => page.evaluate((list) => list.map((s) => {
        const { left, width, height } = document.querySelector(s).getBoundingClientRect();
        return [left, width, height, getComputedStyle(document.querySelector(s)).color];
      }), page.url().includes('/projects/') ? ['.categoryTitle', '.categoryIntro']
        : ['.homeIntro__title', '.homeIntro__text']);
      const home = await look();
      await page.goto(new URL('/projects/', page.url()).href);
      assert.deepEqual(film, await styles(page, ['.categoryTitle', '.categoryIntro']));
      (await look()).forEach((box, i) => {
        assert.equal(box.pop(), home[i].pop());
        box.forEach((size, j) => {
          assert.ok(Math.abs(size - home[i][j]) <= 2, `${home[i]} / ${box}`);
        });
      });
    });
  });
});

test('film: Home with a remembered filter lands on its first project', async () => {
  const v = await open();
  await check(v, 'film-filter', async () => {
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
    assert.equal(await page.locator('.homeIntro').isVisible(), true);
    assert.equal(await page.locator('.howCategoryActive:visible').count(), 0);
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

test('film: the menu lines open the menu, then the real button works', async () => {
  const v = await open();
  await check(v, 'film-menu', async () => {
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

test('film: the sidebar waits for the move, then shows', async () => {
  const v = await open();
  await check(v, 'film-sidebar', async () => {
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
    await v.page.waitForSelector('.film__still.is-on');
    assert.equal(await v.page.evaluate(() => document.querySelector('.film video').src), '');
    await v.page.mouse.wheel(0, 120);
    await v.page.waitForSelector('.film', { state: 'detached', timeout: 1500 });
  });
});

test('film: the still shows and the move lands when the film does not load', async () => {
  const v = await open(MOBILE);
  await check(v, 'film-blocked', async () => {
    const { page } = v;
    await page.route('**/*.mp4', () => {}); // no answer, as on a slow phone
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.film__still.is-on');
    await page.waitForLoadState();
    const still = await page.evaluate(() => {
      const { width, height } = document.querySelector('.film__still').getBoundingClientRect();
      return { width, height };
    });
    assert.ok(still.width >= MOBILE.width && still.height >= MOBILE.height, 'fills the window');
    assert.equal(await page.locator('.film video.is-on').count(), 0);
    await page.keyboard.press('ArrowDown');
    await landed(page);
    await gone(page);
  });
});

test('film: stays hidden without JS', async () => {
  const v = await open(DESKTOP, { javaScriptEnabled: false });
  await check(v, 'film-no-js', async () => {
    assert.equal(await v.page.locator('.film').isVisible(), false);
    assert.equal(await v.page.locator('.leftbar .leftbar__projects').isVisible(), true);
  });
});
