const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  DESKTOP, MOBILE, visit, check,
} = require('./lib/page');
const { mdToHtml } = require('../build/lib/markdown');

const ROOT = path.join(__dirname, '..');
const NEWS = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'news.json'), 'utf8'));
const POST = '/news/ai-in-home-design-useful-or-hype/';

const VIEWPORTS = [['desktop', DESKTOP], ['mobile', MOBILE]];

VIEWPORTS.forEach(([label, viewport]) => {
  test(`news: the index lists every post (${label})`, async () => {
    const v = await visit('/news/', viewport);
    await check(v, `news-index-${label}`, async () => {
      const count = await v.page.evaluate(() => document
        .querySelectorAll('.newsIndexItem').length);
      assert.equal(count, Object.keys(NEWS).length);
    });
  });

  test(`news: the sidebar lists every post with id and slug (${label})`, async () => {
    const v = await visit(POST, viewport);
    await check(v, `news-sidebar-${label}`, async () => {
      const count = await v.page.evaluate(() => document
        .querySelectorAll('.NewsListItem[data-id][data-slug]').length);
      assert.equal(count, Object.keys(NEWS).length);
    });
  });

  test(`news: a sidebar click marks Active and swaps the article (${label})`, async () => {
    const v = await visit(POST, viewport);
    await check(v, `news-switch-${label}`, async () => {
      await v.page.waitForFunction(
        () => document.querySelector('.NewsTitle').textContent.trim() !== '',
      );
      const target = await v.page.evaluate(() => {
        const item = [...document.querySelectorAll('.NewsListItem')]
          .find((el) => !el.classList.contains('Active'));
        return { id: item.getAttribute('data-id'), slug: item.getAttribute('data-slug') };
      });
      await v.page.locator(`.NewsListItem[data-id="${target.id}"]`).first().click();
      await v.page.waitForFunction(
        ({ id, title }) => document.querySelector(`.NewsListItem[data-id="${id}"]`)
          .classList.contains('Active')
          && document.querySelector('.NewsTitle').textContent.trim() === title,
        { id: target.id, title: NEWS[target.id].data.title.trim() },
      );
      assert.equal(new URL(v.page.url()).pathname, `/news/${target.slug}/index.html`);
    });
  });

  test(`news: the switcher moves between posts and back (${label})`, async () => {
    const v = await visit(POST, viewport);
    await check(v, `news-pager-${label}`, async () => {
      await v.page.waitForFunction(
        () => document.querySelector('.NewsTitle').textContent.trim() !== '',
      );
      const items = await v.page.evaluate(() => [...document.querySelectorAll('.NewsListItem')]
        .slice(0, 2)
        .map((el) => ({ id: el.getAttribute('data-id'), slug: el.getAttribute('data-slug') })));
      const [first, second] = items;
      await v.page.locator(`.NewsListItem[data-id="${first.id}"]`).first().click();
      await v.page.waitForFunction(
        (title) => document.querySelector('.NewsTitle').textContent.trim() === title,
        NEWS[first.id].data.title.trim(),
      );
      await v.page.locator(`.NewsListItem[data-id="${second.id}"]`).first().click();
      await v.page.waitForFunction(
        (title) => document.querySelector('.NewsTitle').textContent.trim() === title,
        NEWS[second.id].data.title.trim(),
      );
      await v.page.goBack({ waitUntil: 'domcontentloaded' });
      await v.page.waitForFunction(
        ({ id, title }) => document.querySelector(`.NewsListItem[data-id="${id}"]`)
          .classList.contains('Active')
          && document.querySelector('.NewsTitle').textContent.trim() === title,
        { id: first.id, title: NEWS[first.id].data.title.trim() },
      );
    });
  });

  test(`news: the author section shows with its post only (${label})`, async () => {
    const v = await visit(POST, viewport);
    await check(v, `news-author-${label}`, async () => {
      const ids = await v.page.evaluate(() => [...document.querySelectorAll('.NewsListItem')]
        .filter((el) => !el.classList.contains('Active')).slice(0, 2)
        .map((el) => el.getAttribute('data-id')));
      const [by, plain] = ids;
      const json = structuredClone(NEWS);
      json[by].data.content = '<p>Text one</p><aside class="NewsAuthor"><hr /><p>Written by '
        + '<a href="/people/ann-lee/">Ann Lee</a>, Architect</p></aside>';
      json[plain].data.content = '<p>Text two</p>';
      await v.page.route('**/data/news.json', (route) => route.fulfill({ json }));
      /* static-backend.js keeps the first news.json: load it again through the route. */
      await v.page.reload({ waitUntil: 'domcontentloaded' });
      const open = async (id, text) => {
        await v.page.locator(`.NewsListItem[data-id="${id}"]`).first().click();
        await v.page.waitForFunction(
          (t) => document.querySelector('.NewsContent').textContent.includes(t),
          text,
        );
      };
      const section = v.page.locator('.NewsContent .NewsAuthor');
      await open(by, 'Text one');
      assert.ok(await section.isVisible());
      assert.equal((await section.textContent()).trim(), 'Written by Ann Lee, Architect');
      assert.equal(await section.locator('a').getAttribute('href'), '/people/ann-lee/');
      await open(plain, 'Text two');
      assert.equal(await section.count(), 0);
    });
  });
});

