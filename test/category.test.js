const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const category = require('../build/lib/pages/category');
const { PAGES, renderPages } = require('../build/lib/pages');
const {
  loadProjects, CATEGORIES, CATEGORY_KEYS, inCategory, listImage,
} = require('../build/lib/projects');
const { sitemap } = require('../build-news');
const { organization } = require('../build/lib/seo');
const { escText, escAttr } = require('../build/lib/html');

const ROOT = path.join(__dirname, '..');
const DOMAIN = 'https://nellisarchitecture.com';
const LIST = loadProjects(ROOT);
const site = JSON.parse(fs.readFileSync(path.join(ROOT, 'content', 'pages', 'site.json'), 'utf8'));
const names = (cat) => category.members(LIST, cat).map((e) => e.name);
const count = (s, sub) => s.split(sub).length - 1;
const pageOf = (cat) => PAGES.find((p) => p.category === cat);
const render = (content, cat = 'landscape', projects = LIST) => category.render(content, {
  site, page: pageOf(cat), root: ROOT, projects,
});
const fixture = (seo = {}) => ({
  h1: 'H1 <a> & "q"', intro: 'Intro <b> & "q" $&', seo: { description: 'D', ...seo },
});

test('each category lists its primary and also-in projects', () => {
  CATEGORY_KEYS.forEach((cat) => {
    const want = LIST.filter((e) => e.p.category === cat || (e.p.also_in || []).includes(cat));
    assert.deepEqual(names(cat), want.map((e) => e.name), cat);
  });
  assert.ok(names('landscape').includes('Zoya'));
  ['Skye Residences', 'Evergreens Hotel', 'WEST LINKS'].forEach((name) => {
    assert.ok(!names('architecture').includes(name), name);
    assert.ok(names('master-planning').includes(name), name);
  });
});

test('the list keeps the project order', () => {
  const all = LIST.map((e) => e.name);
  CATEGORY_KEYS.forEach((cat) => {
    const at = names(cat).map((n) => all.indexOf(n));
    assert.deepEqual([...at].sort((a, b) => a - b), at, cat);
  });
});

test('an empty category throws', () => {
  assert.throws(() => category.members([], 'landscape'), /projects\/landscape\/: no project/);
  const noLandscape = LIST.map((e) => ({ ...e, cat: 'architecture', p: { ...e.p, also_in: [] } }));
  assert.throws(() => render(fixture(), 'landscape', noLandscape), /no project/);
});

test('location skips an empty area line and escapes text', () => {
  assert.equal(
    category.location({ area: 'Palm & <J>', region: 'Dubai' }),
    `Palm &amp; &lt;J&gt; <br>\n${' '.repeat(28)}Dubai`,
  );
  assert.equal(category.location({ area: '', region: 'D, U' }), 'D, U');
  assert.equal(category.location({ area: ' ', region: 'X' }), 'X');
  assert.equal(category.location({}), '');
});

test('each item links to the project page in its primary category', () => {
  const html = render(fixture());
  assert.equal(count(html, '<div class="project__item">'), names('landscape').length);
  assert.ok(html.includes('<a class="project__link" href="/projects/architecture/zoya/" '
    + 'aria-label="Zoya"></a>'));
  assert.ok(html.includes('href="/projects/master-planning/orel/"'));
  assert.ok(html.includes('src="/wp-content/variants/2025/07/Zoya1-scaled-f4a51325-1600.jpg"'));
  assert.equal(count(html, 'fetchpriority="high"'), 1);
  assert.ok(html.split('fetchpriority')[0].includes(`aria-label="${names('landscape')[0]}"`));
  const atelier = render(fixture(), 'architecture').split('aria-label="Atelier"')[1]
    .split('</div>')[0];
  assert.ok(!atelier.includes('<br>'));
  assert.ok(atelier.includes('Dubai, UAE'));
});

test('category page escapes the CMS text', () => {
  const html = render(fixture({ title: 'T <x> & "q"', description: 'D <x> & "q"' }));
  assert.ok(!html.includes('{{'));
  assert.ok(html.includes('<h1 class="visually-hidden">H1 &lt;a&gt; &amp; "q"</h1>'));
  assert.ok(html.includes('<h2 class="categoryTitle">H1 &lt;a&gt; &amp; "q"</h2>'));
  assert.ok(html.includes('<p class="categoryIntro">Intro &lt;b&gt; &amp; "q" $&amp;</p>'));
  assert.ok(html.includes('<title>T &lt;x&gt; &amp; "q"</title>'));
  assert.ok(html.includes('<meta name="description" content="D &lt;x&gt; &amp; &quot;q&quot;" />'));
  assert.ok(!html.includes('"name":"T <x>'));
});

