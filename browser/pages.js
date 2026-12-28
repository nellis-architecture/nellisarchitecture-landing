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
  FAQ: '/faq/',
};

const SWEEP = ['/', '/projects/', ...CATEGORY_KEYS.map((cat) => `/projects/${cat}/`),
  '/projects/architecture/zoya/', '/news/', '/news/category/interior-design/',
  '/news/ai-in-home-design-useful-or-hype/',
  '/contact/', '/studio/', '/studio/architecture-design/', '/studio/landscape-architecture/',
  '/studio/villa-renovation/',
  '/people/', '/people/author-sweep/', '/privacy/', '/landing-sweep/'];

const VIEWPORTS = [['desktop', DESKTOP], ['mobile', MOBILE]];

VIEWPORTS.forEach(([label, viewport]) => {
  test(`pages: the /projects/ hub shows all projects (${label})`, async () => {
    const v = await visit('/projects/', viewport);
    await check(v, `pages-hub-${label}`, async () => {
      const cards = v.page.locator('.projectsHub .project__item:visible');
      assert.equal(await cards.count(), LIST.length);
      assert.equal(await v.page.locator('.projectsMore, .explore').count(), 0);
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

  /* LND-147: the open menu shows every site.json item, top to bottom, in the file order. */
  test(`pages: the open menu keeps the site.json order (${label})`, async () => {
    const v = await visit('/contact/', viewport);
    await check(v, `pages-menu-order-${label}`, async () => {
      await v.page.locator('.leftbar .burger').click();
      const shown = await v.page.evaluate(() => [...document.querySelectorAll('header .nav-item')]
        .map((li) => [li.getBoundingClientRect().top, li.textContent.trim()])
        .sort((a, b) => a[0] - b[0])
        .map(([, text]) => text));
      assert.deepEqual(shown, readSite(ROOT).nav.map((it) => it.label));
    });
  });
});

/* The look of the first card, at rest and on hover. */
const cardLook = async (page) => {
  const read = () => page.evaluate(() => {
    const item = document.querySelector('.center .container .project__item');
    const box = item.getBoundingClientRect();
    const pick = (sel) => {
      const el = item.querySelector(sel);
      const s = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return [s.opacity, s.fontSize, s.fontWeight, s.letterSpacing, s.lineHeight, s.color,
        s.textTransform, Math.round(r.left - box.left), Math.round(r.top - box.top),
        Math.round(box.bottom - r.bottom)];
    };
    return {
      fade: getComputedStyle(item, '::after').opacity,
      about: pick('.projAbout').slice(0, -1),
      name: pick('.project__name').toSpliced(-2, 1),
      place: pick('.project__descr').toSpliced(-2, 1),
      corner: getComputedStyle(item.querySelector('.projectPL')).bottom,
    };
  });
  const rest = await read();
  await page.locator('.center .container .project__item').first().hover();
  await page.waitForTimeout(1000);
  return { rest, hover: await read() };
};

test('pages: a /projects/ hub card looks and moves as a Home card', async () => {
  const home = await visit('/');
  let want;
  await check(home, 'pages-hub-look-home', async () => {
    want = await cardLook(home.page);
  });
  const v = await visit('/projects/');
  await check(v, 'pages-hub-look', async () => {
    const got = await cardLook(v.page);
    assert.deepEqual(got, want);
    assert.deepEqual([got.rest.fade, got.hover.fade, got.hover.name[0]], ['0', '1', '1']);
    assert.notEqual(got.rest.corner, got.hover.corner);
  });
});

/* The page end: the dots, the footer and the arrow, with the last card shown. */
const pageEnd = (page, up) => page.evaluate(async (by) => {
  const panel = document.querySelector('.centerProject');
  const inPanel = getComputedStyle(panel).overflowY === 'auto';
  const scroller = inPanel ? panel : document.scrollingElement;
  scroller.scrollTo({ top: scroller.scrollHeight, behavior: 'instant' });
  await new Promise((done) => {
    setTimeout(done, 1500);
  });
  if (by) {
    scroller.scrollBy({ top: -by, behavior: 'instant' });
    await new Promise((done) => {
      setTimeout(done, 1500);
    });
  }
  const box = (sel) => {
    const el = document.querySelector(sel);
    const r = el.getBoundingClientRect();
    return [r.top, r.width, r.height].map(Math.round);
  };
  const image = (sel) => getComputedStyle(document.querySelector(sel)).backgroundImage;
  const foot = getComputedStyle(document.querySelector('#foot'));
  return {
    decor: box('.new--decor')[0],
    dots: [box('.nd1'), box('.nd2'), image('.nd1'), image('.nd2'), image('.new--decor')],
    arrow: box('.arrowUp'),
    foot: foot.opacity === '1' && box('#foot')[0],
    motion: ['.center', '.arrowUp'].map((sel) => getComputedStyle(document.querySelector(sel))
      .transitionDuration),
  };
}, up);

[[1900, 950], [1280, 800]].forEach(([width, height]) => {
  test(`pages: the end of /projects/ looks and moves as the end of Home (${width})`, async () => {
    const ends = async (where) => {
      const v = await visit(where, { width, height });
      let got;
      await check(v, `pages-hub-end${where.replace(/\//g, '-')}${width}`, async () => {
        got = { end: await pageEnd(v.page, 0), above: await pageEnd(v.page, 100) };
        got.scrollbar = await v.page.evaluate(() => getComputedStyle(document.documentElement)
          .scrollbarWidth);
      });
      return got;
    };
    const want = await ends('/');
    const got = await ends('/projects/');
    assert.deepEqual([got.end, got.above], [want.end, want.above]);
    assert.ok(got.end.foot);
    assert.equal(got.scrollbar, 'none');
    assert.equal(got.above.foot, false);
  });
});

[[1900, 950], [1280, 800]].forEach(([width, height]) => {
  test(`pages: the sidebar list of /projects/ looks as on Home (${width})`, async () => {
    const side = async (where) => {
      const v = await visit(where, { width, height });
      let got;
      await check(v, `pages-hub-side${where.replace(/\//g, '-')}${width}`, async () => {
        // The list moves 2px while the page loads.
        await v.page.waitForLoadState('load');
        await v.page.evaluate(() => document.fonts.ready);
        got = await v.page.evaluate(() => [...document
          .querySelectorAll('.leftbar .allproject, .leftbar .nav__project_item a')].map((el) => {
          const r = el.getBoundingClientRect();
          const s = getComputedStyle(el);
          return [el.textContent.trim().toLowerCase(), Math.round(r.left), Math.round(r.top),
            s.fontSize, s.fontWeight, s.letterSpacing, s.color];
        }));
      });
      return got;
    };
    const want = await side('/');
    assert.equal(want.length, 6);
    assert.deepEqual(await side('/projects/'), want);
  });
});

[[1180, true], [1179, false]].forEach(([width, inSide]) => {
  test(`pages: /projects/ shows the project types once (${width})`, async () => {
    const v = await visit('/projects/', { width, height: 800 });
    await check(v, `pages-hub-types-${width}`, async () => {
      const shown = (label) => v.page.locator(`nav[aria-label="${label}"]`).isVisible();
      assert.equal(await shown('Project types'), inSide);
      assert.equal(await shown('Categories'), !inSide);
    });
  });
});

test('pages: /projects/ hub keyboard focus in the footer shows the footer', async () => {
  const v = await visit('/projects/');
  await check(v, 'pages-hub-footer-focus', async () => {
    await v.page.evaluate(() => document.querySelector('#foot a').focus({ preventScroll: true }));
    await v.page.waitForSelector('.projectsHub.is-end');
  });
});

/* A scroll between press and release moves the link away: no click. */
test('pages: /projects/ hub footer links take a slow mouse click (1000)', async () => {
  const v = await visit('/projects/', { width: 1000, height: 600 });
  await check(v, 'pages-hub-footer-click', async () => {
    const { page } = v;
    await page.evaluate(() => {
      const link = document.querySelector('#foot .email');
      link.addEventListener('click', (e) => {
        e.preventDefault();
        window.footClick = true;
      });
      window.scrollBy({
        top: link.getBoundingClientRect().top - window.innerHeight * 0.8, behavior: 'instant',
      });
    });
    await page.waitForTimeout(1000);
    const at = await page.locator('#foot .email').first().boundingBox();
    await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(130);
    await page.mouse.up();
    assert.equal(await page.evaluate(() => window.footClick), true);
  });
});

test('pages: /projects/ hub list without JS shows all projects', async () => {
  const v = await visit('/projects/', DESKTOP, { javaScriptEnabled: false });
  await check(v, 'pages-hub-no-js', async () => {
    assert.equal(await v.page.locator('.projectsHub .project__item:visible').count(), LIST.length);
    assert.equal(await v.page.locator('#foot').isVisible(), true);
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

[1440, 430, 360].forEach((width) => {
  test(`pages: a phone number in the text of /faq/ stays on one line (${width})`, async () => {
    const v = await visit('/faq/', { width, height: 900 });
    await check(v, `pages-faq-phone-${width}`, async () => {
      const lines = await v.page.evaluate(() => [...document.querySelectorAll('a[href^="tel:"]')]
        .filter((a) => !a.closest('footer')).map((a) => a.getClientRects().length));
      assert.ok(lines.length > 0, 'no phone link in the text');
      assert.ok(lines.every((n) => n === 1), String(lines));
    });
  });
});

[1440, 1700, 1920, 2560].forEach((width) => {
  test(`pages: the open photo on /people/ does not cover the roles (${width})`, async () => {
    const v = await visit('/people/', { width, height: 900 });
    await check(v, `pages-people-photo-${width}`, async () => {
      const item = v.page.locator('.accord__item').first();
      await item.locator('.accord__itemHead').click();
      const size = width > 1700 ? [412, 474] : [330, 380];
      await v.page.waitForFunction(([w, h]) => {
        const box = document.querySelector('.accord__itemImg').getBoundingClientRect();
        return Math.round(box.width) === w && Math.round(box.height) === h;
      }, size, { timeout: 5000 });
      const [photo, ...roles] = await v.page.evaluate(() => [
        document.querySelector('.accord__itemImg').getBoundingClientRect().left,
        ...[...document.querySelectorAll('.accord__itemDol')]
          .map((el) => el.getBoundingClientRect().right)]);
      assert.ok(roles.length > 0 && roles.every((right) => right < photo), `${photo}: ${roles}`);
    });
  });
});

[1440, 1920].forEach((width) => {
  test(`pages: a photo on /people/ shows again after a close (${width})`, async () => {
    const v = await visit('/people/', { width, height: 900 });
    await check(v, `pages-people-reopen-${width}`, async () => {
      const heads = v.page.locator('.accord__itemHead');
      const settled = (index, open) => v.page.waitForFunction(([i, shown]) => {
        const box = document.querySelectorAll('.accord__itemImg')[i].getBoundingClientRect();
        return shown ? box.width >= 330 && box.height >= 380 : box.width === 0;
      }, [index, open], { timeout: 5000 });
      await heads.nth(0).click();
      await settled(0, true);
      await heads.nth(0).click();
      await settled(0, false);
      await heads.nth(0).click();
      await settled(0, true);
      await heads.nth(1).click();
      await settled(1, true);
    });
  });
});

/* LND-150: every photo starts at the row of its person, so the arrow points into it. */
[1200, 1440, 1920, 2560].forEach((width) => {
  test(`pages: each open photo on /people/ is next to its person (${width})`, async () => {
    const v = await visit('/people/', { width, height: 900 });
    await check(v, `pages-people-row-${width}`, async () => {
      const gaps = await v.page.evaluate(() => [...document.querySelectorAll('.accord__item')]
        .map((item) => {
          item.querySelector('.accord__itemHead').click();
          return item.querySelector('.accord__itemImg').getBoundingClientRect().top
            - item.getBoundingClientRect().top;
        }));
      assert.ok(gaps.length > 1 && gaps.every((gap) => Math.abs(gap) < 1), `${gaps}`);
    });
  });
});

/* LND-151: a long role wraps on the right, next to a name on one line, also when the
   open name is 1.3 times larger. */
[1280, 1366, 1440, 1536, 1700, 1920].forEach((width) => {
  test(`pages: the roles on /people/ stay on the right of the names (${width})`, async () => {
    const v = await visit('/people/', { width, height: 900 });
    await check(v, `pages-people-roles-${width}`, async () => {
      await v.page.addStyleTag({ content: '.PeopleAccord * { transition: none !important; }' });
      const bad = await v.page.evaluate(async () => {
        await document.fonts.ready;
        const boxes = (el) => {
          const range = document.createRange();
          range.selectNodeContents(el);
          return [...range.getClientRects()];
        };
        const heads = [...document.querySelectorAll('.accord__itemHead')];
        return heads.flatMap((open) => {
          open.click();
          return heads.filter((head) => {
            const name = boxes(head.querySelector('.accordName'));
            const role = boxes(head.querySelector('.accord__itemDol'));
            const { right } = head.getBoundingClientRect();
            return name.length !== 1
              || role.some((line) => right - line.right > 3 || line.left <= name[0].right);
          }).map((head) => head.textContent.trim().replace(/\s+/g, ' '));
        });
      });
      assert.deepEqual([...new Set(bad)], []);
    });
  });
});

['/', '/news/'].forEach((where) => {
  test(`pages: no Adobe Acrobat button on ${where}`, async () => {
    const v = await visit(where, DESKTOP);
    await check(v, `pages-no-adobe${where.replace(/\//g, '-')}`, async () => {
      const shown = await v.page.evaluate(() => {
        const host = document.createElement('div');
        host.id = 'aiFabShadowRoot';
        host.style.opacity = '1';
        document.documentElement.append(host);
        return getComputedStyle(host).display;
      });
      assert.equal(shown, 'none');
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