test('news: a category page lists its posts; the post category link opens its page', async () => {
  const v = await visit('/news/category/villa-design-architecture/', DESKTOP);
  await check(v, 'news-category', async () => {
    const count = await v.page.evaluate(() => document
      .querySelectorAll('.newsIndexItem').length);
    const want = Object.values(NEWS)
      .filter(({ data }) => data.category_href === '/news/category/villa-design-architecture/');
    assert.equal(count, want.length);
    await v.page.goto(new URL(POST, v.page.url()).href, { waitUntil: 'domcontentloaded' });
    await v.page.locator('.NewsCategory').click();
    await v.page.waitForURL(/\/news\/category\/dubai-lifestyle-trends\/$/);
    const h1 = await v.page.locator('.categoryTitle').textContent();
    assert.equal(h1, 'Dubai Lifestyle & Trends');
  });
});

[375, 768, 1440].forEach((width) => {
  test(`news: a wide table scrolls in its box (${width} px)`, async () => {
    const v = await visit(POST, { ...DESKTOP, width });
    await check(v, `news-table-${width}`, async () => {
      const row = (cell) => `|${` ${cell} |`.repeat(12)}`;
      const size = await v.page.evaluate((html) => {
        const content = document.querySelector('.NewsContent');
        const right = () => content.querySelector(':scope > p').getBoundingClientRect().right;
        const before = right();
        content.insertAdjacentHTML('afterbegin', html);
        const box = content.firstElementChild;
        box.scrollLeft = 50;
        return {
          before,
          after: right(),
          scroll: box.scrollWidth,
          client: box.clientWidth,
          left: box.scrollLeft,
        };
      }, mdToHtml([row('Heading'), row('---'), row('Contemporary')].join('\n')));
      assert.ok(size.scroll > size.client, `no scroll: ${size.scroll} <= ${size.client}`);
      assert.equal(size.left, 50);
      assert.equal(size.after, size.before, 'the table moves the text');
    });
  });
});

test('news: post subheadings are Switzer Light, also when bold (LND-131)', async () => {
  const v = await visit('/news/top-interior-design-companies-dubai-guide/', DESKTOP);
  await check(v, 'news-subheadings', async () => {
    const fonts = await v.page.evaluate(() => [...document
      .querySelectorAll('.NewsContent :is(h2, h3), .NewsContent :is(h2, h3) strong')]
      .map((el) => {
        const { fontWeight, fontFamily } = getComputedStyle(el);
        return `${el.tagName} ${fontWeight} ${fontFamily}`;
      }));
    assert.ok(fonts.some((f) => f.startsWith('H2')) && fonts.some((f) => f.startsWith('H3')));
    assert.ok(fonts.some((f) => f.startsWith('STRONG')));
    fonts.forEach((f) => assert.match(f, /^\w+ 300 "?Switzer/));
  });
});

const SPACED = [
  '/news/top-interior-design-companies-dubai-guide/',
  '/news/modern-vs-contemporary-villas-on-the-palm/',
  POST,
];

SPACED.forEach((post) => {
  test(`news: one blank line after paragraphs, also above headings (LND-132) ${post}`, async () => {
    const v = await visit(post, DESKTOP);
    await check(v, 'news-spacing', async () => {
      const gaps = await v.page.evaluate(() => {
        const kids = [...document.querySelector('.NewsContent').children];
        const gapsAfter = (is) => [...new Set(kids
          .filter((e, i) => e.tagName === 'P' && kids[i + 1] && is(kids[i + 1].tagName))
          .map((e) => Math.round(e.nextElementSibling.getBoundingClientRect().top
            - e.getBoundingClientRect().bottom)))];
        return {
          line: Math.round(parseFloat(getComputedStyle(kids[0]).lineHeight)),
          blank: kids.filter((e) => e.tagName === 'P' && !e.textContent.trim()
            && !e.querySelector('img, picture')).length,
          pp: gapsAfter((t) => t === 'P'),
          ph: gapsAfter((t) => /^H[23]$/.test(t)),
        };
      });
      assert.equal(gaps.blank, 0);
      assert.equal(gaps.pp.length, 1, `paragraph gaps: ${gaps.pp}`);
      assert.deepEqual(gaps.ph, gaps.pp);
      assert.ok(Math.abs(gaps.pp[0] - gaps.line) <= 1, `gap ${gaps.pp[0]}, line ${gaps.line}`);
    });
  });
});
