const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  DESKTOP, MOBILE, visit, check,
} = require('./lib/page');

const ROOT = path.join(__dirname, '..');
const PROJECTS = fs.readdirSync(path.join(ROOT, 'content', 'projects')).length;

const GRID = '.center .container a.project__link';
const gridHrefs = (page) => page.evaluate((sel) => [...document.querySelectorAll(sel)]
  .map((a) => a.getAttribute('href')), GRID);

const filterHrefs = (file) => [
  ...fs.readFileSync(path.join(ROOT, 'data', 'filters', file), 'utf8')
    .matchAll(/href="(\/projects\/[^"]*)"/g),
].map((m) => m[1]);

/* Waits until the grid shows exactly these hrefs (the badge is hidden on mobile). */
const waitGrid = (page, hrefs) => page.waitForFunction(
  ({ sel, expected }) => [...document.querySelectorAll(sel)]
    .map((a) => a.getAttribute('href')).sort().join('|') === expected,
  { sel: GRID, expected: [...new Set(hrefs)].sort().join('|') },
);

const VIEWPORTS = [['desktop', DESKTOP], ['mobile', MOBILE]];

VIEWPORTS.forEach(([label, viewport]) => {
  test(`home: the grid shows every project (${label})`, async () => {
    const v = await visit('/', viewport);
    await check(v, `home-grid-${label}`, async () => {
      const count = await v.page.evaluate(() => document
        .querySelectorAll('.center .container .project__item').length);
      assert.equal(count, PROJECTS);
      const hrefs = await gridHrefs(v.page);
      assert.equal(new Set(hrefs).size, PROJECTS);
    });
  });

  test(`home: the sidebar filters the grid, without a hash (${label})`, async () => {
    const v = await visit('/', viewport);
    await check(v, `home-filter-${label}`, async () => {
      const before = await gridHrefs(v.page);
      await v.page.locator('.nav__project_item a:visible', { hasText: 'architecture' }).first()
        .click();
      await waitGrid(v.page, filterHrefs('architecture_1.html'));
      assert.notDeepEqual(new Set(await gridHrefs(v.page)), new Set(before));
      assert.ok(!v.page.url().includes('#'), `no hash in ${v.page.url()}`);
    });
  });

  test(`home: the residential/commercial sub-filter (${label})`, async () => {
    const v = await visit('/', viewport);
    await check(v, `home-subfilter-${label}`, async () => {
      await v.page.locator('.nav__project_item a:visible', { hasText: 'architecture' }).first()
        .click();
      await waitGrid(v.page, filterHrefs('architecture_1.html'));
      await v.page.locator('.podkat:visible .commercial').first().click();
      await waitGrid(v.page, filterHrefs('architecture_0.html'));
      await v.page.locator('.podkat:visible .residential').first().click();
      await waitGrid(v.page, filterHrefs('architecture_1.html'));
    });
  });

  test(`home: the All button restores the grid (${label})`, async () => {
    const v = await visit('/', viewport);
    await check(v, `home-all-${label}`, async () => {
      const before = await gridHrefs(v.page);
      await v.page.locator('.nav__project_item a:visible', { hasText: 'architecture' }).first()
        .click();
      await waitGrid(v.page, filterHrefs('architecture_1.html'));
      await v.page.locator('.allButton:visible').first().click();
      await waitGrid(v.page, before);
      const saved = await v.page.evaluate(
        () => window.sessionStorage.getItem('nellisProjectFilter'),
      );
      assert.equal(saved, null);
    });
  });
});

const list = (page) => page.evaluate(() => {
  const more = document.querySelector('.projectsMore');
  return {
    visible: [...document.querySelectorAll('.projectGrid .project__item')]
      .filter((el) => el.offsetParent !== null).length,
    count: more.hidden ? '' : more.querySelector('.projectsMore__count').textContent,
    button: !more.hidden && !more.querySelector('.projectsMore__btn').hidden,
    dots: document.querySelectorAll('.new--decor').length,
    slides: document.querySelectorAll('.explore .explore__slide').length,
    gap: document.querySelector('.elscroll').offsetHeight,
  };
});
const FIRST = {
  visible: 12, count: `12 of ${PROJECTS} projects`, button: true, dots: 1, slides: 5, gap: 0,
};
const pick = (page, name) => page.locator('.nav__project_item a:visible', { hasText: name })
  .first().click();