test('category page head has its own SEO tags and an absolute og:image', () => {
  const url = `${DOMAIN}/projects/landscape/`;
  const html = render(fixture({ title: 'T' }));
  assert.ok(html.includes('<title>T</title>'));
  assert.ok(html.includes(`<link rel="canonical" href="${url}" />`));
  assert.ok(html.includes(`<meta property="og:url" content="${url}" />`));
  assert.ok(html.includes('<meta property="og:type" content="website" />'));
  assert.equal(count(html, 'property="og:image"'), 1);
  const first = category.members(LIST, 'landscape')[0];
  assert.ok(html.includes(`<meta property="og:image" content="${DOMAIN}${listImage(first)}">`));
  assert.ok(!html.includes('article:modified_time'));
  assert.ok(html.includes("<meta name='robots' content='index, follow"));
});

test('category page keeps a custom canonical and supports noindex', () => {
  const canonical = `${DOMAIN}/projects/other/`;
  const html = render(fixture({ canonical, noindex: true }));
  assert.ok(html.includes(`<link rel="canonical" href="${canonical}" />`));
  assert.ok(html.includes('<meta name="robots" content="noindex">'));
  const pages = [{ slug: 'projects/landscape', priority: '0.7', noindex: true }];
  assert.ok(!sitemap([], pages).includes('/projects/landscape/'));
});

test('category JSON-LD is a CollectionPage with a Home › category breadcrumb', () => {
  const html = render(fixture({ title: 'T' }));
  const json = html.match(/<script type="application\/ld\+json"[^>]*>(.*?)<\/script>/)[1];
  const graph = JSON.parse(json)['@graph'];
  const [pageNode, crumbs] = graph;
  const url = `${DOMAIN}/projects/landscape/`;
  assert.equal(pageNode['@type'], 'CollectionPage');
  assert.equal(pageNode.url, url);
  assert.equal(pageNode.name, 'T');
  assert.equal(pageNode.isPartOf, undefined);
  assert.deepEqual(crumbs.itemListElement.map((i) => [i.position, i.name, i.item]), [
    [1, 'Home', `${DOMAIN}/`], [2, 'Projects', `${DOMAIN}/projects/`], [3, 'Landscape', undefined],
  ]);
  assert.ok(html.includes('<a href="/projects/">Projects</a> <span aria-hidden="true">›</span>\n'
    + '                    <span aria-current="page">Landscape</span>'));
  assert.ok(!html.includes('aria-label="Categories"'));
  assert.equal(graph.length, 2);
  assert.ok(!json.includes('"@type":"Organization"'));
});

test('sitemap lists the hub and the 4 category pages once at priority 0.7', () => {
  const xml = sitemap([], renderPages(ROOT, LIST), LIST);
  ['', ...CATEGORY_KEYS.map((cat) => `${cat}/`)].forEach((cat) => {
    const row = `<url><loc>${DOMAIN}/projects/${cat}</loc><priority>0.7</priority></url>`;
    assert.equal(count(xml, row), 1, cat);
  });
});

test('category partials close every div they open', () => {
  ['page-category', 'category-item', 'projects-list', 'projects-list-item'].forEach((name) => {
    const html = fs.readFileSync(path.join(ROOT, `build/lib/partials/${name}.html`), 'utf8');
    const matches = (re) => (html.match(re) || []).length;
    assert.equal(matches(/<div[\s>]/g), matches(/<\/div>/g), name);
  });
});

test('inCategory: the primary category and also_in only', () => {
  const entry = { name: 'Zoya', cat: 'architecture', p: { also_in: ['landscape'] } };
  assert.equal(inCategory(entry, 'architecture'), true);
  assert.equal(inCategory(entry, 'landscape'), true);
  assert.equal(inCategory(entry, 'master-planning'), false);
  assert.equal(inCategory({ cat: 'landscape', p: {} }, 'architecture'), false);
});

const hubFile = path.join(ROOT, 'content', 'pages', 'projects.json');
const hubContent = JSON.parse(fs.readFileSync(hubFile, 'utf8'));

test('the hub lists all projects in project order and links the 4 categories', () => {
  assert.deepEqual(names('all'), LIST.map((e) => e.name));
  const html = render(hubContent, 'all');
  assert.equal(count(html, '<div class="project__item">'), 0);
  const nav = html.split('aria-label="Categories">')[1].split('</nav>')[0];
  assert.deepEqual([...nav.matchAll(/<a href="([^"]+)">([^<]+)<\/a>/g)].map((m) => [m[1], m[2]]), [
    ['/projects/architecture/', 'Architecture'], ['/projects/interior-design/', 'Interior Design'],
    ['/projects/landscape/', 'Landscape'], ['/projects/master-planning/', 'Master Planning'],
  ]);
  assert.equal(count(nav, '·'), 3);
});

