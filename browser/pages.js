const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  DESKTOP, MOBILE, visit, check,
} = require('./lib/page');
const {
  CATEGORY_KEYS, inCategory, loadProjects,
} = require('../build/lib/projects');
const service = require('../build/lib/pages/service');
const author = require('../build/lib/pages/author');
const { readContent, readSite } = require('../build/lib/pages');
const { readManifest } = require('../build/lib/images');
const { markdownPage } = require('../build/lib/markdown');
const { MARK } = require('../build/lib/landing');

const ROOT = path.join(__dirname, '..');
const LIST = loadProjects(ROOT);
const FIXTURE = path.join(ROOT, 'landing-sweep');
const AUTHOR_FIXTURE = path.join(ROOT, 'people', 'author-sweep');
const FIXTURE_BODY = `Intro with **bold**, *italic* and [a link](/contact/).

## Second level

### Third level

#### Fourth level

- One item
- Two items

> A quote.

---

![Sweep](/wp-content/uploads/2024/01/Untitled-design-1.jpg)`;

/* The sweep renders a landing page and an author page: the repo can have none. A crashed run
   leaves the folders: test/assets-deny.test.js then fails, and the build deletes both. */
before(() => {
  const content = {
    ...markdownPage({ h1: 'Landing sweep', noindex: 'true' }, FIXTURE_BODY),
    title: 'Landing sweep',
  };
  const html = service.render(content, {
    site: readSite(ROOT),
    page: { slug: 'landing-sweep', before: MARK },
    manifest: readManifest(ROOT),
  });
  fs.mkdirSync(FIXTURE, { recursive: true });
  fs.writeFileSync(path.join(FIXTURE, 'index.html'), html);
  const person = { ...readContent(ROOT, 'people').people[0], slug: 'author-sweep' };
  fs.mkdirSync(AUTHOR_FIXTURE, { recursive: true });
  fs.writeFileSync(path.join(AUTHOR_FIXTURE, 'index.html'), author.render(person, {
    site: readSite(ROOT), page: { slug: 'people/author-sweep' }, manifest: readManifest(ROOT),
  }));
});

after(() => [FIXTURE, AUTHOR_FIXTURE]
  .forEach((dir) => fs.rmSync(dir, { recursive: true, force: true })));

const MENU = {
  Projects: '/projects/',
  News: '/news/',
  Contact: '/contact/',
  Studio: '/studio/',
  People: '/people/',
};

const SWEEP = ['/', '/projects/', ...CATEGORY_KEYS.map((cat) => `/projects/${cat}/`),
  '/projects/architecture/zoya/', '/news/', '/news/category/interior-design/',
  '/news/ai-in-home-design-useful-or-hype/',
  '/contact/', '/studio/', '/studio/architecture-design/', '/studio/landscape-architecture/',
  '/people/', '/people/author-sweep/', '/privacy/', '/landing-sweep/'];

const VIEWPORTS = [['desktop', DESKTOP], ['mobile', MOBILE]];

VIEWPORTS.forEach(([label, viewport]) => {
  test(`pages: /projects/ hub list, View more (${label})`, async () => {
    const v = await visit('/projects/', viewport);
    await check(v, `pages-hub-${label}`, async () => {
      const { page } = v;
      await page.waitForSelector('.projectsList.is-ready');
      const state = () => page.evaluate(() => ({
        visible: [...document.querySelectorAll('.projectsList__item')]
          .filter((el) => el.offsetParent !== null).length,
        count: document.querySelector('.projectsMore__count').textContent,
        button: document.querySelector('.projectsMore__btn').hidden,
      }));
      const total = LIST.length;
      assert.deepEqual(await state(), {
        visible: 12, count: `12 of ${total} projects`, button: false,
      });
      const h2 = await page.evaluate(() => {
        const box = document.querySelector('.projectsList > h2').getBoundingClientRect();
        return [box.width, box.height];
      });
      assert.deepEqual(h2, [1, 1]);
      const gaps = await page.evaluate(() => {
        const box = (sel) => document.querySelector(sel).getBoundingClientRect();
        return [box('.projectsList__item').top - box('main nav[aria-label="Categories"]').bottom,
          box('footer').top - box('.projectsMore__count').bottom];
      });
      gaps.forEach((gap) => assert.ok(gap >= 32, `space around the hub list: ${gaps}`));
      const boxes = await page.evaluate(() => [...document
        .querySelectorAll('.projectsList__item:not(.projectsList__item--more)')].map((item) => {
        const media = item.querySelector('.projectsList__media').getBoundingClientRect();
        const img = item.querySelector('img').getBoundingClientRect();
        return [media.width / media.height, Math.round(img.width - media.width),
          Math.round(img.height - media.height)];
      }));
      boxes.forEach(([ratio, dw, dh], i) => {
        assert.ok(Math.abs(ratio - 16 / 9) < 0.02, `item ${i + 1}: ratio ${ratio}`);
        assert.deepEqual([dw, dh], [0, 0], `item ${i + 1}: the image fills the box`);
      });
      await page.click('.projectsMore__btn');
      assert.deepEqual(await state(), {
        visible: 24, count: `24 of ${total} projects`, button: false,
      });
      const focused = await page.evaluate(() => document.activeElement
        === document.querySelectorAll('.projectsList__item')[12].querySelector('a'));
      assert.ok(focused);
      await page.click('.projectsMore__btn');
      assert.deepEqual(await state(), {
        visible: total, count: `All ${total} projects shown`, button: true,
      });
    });
  });

  CATEGORY_KEYS.forEach((cat) => {
    test(`pages: /projects/${cat}/ grid (${label})`, async () => {
      const v = await visit(`/projects/${cat}/`, viewport);
      await check(v, `pages-${cat}-${label}`, async () => {
        const expected = LIST.filter((entry) => inCategory(entry, cat)).length;
        const count = await v.page.evaluate(() => document
          .querySelectorAll('.center .container .project__item').length);
        assert.equal(count, expected);
      });
    });
  });

  ['/', '/contact/'].forEach((where) => {
    test(`pages: the menu links on ${where} (${label})`, async () => {
      const v = await visit(where, viewport);
      await check(v, `pages-menu-${label}`, async () => {
        const links = await v.page.evaluate((items) => {
          const found = {};
          document.querySelectorAll('a').forEach((a) => {
            const text = a.textContent.trim();
            if (items[text] && !found[text]) found[text] = a.getAttribute('href');
          });
          return found;
        }, MENU);
        assert.deepEqual(links, MENU);
      });
    });
  });
});