VIEWPORTS.forEach(([label, viewport]) => {
  test(`home: View more adds 12 projects (${label})`, async () => {
    const v = await visit('/', viewport);
    await check(v, `home-more-${label}`, async () => {
      const { page } = v;
      const more = page.locator('.projectsMore__btn');
      assert.deepEqual(await list(page), FIRST);
      await more.click();
      assert.deepEqual(await list(page), {
        ...FIRST, visible: 24, count: `24 of ${PROJECTS} projects`,
      });
      assert.ok(await page.evaluate(() => document.activeElement
        === document.querySelectorAll('.projectGrid .project__item')[12].querySelector('a')));
      await page.waitForTimeout(900);
      const top = await page.evaluate(() => document.activeElement.getBoundingClientRect().top);
      assert.ok(top > 0 && top < viewport.height, `the first new card is in view: ${top}`);
      await more.click();
      assert.deepEqual(await list(page), {
        ...FIRST, visible: PROJECTS, count: `All ${PROJECTS} projects shown`, button: false,
      });
    });
  });

  test(`home: a filter shows all its projects, All starts at 12 again (${label})`, async () => {
    const v = await visit('/', viewport);
    await check(v, `home-more-filter-${label}`, async () => {
      const { page } = v;
      await page.locator('.explore .explore__marker').nth(2).click();
      await page.waitForFunction(() => {
        const track = document.querySelector('.explore .explore__track');
        return Math.abs(track.scrollLeft - 2 * track.clientWidth) < 2;
      });
      await page.locator('.explore .explore__label').first().hover();
      const slide = await page.evaluate(() => document
        .querySelector('.explore .explore__track').scrollLeft);
      /* A script click: Playwright would scroll to the link first. */
      const filter = async (name, file) => {
        await page.evaluate((text) => [...document.querySelectorAll('.nav__project_item a')]
          .find((a) => a.textContent.trim() === text && a.offsetParent).click(), name);
        await waitGrid(page, filterHrefs(file));
        await page.waitForTimeout(600);
        assert.deepEqual(await list(page), {
          ...FIRST, visible: filterHrefs(file).length, count: '', button: false,
        }, name);
      };
      /* The short list first, from the page end: it must leave no gap above the dots. */
      await page.evaluate(() => {
        const panel = document.querySelector('.centerProject');
        panel.scrollTo({ top: panel.scrollHeight, behavior: 'instant' });
      });
      await page.waitForTimeout(300);
      await filter('landscape', 'landscape_1.html');
      await filter('architecture', 'architecture_1.html');
      const now = await page.evaluate(() => [document
        .querySelector('.explore .explore__track').scrollLeft,
      document.querySelector('.explore .explore__count').textContent]);
      assert.deepEqual(now, [slide, '3 / 5'], 'the filter does not move the slides');
      await page.locator('.allButton:visible').first().click();
      await page.waitForSelector('.projectsMore:not([hidden])');
      await page.waitForTimeout(600);
      assert.deepEqual(await list(page), FIRST);
    });
  });
});

test('home: the remembered filter shows all its projects, All starts at 12', async () => {
  const v = await visit('/', DESKTOP);
  await check(v, 'home-more-memory', async () => {
    const { page } = v;
    await pick(page, 'architecture');
    await waitGrid(page, filterHrefs('architecture_1.html'));
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitGrid(page, filterHrefs('architecture_1.html'));
    assert.equal((await list(page)).visible, filterHrefs('architecture_1.html').length);
    await page.locator('.allButton:visible').first().click();
    await page.waitForSelector('.projectsMore:not([hidden])');
    assert.equal((await list(page)).visible, 12);
  });
});

test('home: the master planning filter shows WEST LINKS', async () => {
  const file = path.join(ROOT, 'content', 'projects', 'west-links.json');
  const { category, slug } = JSON.parse(fs.readFileSync(file, 'utf8'));
  const v = await visit('/', DESKTOP);
  await check(v, 'home-west-links', async () => {
    await v.page.locator('.nav__project_item a:visible', { hasText: 'master planning' }).first()
      .click();
    await waitGrid(v.page, filterHrefs('master_planning_1.html'));
    assert.ok((await gridHrefs(v.page)).includes(`/projects/${category}/${slug}/`));
  });
});