test('the hub crumb ends at Projects and its JSON-LD has Home › Projects', () => {
  const html = render(hubContent, 'all');
  assert.ok(html.includes('<a href="/">Home</a> <span aria-hidden="true">›</span>\n'
    + '                    <span aria-current="page">Projects</span>\n                </nav>'));
  assert.ok(!html.includes('<a href="/projects/">Projects</a>'));
  const json = html.match(/<script type="application\/ld\+json"[^>]*>(.*?)<\/script>/)[1];
  const graph = JSON.parse(json)['@graph'];
  const [pageNode, crumbs, org] = graph;
  assert.equal(pageNode.url, `${DOMAIN}/projects/`);
  assert.deepEqual(crumbs.itemListElement.map((i) => [i.position, i.name, i.item]), [
    [1, 'Home', `${DOMAIN}/`], [2, 'Projects', undefined],
  ]);
  assert.equal(graph.length, 3);
  assert.deepEqual(org, organization(site.follow));
});

test('the hub head has its own SEO tags and an absolute og:image', () => {
  const url = `${DOMAIN}/projects/`;
  const html = render(hubContent, 'all');
  const { h1, seo } = hubContent;
  const description = escAttr(seo.description);
  assert.ok(html.includes(`<title>${escText(seo.title || h1)}</title>`));
  assert.ok(html.includes(`<meta name="description" content="${description}" />`));
  assert.ok(html.includes(`<link rel="canonical" href="${url}" />`));
  assert.ok(html.includes(`<meta property="og:url" content="${url}" />`));
  assert.equal(count(html, 'property="og:image"'), 1);
  assert.ok(html.includes(`<meta property="og:image" content="${DOMAIN}${listImage(LIST[0])}">`));
});

test('the hub main has projectsHub and shows the h1 and intro once (LND-137)', () => {
  const html = render(hubContent, 'all');
  const { h1, intro, seo } = hubContent;
  assert.equal(count(html, '<main class="center categoryPage projectsHub">'), 1);
  assert.equal(count(html, '<h1'), 1);
  assert.ok(html.includes(`<h1 class="visually-hidden">${escText(h1)}</h1>`));
  assert.ok(html.includes(`<h2 class="categoryTitle">${escText(h1)}</h2>`));
  assert.ok(html.includes(`<p class="categoryIntro">${escText(intro)}</p>`));
  assert.ok(html.includes(`<title>${escText(seo.title)}</title>`));
  assert.ok(!html.includes(`<title>${escText(h1)}`));
  assert.ok(html.includes(`<meta name="description" content="${escAttr(seo.description)}" />`));
});

test('the 4 category pages have no projectsHub class', () => {
  CATEGORY_KEYS.forEach((cat) => {
    const html = render(fixture(), cat);
    assert.equal(count(html, '<main class="center categoryPage">'), 1, cat);
    assert.ok(!html.includes('projectsHub'), cat);
  });
});

const articles = (html) => html.split('<article class="projectsList__item').slice(1)
  .map((a) => a.split('</article>')[0]);

test('the hub list: a hidden H2, one article per project in project order', () => {
  const html = render(hubContent, 'all');
  assert.equal(count(html, '<section class="projectsList" aria-labelledby="all-projects">'), 1);
  const section = html.split('<section class="projectsList"')[1].split('</section>')[0];
  assert.ok(section.includes('<h2 class="visually-hidden" id="all-projects">All projects</h2>'));
  const rows = articles(html);
  assert.equal(rows.length, LIST.length);
  assert.deepEqual(
    rows.map((a) => a.match(/class="projectsList__media" href="([^"]+)"/)[1]),
    LIST.map((e) => e.url),
  );
  assert.deepEqual(
    rows.map((a) => a.match(/<h3 class="projectsList__name">([^<]*)<\/h3>/)[1]),
    LIST.map((e) => escText(e.name)),
  );
  rows.forEach((a, i) => {
    const e = LIST[i];
    assert.ok(a.includes('<span class="projectsList__view">View project</span>'), e.name);
    assert.ok(a.includes(`<span class="projectsList__loc">${escText(category.place(e.p))}</span>`));
    const num = `${String(i + 1).padStart(2, '0')} / ${LIST.length}`;
    assert.ok(a.includes(`<span>${CATEGORIES[e.cat].label}</span>`), e.name);
    assert.ok(a.includes(`<span>${num}</span>`), e.name);
    assert.ok(a.includes(`alt="${escAttr(category.hubAlt(e))}"`), e.name);
  });
  assert.ok(rows[0].includes(`<span>01 / ${LIST.length}</span>`));
  assert.ok(rows.at(-1).includes(`<span>${LIST.length} / ${LIST.length}</span>`));
  assert.ok(rows[0].includes('<span>Architecture</span>'));
});

