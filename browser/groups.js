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
/* The project that shows in each group, if the track, the counter and the line agree. */
const counters = (page) => page.evaluate(() => [...document.querySelectorAll('.groups__group')]
  .map((group) => {
    const track = group.querySelector('.groups__list');
    const lines = [...group.querySelectorAll('.explore__marker')];
    const n = Math.round(track.scrollLeft / track.clientWidth);
    return lines[n].getAttribute('aria-current') === 'true'
      && Math.abs(track.scrollLeft - n * track.clientWidth) < 2
      && group.querySelector('.explore__count').textContent;
  }));
const at = (n) => SIZES.map((size) => `${(n % size) + 1} / ${size}`);
const arrow = (page, group, step) => page.locator('.groups__group').nth(group)
  .locator('.explore__arrow').nth(step);
const state = (page) => page.evaluate(() => {
  const groups = [...document.querySelectorAll('.groups__group')];
  const box = (el) => el.getBoundingClientRect();
  return {
    expanded: groups.map((g) => g.querySelector('button').getAttribute('aria-expanded')),
    links: groups.map((g) => [...g.querySelectorAll('a')]
      .filter((a) => a.offsetParent && a.tabIndex === 0).length),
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
          wide: [...document.querySelectorAll('.groups__group')].flatMap((g) => [...g.children]
            .filter((el) => box(el).right > box(g).right + 1).map((el) => el.className)),
          shape: [...document.querySelectorAll('.is-active .groups__img')]
            .map((el) => (box(el).width / box(el).height).toFixed(2)),
        };
      });
      assert.deepEqual(got.block, got.grid);
      assert.deepEqual(got.wide, []);
      assert.deepEqual(got.shape, ['1.78', '1.78', '1.78', '1.78']);
      got.rows.forEach((tops) => assert.equal(new Set(tops).size, 1, JSON.stringify(got.rows)));
      const s = await state(v.page);
      assert.deepEqual([s.links, s.overflow], [[0, 0, 0, 0], 0]);
    });
  });
});

test('groups: the next project each 4.5 s, the mouse holds its group', async () => {
  const v = await open();
  await check(v, 'groups-auto', async () => {
    const { page } = v;
    const name = page.locator('.groups__group').nth(0).locator('.explore__count');
    await button(page, 0).hover();
    await page.waitForTimeout(1500);
    const held = await name.textContent();
    const free = (await counters(page))[2];
    await page.waitForTimeout(6000);
    assert.equal(await name.textContent(), held);
    assert.notEqual((await counters(page))[2], free);
  });
});

test('groups: the arrows and the lines are those of the slides below', async () => {
  const v = await open(DESKTOP, { reducedMotion: 'reduce' });
  await check(v, 'groups-arrows', async () => {
    const { page } = v;
    const look = (block) => page.evaluate((sel) => {
      const el = document.querySelector(sel);
      const style = (part, keys) => {
        const s = getComputedStyle(el.querySelector(part));
        return keys.map((k) => s[k]);
      };
      const x = (n) => el.querySelectorAll('.explore__arrow svg')[n].getBoundingClientRect().left;
      return [
        style('.explore__count', ['fontSize', 'color', 'letterSpacing']),
        style('.explore__arrow[aria-disabled="true"] svg', ['width', 'opacity', 'transform']),
        style('.explore__marker[aria-current="true"]', ['backgroundColor', 'height']),
        Math.round(x(1) - x(0)),
      ];
    }, block);
    assert.deepEqual(await look('.groups__group'), await look('.explore'));
    await arrow(page, 2, 1).click();
    await arrow(page, 2, 1).click();
    await page.waitForTimeout(300);
    assert.deepEqual(await counters(page), ['1 / 4', '1 / 2', '3 / 6', '1 / 6']);
    await page.locator('.groups__group').nth(1).locator('.explore__marker').nth(1)
      .click();
    await page.waitForTimeout(300);
    assert.equal((await counters(page))[1], '2 / 2');
    assert.equal(await arrow(page, 1, 1).getAttribute('aria-disabled'), 'true');
    assert.deepEqual((await state(page)).expanded, CLOSED, 'the arrows do not open a group');
    await button(page, 2).click();
    await page.waitForTimeout(500);
    await button(page, 2).click();
    await page.waitForTimeout(500);
    const closed = await counters(page);
    assert.ok(closed.every(Boolean), `track, counter and line agree: ${closed}`);
    await arrow(page, 2, 1).click();
    await page.waitForTimeout(300);
    assert.equal((await counters(page))[2], `${parseInt(closed[2], 10) + 1} / 6`);
  });
});

test('groups: a click opens in place, another group takes its place, a click closes', async () => {
  const v = await open();
  await check(v, 'groups-open', async () => {
    const { page } = v;
    await page.locator('.groups__group').nth(2).locator('.groups__img').first()
      .click();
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
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.className), 'explore__marker');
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
    assert.equal(await v.page.locator('.groups .explore__arrow:visible').count(), 0);
  });
});
