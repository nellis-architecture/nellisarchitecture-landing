const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  DESKTOP, MOBILE, visit, check,
} = require('./lib/page');

const LINKS = ['/projects/architecture/', '/projects/interior-design/', '/projects/landscape/',
  '/projects/master-planning/', '/studio/'];
const open = async (viewport = DESKTOP, options = {}) => {
  const v = await visit('/', viewport, options);
  await v.page.mouse.move(1, 1);
  await v.page.locator('.explore').scrollIntoViewIfNeeded();
  return v;
};
const next = (page) => page.locator('.explore .explore__arrow').nth(1);
/* The slide in the track, the counter and the marker name the same slide. */
const shows = (page, n) => page.waitForFunction((i) => {
  const track = document.querySelector('.explore .explore__track');
  const marker = document.querySelector('.explore .explore__marker[aria-current="true"]');
  return Math.abs(track.scrollLeft - i * track.clientWidth) < 2
    && document.querySelector('.explore .explore__count').textContent === `${i + 1} / 5`
    && [...document.querySelectorAll('.explore .explore__marker')].indexOf(marker) === i;
}, n - 1);
/* Now, without a wait: the slides go round and come back. */
const count = (page) => page.locator('.explore .explore__count').textContent();

[DESKTOP, { width: 1920, height: 953 }, { width: 1000, height: 800 }, MOBILE,
  { width: 320, height: 568 }, { width: 844, height: 390 }].forEach((viewport) => {
  test(`explore: 5 slides as wide as the page, the text fits (${viewport.width})`, async () => {
    const v = await open(viewport);
    await check(v, `explore-size-${viewport.width}`, async () => {
      const got = await v.page.evaluate(() => {
        const box = (el) => el.getBoundingClientRect();
        const block = box(document.querySelector('.explore'));
        const panel = document.querySelector('.centerProject').getBoundingClientRect();
        return {
          left: Math.round(block.left),
          right: Math.round(block.right),
          panel: [panel.left, panel.right].map(Math.round),
          links: [...document.querySelectorAll('.explore .explore__slide')].map((a) => a.pathname),
          fit: [...document.querySelectorAll('.explore .explore__slide')].every((a) => {
            const text = box(a.querySelector('.explore .explore__text'));
            return text.top > box(a).top && text.width < box(a).width
              && Math.abs(box(a).width - block.width) < 1;
          }),
        };
      });
      assert.deepEqual([got.left, got.right], got.panel);
      assert.deepEqual(got.links, LINKS);
      assert.ok(got.fit);
    });
  });
});

test('explore: the arrows stop at the ends, two quick clicks move two slides', async () => {
  const v = await open();
  await check(v, 'explore-arrows', async () => {
    const { page } = v;
    const off = () => page.evaluate(() => [...document.querySelectorAll('.explore .explore__arrow')]
      .map((el) => [el.getAttribute('aria-disabled'),
        getComputedStyle(el.querySelector('svg')).opacity].join(' ')));
    await shows(page, 1);
    assert.deepEqual(await off(), ['true 0.4', 'false 1']);
    await page.locator('.explore .explore__arrow').first().click({ force: true });
    await page.waitForTimeout(600);
    await shows(page, 1);
    await next(page).click();
    await page.waitForTimeout(100);
    await next(page).click();
    await shows(page, 3);
    assert.deepEqual(await off(), ['false 1', 'false 1']);
    await page.locator('.explore .explore__marker').nth(4).click();
    await shows(page, 5);
    assert.deepEqual(await off(), ['false 1', 'true 0.4']);
    await next(page).click({ force: true });
    await page.waitForTimeout(600);
    assert.equal(await count(page), '5 / 5');
    await page.locator('.explore .explore__arrow').first().click();
    await shows(page, 4);
  });
});

test('explore: a swipe moves the counter and the marker', async () => {
  const v = await open(MOBILE);
  await check(v, 'explore-swipe', async () => {
    await v.page.evaluate(() => {
      const track = document.querySelector('.explore .explore__track');
      track.scrollTo({ left: track.clientWidth, behavior: 'instant' });
    });
    await shows(v.page, 2);
  });
});

test('explore: moves on each 4.5 s, the image zooms slowly', async () => {
  const v = await open();
  await check(v, 'explore-auto', async () => {
    await shows(v.page, 2);
    assert.match(await v.page.evaluate(() => getComputedStyle(document
      .querySelector('.explore .explore__slide.is-active img')).transition), /transform 6s/);
    await shows(v.page, 3);
  });
});

const HOLDS = {
  'the mouse': async (page) => {
    await next(page).click();
    await page.locator('.explore .explore__label').first().click();
  },
  'the keyboard focus': async (page) => {
    await page.locator('.groups .explore__arrow').last().focus();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await page.locator('.explore .explore__label').first().hover();
    await page.mouse.move(1, 1);
  },
};

Object.entries(HOLDS).forEach(([name, hold]) => {
  test(`explore: ${name} holds the slide`, async () => {
    const v = await open();
    await check(v, `explore-hold-${name.replace(/\W/g, '-')}`, async () => {
      await hold(v.page);
      await shows(v.page, 2);
      await v.page.waitForTimeout(5500);
      assert.equal(await count(v.page), '2 / 5');
    });
  });
});

test('explore: reduced motion has no auto move', async () => {
  const v = await open(DESKTOP, { reducedMotion: 'reduce' });
  await check(v, 'explore-still', async () => {
    await v.page.waitForTimeout(5500);
    assert.equal(await count(v.page), '1 / 5');
    await next(v.page).click();
    await shows(v.page, 2);
  });
});

test('explore: without JS the slides show, the controls do not', async () => {
  const v = await visit('/', DESKTOP, { javaScriptEnabled: false });
  await check(v, 'explore-no-js', async () => {
    assert.equal(await v.page.locator('.explore .explore__slide').count(), 5);
    assert.equal(await v.page.locator('.explore .explore__arrow').first().isVisible(), false);
    assert.equal(await v.page.locator('.explore .explore__cta').isVisible(), true);
  });
});