/* Opacity and transform of the hub list item n (0-based). */
const itemStyle = (page, n) => page.evaluate((i) => {
  const style = getComputedStyle(document.querySelectorAll('.projectsList__item')[i]);
  return [style.opacity, style.transform];
}, n);

test('pages: /projects/ hub list reveal and image zoom', async () => {
  const v = await visit('/projects/');
  await check(v, 'pages-hub-reveal', async () => {
    const { page } = v;
    await page.waitForSelector('.projectsList.is-ready');
    assert.deepEqual(await itemStyle(page, 0), ['1', 'none']);
    assert.equal((await itemStyle(page, 2))[0], '0');
    await page.evaluate(() => document.querySelectorAll('.projectsList__item')[2]
      .scrollIntoView({ block: 'center' }));
    await page.waitForFunction(() => getComputedStyle(document
      .querySelectorAll('.projectsList__item')[2]).opacity === '1');
    assert.equal((await itemStyle(page, 2))[1], 'none');
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.hover('.projectsList__item:first-of-type .projectsList__media');
    await page.waitForFunction(() => getComputedStyle(document
      .querySelector('.projectsList__img')).transform.startsWith('matrix(1.035'));
  });
});

test('pages: /projects/ hub list with reduced motion shows the items at once', async () => {
  const v = await visit('/projects/', DESKTOP, { reducedMotion: 'reduce' });
  await check(v, 'pages-hub-reduced-motion', async () => {
    await v.page.waitForSelector('.projectsList.is-ready');
    assert.deepEqual(await itemStyle(v.page, 2), ['1', 'none']);
    assert.deepEqual(await itemStyle(v.page, 11), ['1', 'none']);
  });
});

test('pages: /projects/ hub list without JS shows all projects', async () => {
  const v = await visit('/projects/', DESKTOP, { javaScriptEnabled: false });
  await check(v, 'pages-hub-no-js', async () => {
    assert.equal(await v.page.locator('.projectsList__item:visible').count(), LIST.length);
    assert.equal(await v.page.locator('.projectsMore').isVisible(), false);
  });
});

const HOOKS = [['/news/', 'newsPage'], ['/contact/', 'contactPage']];

HOOKS.forEach(([where, hook]) => {
  [['desktop', DESKTOP], ['375', { width: 375, height: 812 }]].forEach(([label, viewport]) => {
    test(`pages: the nav marks the current item on ${where} (${label})`, async () => {
      const v = await visit(where, viewport);
      await check(v, `pages-nav-mark-${hook}-${label}`, async () => {
        const nav = await v.page.evaluate((cls) => {
          const items = [...document.querySelectorAll('header .nav__items .nav-item')];
          const style = (el) => getComputedStyle(el);
          const a = document.querySelector(`header .nav__items a.${cls}`);
          return {
            nested: document.querySelectorAll('header .nav__items a > li').length,
            mark: [style(a).display, style(a).listStyleType, style(a).marginLeft, style(a).color],
            sizes: [...document.querySelectorAll('header .nav__items .nav-item a')]
              .map((x) => style(x).fontSize === style(x.parentElement).fontSize),
            others: [...document.querySelectorAll('header .nav__items .nav-item a')]
              .filter((x) => x !== a)
              .map((x) => [x, x.parentElement].some((el) => style(el).display === 'list-item')),
            order: items.map((li, i) => [Number(style(li).order), i, li.textContent.trim()])
              .sort((p, q) => p[0] - q[0] || p[1] - q[1]).map((p) => p[2]),
          };
        }, hook);
        assert.equal(nav.nested, 0);
        assert.deepEqual(nav.mark, ['list-item', 'disc', '16px', 'rgb(0, 46, 32)']);
        /* The label keeps the size of the li, as before the link moved inside it. */
        assert.ok(nav.sizes.length > 0 && nav.sizes.every(Boolean), String(nav.sizes));
        assert.ok(nav.others.length > 0 && nav.others.every((m) => !m), String(nav.others));
        assert.deepEqual(nav.order, readSite(ROOT).nav.map((it) => it.label));
      });
    });
  });
});