test('home: the filter memory survives a reload, not a new tab', async () => {
  const v = await visit('/', DESKTOP);
  await check(v, 'home-memory', async () => {
    await v.page.locator('.nav__project_item a:visible', { hasText: 'architecture' }).first()
      .click();
    await waitGrid(v.page, filterHrefs('architecture_1.html'));
    const saved = await v.page.evaluate(() => window.sessionStorage.getItem('nellisProjectFilter'));
    assert.deepEqual(JSON.parse(saved), { cat: 'architecture', sub: 1 });
    await v.page.reload({ waitUntil: 'domcontentloaded' });
    await waitGrid(v.page, filterHrefs('architecture_1.html'));
    const tab = await v.context.newPage();
    await tab.goto(`${v.page.url().split('#')[0]}`, { waitUntil: 'domcontentloaded' });
    const count = await tab.evaluate(() => document
      .querySelectorAll('.center .container .project__item').length);
    assert.equal(count, PROJECTS);
    const fresh = await tab.evaluate(() => window.sessionStorage.getItem('nellisProjectFilter'));
    assert.equal(fresh, null);
    await tab.close();
  });
});

test('home: /#proj=<Name> redirects to the project page', async () => {
  const v = await visit('/#proj=Zoya', DESKTOP);
  await check(v, 'home-hash-proj', async () => {
    await v.page.waitForURL('**/projects/architecture/zoya/');
    assert.equal(new URL(v.page.url()).pathname, '/projects/architecture/zoya/');
  });
});

test('home: /#<category> redirects to the category page', async () => {
  const v = await visit('/#architecture', DESKTOP);
  await check(v, 'home-hash-cat', async () => {
    await v.page.waitForURL('**/projects/architecture/');
    assert.equal(new URL(v.page.url()).pathname, '/projects/architecture/');
  });
});

const CARD_PAGES = [
  ['/', 12],
  ['/projects/', PROJECTS],
  ['/projects/architecture/',
    filterHrefs('architecture_0.html').length + filterHrefs('architecture_1.html').length],
  ['/projects/architecture/zoya/', PROJECTS],
];

/* 1180 px is the breakpoint of the 16:9 rule. At 2560 px the column is wider than some files. */
CARD_PAGES.forEach(([pathname, count]) => [1180, 2560].forEach((width) => {
  test(`cards: each one fills the column with a 16:9 image (${pathname}, ${width})`, async () => {
    const v = await visit(pathname, { width, height: 1300 });
    await check(v, `card-shape${pathname.replaceAll('/', '-')}${width}`, async () => {
      const boxes = await v.page.evaluate(() => [...document
        .querySelectorAll('.center .container .project__item:not([hidden])')].map((item) => {
        const img = item.querySelector('img');
        const box = img.getBoundingClientRect();
        return {
          name: item.querySelector('.project__name').textContent,
          item: Math.round(item.getBoundingClientRect().width),
          width: Math.round(box.width),
          ratio: box.width / box.height,
          fit: getComputedStyle(img).objectFit,
        };
      }));
      assert.equal(boxes.length, count);
      boxes.forEach((b) => {
        assert.ok(
          Math.abs(b.width - b.item) <= 1,
          `${b.name}: image ${b.width}px, card ${b.item}px`,
        );
        assert.ok(Math.abs(b.ratio - 16 / 9) < 0.02, `${b.name}: ratio ${b.ratio.toFixed(2)}`);
        assert.equal(b.fit, 'cover', b.name);
      });
    });
  });
}));

// The theme shows the up arrow from 1180 px.
test('home: the up arrow goes to the top, above the text', async () => {
  const v = await visit('/');
  await check(v, 'home-up', async () => {
    const { page } = v;
    const scrolled = () => page.evaluate(() => document.querySelector('.centerProject').scrollTop);
    await page.locator('.groups').scrollIntoViewIfNeeded();
    assert.ok(await scrolled() > 0);
    await page.click('.arrowUp');
    await page.waitForFunction(() => document.querySelector('.centerProject').scrollTop === 0);
  });
});
