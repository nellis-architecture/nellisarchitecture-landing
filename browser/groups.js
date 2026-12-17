const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  DESKTOP, MOBILE, visit, check,
} = require('./lib/page');

const SIZES = [4, 2, 6, 6];
const open = async (viewport = DESKTOP, options = {}) => {
  const v = await visit('/', viewport, options);
  await v.page.mouse.move(1, 1);
  await v.page.locator('.groups').scrollIntoViewIfNeeded();
  return v;
};
const button = (page, n) => page.locator('.groups__btn').nth(n);
/* The number of the project that shows in each group, with its counter. */
const counters = (page) => page.evaluate(() => [...document.querySelectorAll('.groups__group')]
  .map((group) => [...group.querySelectorAll('.groups__item')]
    .filter((el) => getComputedStyle(el).visibility === 'visible')
    .map((el) => el.querySelector('.groups__count').textContent).join()));
const at = (n) => SIZES.map((size) => `${(n % size) + 1} / ${size}`);
const state = (page) => page.evaluate(() => {
  const groups = [...document.querySelectorAll('.groups__group')];
  const box = (el) => el.getBoundingClientRect();
  return {
    expanded: groups.map((g) => g.querySelector('button').getAttribute('aria-expanded')),
    links: groups.map((g) => [...g.querySelectorAll('a')]
      .filter((a) => a.offsetParent && !a.closest('[inert]')).length),
    lefts: groups.map((g) => Math.round(box(g).left - box(g.parentElement).left)),
    overflow: document.querySelector('.centerProject').scrollWidth
      - document.querySelector('.centerProject').clientWidth,
  };
});
const CLOSED = ['false', 'false', 'false', 'false'];

[DESKTOP, { width: 1920, height: 953 }, { width: 1180, height: 800 }, { width: 1000, height: 800 },
  MOBILE, { width: 320, height: 568 }].forEach((viewport) => {
  test(`groups: 4 groups as wide as the grid, the images in line (${viewport.width})`, async () => {
    const v = await open(viewport);
    await check(v, `groups-size-${viewport.width}`, async () => {
      const got = await v.page.evaluate(() => {
        const box = (el) => el.getBoundingClientRect();
        const sides = (el) => [box(el).left, box(el).right].map(Math.round);
        const rows = {};
        document.querySelectorAll('.groups__group').forEach((g) => {
          const top = Math.round(box(g).top);
          rows[top] = [...rows[top] || [], Math.round(box(g.querySelector('.is-active')).top)];
        });
        return {
          block: sides(document.querySelector('.groups')),
          grid: sides(document.querySelector('.project__item')),
          rows: Object.values(rows),
        };
      });
      assert.deepEqual(got.block, got.grid);
      got.rows.forEach((tops) => assert.equal(new Set(tops).size, 1, JSON.stringify(got.rows)));
      const s = await state(v.page);
      assert.deepEqual([s.links, s.overflow], [[0, 0, 0, 0], 0]);
    });
  });
});

test('groups: the next project each 6 s, the mouse holds it', async () => {
  const v = await open();
  await check(v, 'groups-auto', async () => {
    const { page } = v;
    const start = await counters(page);
    const first = [0, 1].find((n) => at(n).join() === start.join());
    assert.notEqual(first, undefined, start.join());
    await page.waitForFunction((old) => document
      .querySelector('.groups__item.is-active .groups__count').textContent !== old, start[0]);
    await page.waitForTimeout(1200);
    assert.deepEqual(await counters(page), at(first + 1));
    await button(page, 0).hover();
    await page.waitForTimeout(7000);
    assert.deepEqual(await counters(page), at(first + 1));
  });
});