VIEWPORTS.forEach(([label, viewport]) => {
  test(`pages: the office phone on /contact/ and in the footer (${label})`, async () => {
    const v = await visit('/contact/', viewport);
    await check(v, `pages-phone-${label}`, async () => {
      const { phone } = readSite(ROOT);
      const href = `tel:+${phone.replace(/\D/g, '')}`;
      const links = await v.page.evaluate((h) => [...document.querySelectorAll(`a[href="${h}"]`)]
        .map((a) => [a.closest('footer') ? 'footer' : a.className, a.textContent.trim()]), href);
      assert.deepEqual(links, [['contactPhone', phone], ['footer', phone]]);
      assert.ok(await v.page.locator('a.contactPhone').isVisible());
    });
  });
});

test('pages: the menu navigates', async () => {
  const v = await visit('/', DESKTOP);
  await check(v, 'pages-menu-nav', async () => {
    /* ul.nav__items overlays the link's click point: dispatch the click. */
    await v.page.locator('header a.projectPage').first().dispatchEvent('click');
    await v.page.waitForURL('**/projects/');
    assert.equal(new URL(v.page.url()).pathname, '/projects/');
  });
});

SWEEP.forEach((where) => {
  VIEWPORTS.forEach(([label, viewport]) => {
    test(`pages: clean visit ${where} (${label})`, async () => {
      const v = await visit(where, viewport);
      await check(v, `pages-sweep${where.replace(/\//g, '-')}-${label}`, async () => {
        /* the footer slides in on scroll: attached is enough */
        await v.page.waitForSelector('footer', { state: 'attached' });
      });
    });
  });
});

['/', '/projects/architecture/zoya/', '/news/ai-in-home-design-useful-or-hype/', '/contact/']
  .forEach((where) => {
    [1440, 1179, 980, 768, 390].forEach((width) => {
      test(`pages: "Got skills? Join us:" on one line on ${where} (${width})`, async () => {
        const v = await visit(where, { width, height: 900 });
        await check(v, `pages-gotskills${where.replace(/\//g, '-')}-${width}`, async () => {
          const rows = await v.page.evaluate(() => [...document.querySelectorAll('.GotSkills')]
            .map((box) => [box.querySelector('span'),
              box.querySelector('.popup2 > span, #popup2 > span')])
            .filter(([got, join]) => got && join && got.getClientRects().length > 0)
            .map(([got, join]) => got.getBoundingClientRect().top
              - join.getBoundingClientRect().top));
          assert.ok(rows.length > 0, 'no visible .GotSkills');
          assert.ok(rows.every((d) => Math.abs(d) < 1), String(rows));
        });
      });
    });
  });

/* LND-137: the hub heading and intro from the approved design. */
const hubText = (v) => v.page.evaluate(() => {
  const title = document.querySelector('.projectsHub .categoryTitle');
  const intro = document.querySelector('.projectsHub .categoryIntro');
  const t = getComputedStyle(title);
  return {
    weight: t.fontWeight,
    size: parseFloat(t.fontSize),
    lines: Math.round(title.getBoundingClientRect().height / parseFloat(t.lineHeight)),
    intro: parseFloat(getComputedStyle(intro).fontSize),
    width: window.innerWidth,
  };
});

test('pages: the /projects/ hub heading and intro (desktop)', async () => {
  const v = await visit('/projects/', DESKTOP);
  await check(v, 'pages-hub-heading-desktop', async () => {
    const s = await hubText(v);
    assert.equal(s.weight, '100');
    assert.equal(s.size, 36);
    assert.ok(s.lines <= 3, `${s.lines} lines`);
    assert.equal(s.intro, 14.5);
  });
});

test('pages: the /projects/ hub heading and intro (mobile)', async () => {
  const v = await visit('/projects/', MOBILE);
  await check(v, 'pages-hub-heading-mobile', async () => {
    const s = await hubText(v);
    const want = Math.min(26, Math.max(17, 0.052 * s.width));
    assert.ok(Math.abs(s.size - want) <= 0.5, `${s.size} vs ${want}`);
    assert.equal(s.weight, '100');
    assert.equal(s.intro, 14);
  });
});
