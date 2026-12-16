const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const category = require('../build/lib/pages/category');
const { PAGES, renderPages } = require('../build/lib/pages');
const {
  loadProjects, CATEGORY_KEYS, inCategory, listImage,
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
  assert.equal(count(html, '<div class="project__item">'), LIST.length);
  const hrefs = [...html.matchAll(/class="project__link" href="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(hrefs, LIST.map((e) => e.url));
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

const cards = (html) => html.split('<div class="project__item">').slice(1);

test('the hub list: a hidden H2 and one card per project, as on Home', () => {
  const html = render(hubContent, 'all');
  assert.equal(count(html, '<h2 class="visually-hidden">All projects</h2>'), 1);
  const rows = cards(html);
  assert.equal(rows.length, LIST.length);
  rows.forEach((row, i) => {
    const e = LIST[i];
    assert.ok(row.includes(`<a class="project__link" href="${escAttr(e.url)}" `
      + `aria-label="${escAttr(e.name)}"></a>`), e.name);
    assert.ok(row.includes('<div class="projAbout">more info</div>'), e.name);
    assert.ok(row.includes(`<h3 class="project__name">${escText(e.name)}</h3>`), e.name);
    assert.ok(row.includes(category.location(e.p)), e.name);
    assert.ok(row.includes('<div class="projectPL"></div>'), e.name);
    assert.ok(row.includes(`alt="${escAttr(category.hubAlt(e))}"`), e.name);
  });
  assert.equal(count(html, 'loading="eager"'), 1);
  assert.equal(count(html, 'fetchpriority="high"'), 1);
  assert.ok(rows[0].includes('fetchpriority="high"'));
});

test('the hub has the 5 explore slides between the list and the dots (LND-140)', () => {
  const html = render(hubContent, 'all');
  const block = html.split('<section class="explore"')[1].split('</section>')[0];
  assert.ok(html.indexOf('class="projectsMore"') < html.indexOf('<section class="explore"'));
  assert.ok(html.indexOf('<section class="explore"') < html.indexOf('class="new--decor"'));
  assert.match(block, /<h2 [^>]*>Explore by category<\/h2>/);
  const slides = block.split('<a class="explore__slide"').slice(1);
  assert.equal(slides.length, 5);
  hubContent.explore.forEach((e, i) => {
    assert.ok(slides[i].startsWith(` href="${e.link}"`), e.title);
    assert.ok(slides[i].includes(`<h3 class="explore__title">${escText(e.title)}</h3>`), e.title);
    assert.ok(slides[i].includes(`<p>${escText(e.text)}</p>`), e.title);
    assert.ok(slides[i].includes('loading="lazy"'), e.title);
  });
  assert.ok(block.includes('<a class="explore__cta" href="/contact/">'));
  CATEGORY_KEYS.forEach((cat) => assert.ok(!render(fixture(), cat).includes('explore'), cat));
});

test('the hub escapes the text of the explore slides', () => {
  const [first, ...rest] = hubContent.explore;
  const explore = [{ ...first, title: 'A & <b>', text: '<i>"x"</i>' }, ...rest];
  const html = render({ ...hubContent, explore }, 'all');
  assert.ok(html.includes('<h3 class="explore__title">A &amp; &lt;b&gt;</h3>'));
  assert.ok(html.includes('aria-label="A &amp; &lt;b&gt;"'));
  assert.ok(!html.includes('<i>'));
});

test('the hub list: View more with its step, then the dots of Home', () => {
  const html = render(hubContent, 'all');
  assert.ok(html.includes('<div class="projectsMore" data-step="12" hidden>'));
  assert.equal(count(html, '<div class="new--decor">'), 1);
  assert.equal(count(html, '<script src="/js/projects-list.js" defer></script>'), 1);
});

test('the hub sidebar lists the project types in the order of Home', () => {
  const side = render(hubContent, 'all').split('aria-label="Project types">')[1].split('</nav>')[0];
  assert.ok(side.includes('<a class="categoryActive" aria-current="page">All</a>'));
  assert.deepEqual([...side.matchAll(/<a href="([^"]+)">([^<]+)<\/a>/g)].map((m) => [m[1], m[2]]), [
    ['/projects/architecture/', 'Architecture'], ['/projects/master-planning/', 'Master Planning'],
    ['/projects/interior-design/', 'Interior Design'], ['/projects/landscape/', 'Landscape'],
  ]);
  assert.ok(render(hubContent, 'all').includes(`(Projects ${LIST.length})</span>`));
  CATEGORY_KEYS.forEach((cat) => assert.ok(!render(fixture(), cat).includes('hubTypes'), cat));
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
  assert.ok(html.includes('<h3 class="project__name">A &amp; &lt;B&gt;</h3>'));
  assert.ok(html.includes('P &amp; &lt;Q&gt; <br>'));
  const own = render(hubContent, 'all', [{ ...zoya, p: { ...zoya.p, card_alt: 'C & "d"' } }]);
  assert.ok(own.includes('alt="C &amp; &quot;d&quot;"'));
});

test('a hub item without a place has no "in" in the alt', () => {
  const zoya = LIST.find((x) => x.name === 'Zoya');
  const bare = { ...zoya, p: { ...zoya.p, area: '', region: '' } };
  assert.equal(category.hubAlt(bare), 'Zoya, architecture project');
  const html = render(hubContent, 'all', [bare]);
  assert.ok(html.includes('alt="Zoya, architecture project"'));
});

test('the 4 category pages keep their item markup and have no hub list', () => {
  CATEGORY_KEYS.forEach((cat) => {
    const html = render(fixture(), cat);
    assert.ok(!html.includes('projAbout'), cat);
    assert.ok(!html.includes('projects-list.js'), cat);
    assert.equal(count(html, '<div class="project__item">'), names(cat).length, cat);
  });
});

test('the hub and the category pages have no film opening', () => {
  assert.ok(!render(hubContent, 'all').includes('film'));
  CATEGORY_KEYS.forEach((cat) => assert.ok(!render(fixture(), cat).includes('film'), cat));
});