test('groups: a click opens in place, another group takes its place, a click closes', async () => {
  const v = await open();
  await check(v, 'groups-open', async () => {
    const { page } = v;
    await page.locator('.groups__group').nth(2).click({ position: { x: 60, y: 300 } });
    await page.waitForTimeout(1800);
    let s = await state(page);
    assert.deepEqual(s.expanded, ['false', 'false', 'true', 'false']);
    assert.deepEqual(s.links, [0, 0, 6, 0]);
    assert.equal(s.lefts[2], 0);
    assert.ok(s.lefts[0] > 600 && s.lefts[0] === s.lefts[1] && s.lefts[0] === s.lefts[3]);
    assert.equal(s.overflow, 0);
    await button(page, 3).click();
    await page.waitForTimeout(1800);
    s = await state(page);
    assert.deepEqual(
      [s.expanded, s.links, s.lefts[3]],
      [['false', 'false', 'false', 'true'], [0, 0, 0, 6], 0],
    );
    await button(page, 3).click();
    await page.waitForTimeout(1000);
    s = await state(page);
    assert.deepEqual([s.expanded, s.links], [CLOSED, [0, 0, 0, 0]]);
  });
});

[940, 700, 480].forEach((width) => {
  test(`groups: a long name stays in its open card (${width})`, async () => {
    const v = await open({ width, height: 800 });
    await check(v, `groups-fit-${width}`, async () => {
      await button(v.page, 3).click();
      await v.page.waitForTimeout(1800);
      const wide = await v.page.evaluate(() => [...document
        .querySelectorAll('.groups__group.is-open .groups__item')].filter((item) => {
        const { right } = item.getBoundingClientRect();
        return [...item.querySelectorAll('.groups__img, .groups__project, .groups__view')]
          .some((el) => el.getBoundingClientRect().right > right + 1);
      }).map((item) => item.querySelector('.groups__project').textContent));
      assert.deepEqual(wide, []);
    });
  });
});

test('groups: the keyboard opens a group, a project link goes to its page', async () => {
  const v = await open();
  await check(v, 'groups-keyboard', async () => {
    const { page } = v;
    await button(page, 0).focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    assert.equal(
      await page.evaluate(() => document.activeElement.pathname),
      '/projects/architecture/zoya/',
    );
    await page.keyboard.press('Enter');
    await page.waitForURL('**/projects/architecture/zoya/');
  });
});

test('groups: on a phone the title stays in the window when the group above closes', async () => {
  const v = await open(MOBILE);
  await check(v, 'groups-phone', async () => {
    const { page } = v;
    await button(page, 2).click();
    await page.waitForTimeout(1000);
    await button(page, 3).click();
    await page.waitForTimeout(1000);
    const top = await button(page, 3).evaluate((el) => el.getBoundingClientRect().top);
    assert.ok(top > 81 && top < MOBILE.height, `title at ${top}`);
    const s = await state(page);
    assert.deepEqual([s.links, s.lefts, s.overflow], [[0, 0, 0, 6], [0, 0, 0, 0], 0]);
  });
});

test('groups: reduced motion has no auto move, a filter leaves the groups', async () => {
  const v = await open(DESKTOP, { reducedMotion: 'reduce' });
  await check(v, 'groups-still', async () => {
    const { page } = v;
    await page.waitForTimeout(7000);
    assert.deepEqual(await counters(page), at(0));
    assert.deepEqual(
      await page.evaluate(() => [...new Set([...document
        .querySelectorAll('.groups__item')].map((el) => getComputedStyle(el).transitionDuration))]),
      ['0s'],
    );
    await page.locator('.nav__project_item a:visible', { hasText: 'landscape' }).first().click();
    await page.waitForSelector('.projectsMore[hidden]', { state: 'attached' });
    await button(page, 1).click();
    assert.deepEqual((await state(page)).links, [0, 2, 0, 0]);
  });
});

test('groups: without JS all projects are links', async () => {
  const v = await visit('/', DESKTOP, { javaScriptEnabled: false });
  await check(v, 'groups-no-js', async () => {
    assert.equal(await v.page.locator('.groups__item a:visible').count(), 18);
    assert.equal(await v.page.locator('.groups__count:visible').count(), 0);
  });
});