test('the hub list: 12 shown, the rest marked for View more', () => {
  const html = render(hubContent, 'all');
  const rows = articles(html);
  rows.forEach((a, i) => assert.equal(a.startsWith(' projectsList__item--more"'), i >= 12, i));
  assert.ok(html.includes('<div class="projectsMore" hidden>'));
  assert.ok(html.includes(`aria-live="polite">12 of ${LIST.length} projects</span>`));
  assert.equal(count(html, 'loading="eager"'), 1);
  assert.equal(count(html, 'fetchpriority="high"'), 1);
  assert.ok(rows[0].includes('fetchpriority="high"'));
  assert.equal(count(html, '<script src="/js/projects-list.js" defer></script>'), 1);
});

test('the hub list: 12 or fewer projects are all shown', () => {
  const html = render(hubContent, 'all', LIST.slice(0, 5));
  assert.equal(articles(html).length, 5);
  assert.ok(!html.includes('projectsList__item--more'));
  assert.ok(html.includes('aria-live="polite">All 5 projects shown</span>'));
  assert.ok(articles(html)[4].includes('<span>05 / 5</span>'));
});

test('place: one line, no empty part, no <br>', () => {
  assert.equal(category.place({ area: 'Palm', region: 'Dubai, UAE' }), 'Palm, Dubai, UAE');
  assert.equal(category.place({ area: '', region: 'Dubai, UAE' }), 'Dubai, UAE');
  assert.equal(category.place({ area: ' ', region: 'X' }), 'X');
  assert.equal(category.place({}), '');
  ['Atelier', 'W44', 'Zephyr'].forEach((name) => {
    const e = LIST.find((x) => x.name === name);
    assert.ok(!category.place(e.p).startsWith(','), name);
  });
});

test('hubAlt: name, type and place; card_alt wins; the page escapes it', () => {
  const e = {
    name: 'A & <B>', cat: 'interior-design', p: { area: 'Palm', region: 'Dubai' },
  };
  assert.equal(category.hubAlt(e), 'A & <B>, interior design project in Palm, Dubai');
  assert.equal(category.hubAlt({ ...e, p: { ...e.p, card_alt: 'Own "alt"' } }), 'Own "alt"');
  const zoya = LIST.find((x) => x.name === 'Zoya');
  const odd = {
    ...zoya, name: 'A & <B>', p: { ...zoya.p, area: 'P & <Q>', card_alt: '' },
  };
  const html = render(hubContent, 'all', [odd]);
  assert.ok(html.includes('alt="A &amp; &lt;B&gt;, architecture project in P &amp; &lt;Q&gt;, '));
  assert.ok(html.includes('<h3 class="projectsList__name">A &amp; &lt;B&gt;</h3>'));
  assert.ok(html.includes('<span class="projectsList__loc">P &amp; &lt;Q&gt;, '));
  const own = render(hubContent, 'all', [{ ...zoya, p: { ...zoya.p, card_alt: 'C & "d"' } }]);
  assert.ok(own.includes('alt="C &amp; &quot;d&quot;"'));
});

test('a hub item without a place has no slash, no place and no "in" in the alt', () => {
  const zoya = LIST.find((x) => x.name === 'Zoya');
  const bare = { ...zoya, p: { ...zoya.p, area: '', region: '' } };
  assert.equal(category.hubAlt(bare), 'Zoya, architecture project');
  const html = render(hubContent, 'all', [bare]);
  assert.ok(html.includes('<h3 class="projectsList__name">Zoya</h3>\n'));
  assert.ok(!html.includes('<span aria-hidden="true">/</span>'));
  assert.ok(!html.includes('projectsList__loc'));
  assert.ok(html.includes('alt="Zoya, architecture project"'));
});

test('the 4 category pages keep their item markup and have no hub list', () => {
  CATEGORY_KEYS.forEach((cat) => {
    const html = render(fixture(), cat);
    assert.ok(!html.includes('projectsList'), cat);
    assert.ok(!html.includes('projects-list.js'), cat);
    assert.equal(count(html, '<div class="project__item">'), names(cat).length, cat);
  });
});
