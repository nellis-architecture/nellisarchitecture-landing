const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const privacy = require('../build/lib/pages/privacy');

const { checkFileDays } = privacy;
const studio = require('../build/lib/pages/studio');
const people = require('../build/lib/pages/people');
const homePage = require('../build/lib/pages/');
const project = require('../build/lib/pages/project');
const {
  PAGES, renderPages, readContent, readSite, validateSite,
} = require('../build/lib/pages');
const { loadProjects } = require('../build/lib/projects');
const { markdownPage } = require('../build/lib/markdown');
const { escText, escAttr } = require('../build/lib/html');
const { loadPosts } = require('../build-news');

const ROOT = path.join(__dirname, '..');
const renderProject = (entry, site) => project.render(entry, {
  site, projects: loadProjects(ROOT),
});
const count = (s, sub) => s.split(sub).length - 1;
const POSTS = loadPosts(path.join(ROOT, 'content', 'news'));

const REGISTRY = [
  'index.html', 'studio/index.html',
  'studio/architecture-design/index.html', 'studio/interior-design/index.html',
  'studio/landscape-architecture/index.html', 'studio/master-planning/index.html',
  'studio/villa-renovation/index.html',
  'people/index.html', 'privacy/index.html',
  'projects/index.html', 'contact/index.html',
  'projects/architecture/index.html', 'projects/interior-design/index.html',
  'projects/landscape/index.html', 'projects/master-planning/index.html',
];
/* The registry pages only: the list must not change when content/landing/ gets a file. */
const registryPages = () => renderPages(ROOT, undefined, null, undefined, []);

test('renderPages writes each page to its folder and fills every token', () => {
  const pages = registryPages();
  assert.deepEqual(pages.map((p) => p.file), REGISTRY);
  pages.forEach((p) => {
    assert.ok(!p.html.includes('{{'), p.file);
  });
});

test('a noindex file in content/landing/ stays out of the registry test render', (t) => {
  const dir = path.join(ROOT, 'content', 'landing');
  const file = path.join(dir, 'x.md');
  const { existsSync, readdirSync, readFileSync } = fs;
  t.mock.method(fs, 'existsSync', (p) => p === dir || existsSync(p));
  t.mock.method(fs, 'readdirSync', (p, o) => (p === dir ? ['x.md'] : readdirSync(p, o)));
  t.mock.method(fs, 'readFileSync', (p, o) => (
    p === file ? '---\nslug: x\nh1: X\nnoindex: true\n---\nText\n' : readFileSync(p, o)
  ));
  const noindex = renderPages(ROOT).filter((p) => p.noindex).map((p) => p.file);
  assert.deepEqual(noindex, ['x/index.html']);
  const pages = registryPages();
  assert.deepEqual(pages.map((p) => p.file), REGISTRY);
  pages.forEach((p) => assert.equal(p.noindex, false, p.file));
});

test('the 5 Studio service pages: breadcrumb, own SEO, a link to their projects', () => {
  const pages = renderPages(ROOT);
  const studioHtml = pages.find((p) => p.file === 'studio/index.html').html;
  [['architecture-design', 'architecture'], ['interior-design', 'interior-design'],
    ['landscape-architecture', 'landscape'], ['master-planning', 'master-planning'],
    ['villa-renovation', 'architecture']]
    .forEach(([slug, cat]) => {
      const { html } = pages.find((p) => p.file === `studio/${slug}/index.html`);
      const content = readContent(ROOT, `studio-${slug}`);
      const canonical = `https://nellisarchitecture.com/studio/${slug}/`;
      assert.ok(html.includes('<a href="/studio/">Studio</a>'), slug);
      assert.ok(html.includes(`<h1>${escText(content.title)}</h1>`), slug);
      assert.ok(html.includes(`<link rel="canonical" href="${canonical}"`), slug);
      assert.ok(html.includes(`<a href="/projects/${cat}/">`), slug);
      assert.ok(content.seo.title.length <= 60, slug);
      assert.ok(content.seo.title.endsWith('| Nellis Architecture'), slug);
      const len = content.seo.description.length;
      assert.ok(len >= 150 && len <= 160, `${slug} ${len}`);
      const raw = html.match(/<script type="application\/ld\+json"[^>]*>(.*?)<\/script>/)[1];
      const crumbs = JSON.parse(raw)['@graph'].find((n) => n['@type'] === 'BreadcrumbList');
      const names = crumbs.itemListElement.map((c) => c.name);
      assert.deepEqual(names, ['Home', 'Studio', content.title], slug);
      assert.ok(studioHtml.includes(`<a href="/studio/${slug}/"`), `Studio links ${slug}`);
    });
});

const NAV_PROJECTS = /<a href="([^"]*)" class="projectPage"[^>]*>Projects</g;

function assertNav(html, name) {
  const hrefs = [...html.matchAll(NAV_PROJECTS)].map((m) => m[1]);
  assert.ok(hrefs.length > 0, name);
  hrefs.forEach((h) => assert.equal(h, '/projects/', name));
  assert.match(html, /<a href="\/" class="logo">/, name);
}

test('every page links the nav Projects item to /projects/ and the logo to /', () => {
  const pages = renderPages(ROOT, undefined, POSTS);
  assert.ok(pages.some((p) => p.file === 'news/index.html'));
  pages.forEach((p) => assertNav(p.html, p.file));
  const [entry] = loadProjects(ROOT);
  const siteFile = path.join(ROOT, 'content', 'pages', 'site.json');
  const site = JSON.parse(fs.readFileSync(siteFile, 'utf8'));
  assertNav(renderProject(entry, site), entry.url);
  const news = fs.readFileSync(path.join(ROOT, 'news', POSTS[0].slug, 'index.html'), 'utf8');
  assertNav(news, `news/${POSTS[0].slug}/`);
});

const NAV_CONTACT = /<a href="([^"]*)" class="contactPage"[^>]*>Contact</g;

function assertContact(html, name) {
  const hrefs = [...html.matchAll(NAV_CONTACT)].map((m) => m[1]);
  assert.ok(hrefs.length > 0, name);
  hrefs.forEach((h) => assert.equal(h, '/contact/', name));
  assert.ok(!html.includes('Contect.addEventListener'), name);
}

test('every page links the nav Contact item to /contact/ with no click handler', () => {
  renderPages(ROOT, undefined, POSTS).forEach((p) => assertContact(p.html, p.file));
  const [entry] = loadProjects(ROOT);
  const siteFile = path.join(ROOT, 'content', 'pages', 'site.json');
  const site = JSON.parse(fs.readFileSync(siteFile, 'utf8'));
  assertContact(renderProject(entry, site), entry.url);
  const news = fs.readFileSync(path.join(ROOT, 'news', POSTS[0].slug, 'index.html'), 'utf8');
  assertContact(news, `news/${POSTS[0].slug}/`);
});

test('no page nests an <li> inside an <a>', () => {
  const [entry] = loadProjects(ROOT);
  const pages = renderPages(ROOT, undefined, POSTS).map((p) => [p.file, p.html]);
  pages.push([entry.url, renderProject(entry, readSite(ROOT))]);
  const news = fs.readFileSync(path.join(ROOT, 'news', POSTS[0].slug, 'index.html'), 'utf8');
  pages.push([`news/${POSTS[0].slug}/`, news]);
  pages.forEach(([name, html]) => assert.doesNotMatch(html, /<a\b[^>]*>\s*<li\b/, name));
});

test('every footer office address has the office phone link under it (LND-120)', () => {
  const [entry] = loadProjects(ROOT);
  const pages = renderPages(ROOT, undefined, POSTS).map((p) => [p.file, p.html]);
  pages.push([entry.url, renderProject(entry, readSite(ROOT))]);
  const news = fs.readFileSync(path.join(ROOT, 'news', POSTS[0].slug, 'index.html'), 'utf8');
  pages.push([`news/${POSTS[0].slug}/`, news]);
  const { phone } = readSite(ROOT);
  const link = `<a class="discription" href="tel:+${phone.replace(/\D/g, '')}">${phone}</a>`;
  pages.forEach(([name, html]) => {
    const offices = html.match(/<span class="name">Offices:<\/span>[\s\S]*?<\/div>/g) || [];
    assert.ok(offices.length > 0, name);
    offices.forEach((block) => assert.ok(block.includes(link), name));
  });
});

test('renderPages output has no relative asset or page links', () => {
  renderPages(ROOT, undefined, POSTS).forEach((p) => {
    assert.doesNotMatch(p.html, /(src|href)=["']wp-content\//, p.file);
    assert.doesNotMatch(p.html, /url\(["']?wp-content\//, p.file);
    assert.doesNotMatch(p.html, /href=["'][^"'/:#]*\.html/, p.file);
    assert.doesNotMatch(p.html, /(src|href|data-src)=["'][^"']*%3F/i, p.file);
  });
});

test('404.html links only to absolute paths, anchors or full URLs', () => {
  const html = fs.readFileSync(path.join(ROOT, '404.html'), 'utf8');
  const refs = [...html.matchAll(/(?:src|href)=["']([^"']*)["']|url\(["']?([^"')]*)/g)]
    .map((m) => m[1] || m[2]);
  assert.ok(refs.length > 0);
  refs.forEach((ref) => assert.match(ref, /^(\/|#|https?:|data:)/, ref));
});

const img = (name) => ({
  src: `/wp-content/uploads/pages/${name}.png`, alt: `${name} "alt"`, width: 10, height: 20,
});

function studioFixture() {
  return {
    h1: 'Hidden H1',
    intro: {
      title: 'Intro <T> "q"',
      subtitle: 'Sub & title',
      photo: img('photo'),
      quote: 'Line one\nLine two',
      quote_author: 'Author $&',
      paragraphs: ['Para one', 'Para two'],
      big_image: img('big'),
    },
    services: {
      title: 'Services T',
      button: 'Go',
      items: [{ title: 'Svc A', link: 'index.html#a b' }, { title: 'Svc B', link: 'x"y' }],
    },
    values: {
      title: 'Values T',
      items: [{ title: 'VAL A', text: 'Text a & b' }, { title: 'VAL B', text: 'Text b' }],
    },
    founder: {
      title: 'Founder T',
      quote: '"Quote"',
      photo: img('founder'),
      label: 'Label',
      name: 'Name',
      bio: 'Bio',
      text: 'Text',
    },
  };
}

test('studio render puts each value in its places', () => {
  const siteFile = path.join(ROOT, 'content', 'pages', 'site.json');
  const site = JSON.parse(fs.readFileSync(siteFile, 'utf8'));
  const html = studio.render(studioFixture(), {
    site, page: { slug: 'x' },
  });
  assert.ok(!html.includes('{{'));
  assert.ok(html.includes('<h1 class="visually-hidden">Hidden H1</h1>'));
  assert.ok(html.includes('site-containerStudioPageIn Intro &lt;T&gt; &quot;q&quot;">'));
  assert.ok(html.includes('FirstBlockLink">Intro &lt;T&gt; "q"</a>'));
  assert.ok(html.includes('<h1>Intro &lt;T&gt; "q"</h1>'));
  ['Services T', 'Values T', 'Founder T'].forEach((t) => {
    assert.equal(count(html, `>${t}</a>`), 1, t);
    assert.equal(count(html, `>${t}</h2>`), 1, t);
  });
  assert.equal(count(html, '<h3>VAL A:</h3>'), 2);
  assert.equal(count(html, 'Text a &amp; b'), 2);
  assert.equal(count(html, '        Para one      </p>'), 2);
  assert.equal(count(html, '        Para two      </p>'), 2);
  assert.ok(html.includes('Line one<br>Line two        <br /><br />-Author $&amp;      </div>'));
  assert.ok(html.includes('<span>Sub &amp; title</span>'));
  assert.ok(html.includes('href="index.html#a b"'));
  assert.ok(html.includes('href="x&quot;y"'));
  assert.equal(count(html, '                Go\n'), 2);
  assert.ok(html.includes('<img class="photo1" src="/wp-content/uploads/pages/founder.png" '
    + 'alt="founder &quot;alt&quot;" decoding="async" loading="lazy"'));
  assert.ok(html.includes('<img src="/wp-content/uploads/pages/photo.png" '
    + 'alt="photo &quot;alt&quot;" decoding="async" loading="eager" fetchpriority="high"'));
  assert.ok(html.includes('src="/wp-content/uploads/pages/big.png"'));
  assert.equal(count(html, 'fetchpriority="high"'), 1);
  assert.ok(html.includes('href="/news/" class="newsPage"'));
  assert.ok(html.includes(`${' '.repeat(16)}<div class="partner">`));
  assert.ok(html.includes('"Quote"      </p>'));
});

test('quoteLines joins lines with <br>, escapes and trims', () => {
  assert.equal(studio.quoteLines('a\r\nb'), 'a<br>b');
  assert.equal(studio.quoteLines('only'), 'only');
  assert.equal(studio.quoteLines('\na\n\nb\n'), 'a<br><br>b');
  assert.equal(studio.quoteLines('<a> & b'), '&lt;a&gt; &amp; b');
  assert.equal(studio.quoteLines(undefined), '');
});

test('values indents the first item and the next items as the theme loop does', () => {
  const items = [{ title: 'A', text: 'x' }, { title: 'B', text: 'y' }];
  const lines = studio.values(items, 20, 22, 12).split('\n');
  assert.deepEqual(lines, [
    `${' '.repeat(20)}<div class="sprintLine__item">`,
    `${' '.repeat(14)}<h3>A:</h3>`,
    `${' '.repeat(14)}<p>`,
    `${' '.repeat(16)}x${' '.repeat(14)}</p>`,
    `${' '.repeat(12)}</div>`,
    `${' '.repeat(22)}<div class="sprintLine__item">`,
    `${' '.repeat(14)}<h3>B:</h3>`,
    `${' '.repeat(14)}<p>`,
    `${' '.repeat(16)}y${' '.repeat(14)}</p>`,
    `${' '.repeat(12)}</div>`,
  ]);
  assert.equal(studio.values([], 20, 22, 12), '');
});

test('services renders one block per item and nothing for an empty list', () => {
  const html = studio.services({ button: 'Go', items: [{ title: 'A', link: 'a' }] });
  assert.ok(html.startsWith(`${' '.repeat(16)}<a href="a" class="SechondBlock__project_container">`
    + '\n            <div'));
  assert.ok(html.endsWith(`${' '.repeat(10)}</a>`));
  assert.equal(studio.services({ button: 'Go', items: [] }), '');
});

function peopleFixture(list) {
  return {
    h1: 'Hidden & H1',
    intro: { title: 'People <T>', paragraphs: ['Para one', 'Para "two"'], image: img('team') },
    people: list,
  };
}

const person = (n) => ({
  name: `Name ${n}`, role: `Role ${n}`, photo: img(`p${n}`), bio: `Bio ${n}`,
});

test('people render puts each value in its places', () => {
  const site = readSite(ROOT);
  const bio = 'Line one & $& "q"\n\nLine <two>';
  const list = [person(1), { ...person(2), name: 'Ann $&', bio }, person(3)];
  const html = people.render(peopleFixture(list), {
    site, page: { slug: 'x' },
  });
  assert.ok(!html.includes('{{'));
  assert.ok(html.includes('<h1 class="visually-hidden">Hidden &amp; H1</h1>'));
  assert.ok(html.includes('<h1>People &lt;T&gt;</h1>'));
  assert.ok(html.includes('          Para "two"        </p>'));
  assert.ok(html.includes('src="/wp-content/uploads/pages/team.png" '
    + 'alt="team &quot;alt&quot;" decoding="async" loading="eager" fetchpriority="high"'));
  assert.equal(count(html, 'fetchpriority="high"'), 1);
  assert.ok(html.includes('href="/news/" class="newsPage"'));
  assert.ok(html.includes(`\n${' '.repeat(14)}<div class="partner">`));
  assert.ok(!html.includes(`${' '.repeat(16)}<div class="partner">`));
  assert.equal(count(html, '<div class="accord__item">'), 3);
  assert.ok(html.indexOf('Name 1') < html.indexOf('Ann $&amp;'));
  assert.ok(html.indexOf('Ann $&amp;') < html.indexOf('Name 3'));
  assert.ok(html.includes('<span class="accord__itemDol">Role 2</span>'));
  assert.ok(html.includes('Line one &amp; $&amp; "q"\n\nLine &lt;two&gt;          </div>'));
  assert.ok(html.includes('src="/wp-content/uploads/pages/p3.png" '
    + 'alt="p3 &quot;alt&quot;"'));
});

test('people renders items with the theme separator and nothing for an empty list', () => {
  const html = people.people([person(1), person(2)]);
  assert.ok(html.startsWith(`${' '.repeat(8)}<div class="accord__item">`));
  assert.ok(html.includes('        </div>\n\n\n      \n        <div class="accord__item">'));
  assert.ok(html.endsWith(`${' '.repeat(8)}</div>`));
  assert.equal(people.people([]), '');
});

test('people render works with no people', () => {
  const site = readSite(ROOT);
  const html = people.render(peopleFixture([]), {
    site, page: { slug: 'x' },
  });
  assert.ok(!html.includes('{{'));
  assert.equal(count(html, '<div class="accord__item">'), 0);
  assert.ok(html.includes('<section class="PeopleAccord">'));
});

test('studio render adds a filled image title and nothing for an empty title', () => {
  const opts = { site: readSite(ROOT), page: { slug: 'x' } };
  const content = studioFixture();
  content.founder.photo.title = 'Founder "t"';
  content.intro.photo.title = 'Photo t';
  const html = studio.render(content, opts);
  assert.ok(html.includes('alt="founder &quot;alt&quot;" title="Founder &quot;t&quot;" '
    + 'decoding="async"'));
  assert.ok(html.includes('alt="photo &quot;alt&quot;" title="Photo t" '));
  content.founder.photo.title = ' ';
  assert.ok(studio.render(content, opts)
    .includes('alt="founder &quot;alt&quot;" decoding="async"'));
  assert.ok(!studio.render(studioFixture(), opts).includes(' title='));
});

test('people render adds a filled person photo title', () => {
  const list = [{ ...person(1), photo: { ...img('p1'), title: 'P1 t' } }];
  const html = people.render(peopleFixture(list), {
    site: readSite(ROOT), page: { slug: 'x' },
  });
  assert.ok(html.includes('alt="p1 &quot;alt&quot;" title="P1 t" '));
});

test('intro renders one <p> per paragraph and escapes text', () => {
  assert.equal(people.intro(['a & b']), '        <p>\n          a &amp; b        </p>');
  assert.equal(
    people.intro(['a', 'b']),
    '        <p>\n          a        </p>\n        <p>\n          b        </p>',
  );
  assert.equal(people.intro([]), '');
});

['index-projects', 'current-project', 'grid-item', 'filter-item'].forEach((name) => {
  test(`${name} partial closes every div it opens`, () => {
    const html = fs.readFileSync(path.join(ROOT, `build/lib/partials/${name}.html`), 'utf8');
    const matches = (re) => (html.match(re) || []).length;
    assert.equal(matches(/<div[\s>]/g), matches(/<\/div>/g));
  });
});

const OK_NAV = [{ label: 'Projects', link: '/projects/' }];
const OK_FOLLOW = [{ label: 'Instagram', link: 'https://www.instagram.com/nellis.architecture/' }];
const siteOf = (over) => ({ nav: OK_NAV, follow: OK_FOLLOW, ...over });

const navErrors = (nav) => validateSite(siteOf({ nav }));
const followErrors = (follow) => validateSite(siteOf({ follow }));
const NOT_A_LINK = ['nav[0]: "link" must start with / or http(s)://'];
const NOT_AN_OBJECT = ['nav[0]: expected an object with "label" and "link"'];

test('validateSite accepts the site.json of the repo', () => {
  assert.deepEqual(validateSite(readSite(ROOT)), []);
  assert.deepEqual(validateSite(siteOf()), []);
  assert.deepEqual(navErrors([{ label: ' X ', link: ' /projects/ ' }]), []);
});

test('validateSite refuses a missing or empty nav', () => {
  assert.deepEqual(validateSite(siteOf({ nav: [] })), ['nav: expected a non-empty array']);
  assert.deepEqual(validateSite(siteOf({ nav: 'x' })), ['nav: expected a non-empty array']);
  assert.deepEqual(validateSite({ follow: OK_FOLLOW }), ['nav: expected a non-empty array']);
});

test('validateSite refuses a missing or empty follow', () => {
  assert.deepEqual(validateSite(siteOf({ follow: [] })), ['follow: expected a non-empty array']);
  assert.deepEqual(validateSite({ nav: OK_NAV }), ['follow: expected a non-empty array']);
});

test('validateSite refuses an empty label', () => {
  assert.deepEqual(navErrors([{ label: ' ', link: '/x/' }]), ['nav[0]: "label" is empty']);
  assert.deepEqual(followErrors([{ link: 'https://e.com/' }]), ['follow[0]: "label" is empty']);
});

test('validateSite refuses an empty link', () => {
  assert.deepEqual(navErrors([{ label: 'X', link: ' ' }]), ['nav[0]: "link" is empty']);
  assert.deepEqual(followErrors([{ label: 'X' }]), ['follow[0]: "link" is empty']);
});

test('validateSite refuses a link that is not a path or an http(s) URL', () => {
  ['projects/', '//x/', 'ftp://x', '/a b/', '/x/../y/', 'mailto:a@b.c'].forEach((link) => {
    assert.deepEqual(navErrors([{ label: 'X', link }]), NOT_A_LINK, link);
  });
});

test('validateSite refuses an item that is not an object', () => {
  assert.deepEqual(navErrors([null]), NOT_AN_OBJECT);
  assert.deepEqual(followErrors(['x']), ['follow[0]: expected an object with "label" and "link"']);
});

test('readSite throws one error that names content/pages/site.json and the item', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'site-'));
  const file = path.join(dir, 'content', 'pages', 'site.json');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const bad = siteOf({ nav: [...OK_NAV, ...OK_NAV, { label: ' ', link: '/x/' }] });
  fs.writeFileSync(file, JSON.stringify(bad));
  assert.throws(() => readSite(dir), {
    message: 'content/pages/site.json:\nnav[2]: "label" is empty',
  });
  fs.writeFileSync(file, JSON.stringify(siteOf({ nav: [null] })));
  assert.throws(() => readSite(dir), {
    message: 'content/pages/site.json:\nnav[0]: expected an object with "label" and "link"',
  });
  assert.deepEqual(readSite(ROOT).nav.length, 6);
  fs.rmSync(dir, { recursive: true });
});

test('readSite trims the labels and the links, so no raw value reaches a renderer', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'site-'));
  fs.mkdirSync(path.join(dir, 'content', 'pages'), { recursive: true });
  const padded = siteOf({
    nav: [{ label: ' X ', link: ' /projects/ ' }],
    follow: [{ label: ' I ', link: ' https://e.com/ ' }],
  });
  fs.writeFileSync(path.join(dir, 'content', 'pages', 'site.json'), JSON.stringify(padded));
  const site = readSite(dir);
  assert.deepEqual(site.nav, [{ label: 'X', link: '/projects/' }]);
  assert.deepEqual(site.follow, [{ label: 'I', link: 'https://e.com/' }]);
  fs.rmSync(dir, { recursive: true });
});

const NO_RESULT = '<span class="noResult">No result</span>';

function assertNoResult(html, name) {
  assert.equal(count(html, 'noResult'), 1, name);
  assert.equal(count(html, NO_RESULT), 1, name);
}

test('a .md page: the first "# " line is the title, flat front matter becomes seo', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'page-'));
  fs.mkdirSync(path.join(dir, 'content', 'pages'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'content', 'pages', 'x.md'), '---\nh1: "Privacy & <Policy>"\n'
    + 'seo_title: \'Privacy "Policy" | Data & <User>\'\nnoindex: false\n---\n\n'
    + '# Privacy "policy" & <b>\n\nWe respect your privacy\n');
  const page = readContent(dir, 'x');
  assert.equal(page.title, 'Privacy "policy" & <b>');
  assert.equal(page.h1, 'Privacy & <Policy>');
  assert.equal(page.body, 'We respect your privacy');
  assert.equal(page.seo.title, 'Privacy "Policy" | Data & <User>');
  assert.equal(page.seo.noindex, false);
  fs.rmSync(dir, { recursive: true });
  assert.equal(readContent(ROOT, 'privacy').seo.noindex, false);
  const cms = markdownPage({ h1: 'H', noindex: true, seo_title: 'S' }, '# T\n\nText\n\n## A');
  assert.deepEqual(cms, {
    h1: 'H',
    title: 'T',
    body: 'Text\n\n## A',
    seo: {
      title: 'S', og_title: '', description: '', canonical: '', noindex: true, schema: '',
    },
  });
  assert.equal(markdownPage({}, 'No heading').title, '');
  assert.equal(markdownPage({ noindex: 'true' }, '').seo.noindex, true);
  assert.equal(markdownPage({}, '\n# T\n\nText').title, 'T', 'the CMS preview body');
});

test('checkFileDays: the privacy text must state the file_days value as a whole number', () => {
  ['Files are deleted after 90 days.', '90 days', 'kept 90 days, then'].forEach((body) => {
    assert.doesNotThrow(() => checkFileDays(body, 90), body);
  });
  const named = /privacy\.md must state 90 days.*site\.json/;
  ['after 190 days', 'after 900 days', 'after 60 days', 'after 90 dayss', '', undefined]
    .forEach((body) => {
      assert.throws(() => checkFileDays(body, 90), named, body);
    });
  assert.doesNotThrow(() => checkFileDays('after 1 days', 1));
});

test('the privacy body is markdown: sections with ids, a Contents list that links to each', () => {
  const { html } = renderPages(ROOT).find((p) => p.file === 'privacy/index.html');
  const ids = [...html.matchAll(/<h2 id="([^"]+)">/g)].map((m) => m[1]);
  const links = [...html.matchAll(/<a href="#([^"]+)">/g)].map((m) => m[1]);
  assert.ok(ids.length > 10, String(ids.length));
  assert.deepEqual(links, ids.filter((id) => id !== 'contents'));
  assert.ok(html.includes('<a href="mailto:hello@nellisarchitecture.com">'));
  assert.doesNotMatch(html, /<br><br>|##|\]\(/);
  assert.equal(count(html, '<ul>'), 5);
});

test('the privacy page names Cloudflare, Google Analytics and the file retention days', () => {
  const site = readSite(ROOT);
  const { html } = renderPages(ROOT).find((p) => p.file === 'privacy/index.html');
  ['run on Cloudflare infrastructure', 'Google Analytics', `after ${site.forms.file_days} days`]
    .forEach((s) => assert.ok(html.includes(s), s));
  assert.doesNotMatch(html, /Netlify|outside your country of residence/);
  const other = { ...site, forms: { ...site.forms, file_days: site.forms.file_days + 1 } };
  const content = readContent(ROOT, 'privacy');
  const page = { slug: 'privacy' };
  assert.throws(() => privacy.render(content, { site: other, page }), /must state/);
});

test('the privacy page: meta, og and JSON-LD description are the one English value', () => {
  const { html } = renderPages(ROOT).find((p) => p.file === 'privacy/index.html');
  const { description } = readContent(ROOT, 'privacy').seo;
  assert.match(description, /^Read the Nellis Architecture privacy policy/);
  assert.ok(html.includes(`<meta name="description" content="${escAttr(description)}" />`));
  assert.ok(html.includes(`<meta property="og:description" content="${escAttr(description)}" />`));
  const ld = JSON.parse(html.match(/<script type="application\/ld\+json"[^>]*>(.*?)<\/script>/)[1]);
  assert.equal(ld['@graph'].find((n) => n['@type'] === 'WebPage').description, description);
  assert.ok(!html.includes('Lees het'));
});

test('the privacy page heading and breadcrumb say Privacy Policy', () => {
  const { html } = renderPages(ROOT).find((p) => p.file === 'privacy/index.html');
  const { h1 } = readContent(ROOT, 'privacy');
  assert.notEqual(h1.trim(), '');
  assert.ok(html.includes(`<h1 class="visually-hidden">${escText(h1)}</h1>`));
  const ld = html.match(/<script type="application\/ld\+json"[^>]*>(.*?)<\/script>/)[1];
  const crumbs = JSON.parse(ld)['@graph'].find((n) => n['@type'] === 'BreadcrumbList');
  assert.deepEqual(crumbs.itemListElement.map((i) => i.name), ['Home', 'Privacy Policy']);
  assert.ok(!html.includes('Political'));
});

test('every page carries one well-formed "No result" span in the nav search', () => {
  renderPages(ROOT, undefined, POSTS).forEach((p) => assertNoResult(p.html, p.file));
  const [entry] = loadProjects(ROOT);
  const site = readSite(ROOT);
  assertNoResult(renderProject(entry, site), entry.url);
  const news = fs.readFileSync(path.join(ROOT, 'build', 'news-template.html'), 'utf8');
  assertNoResult(news, 'news-template.html');
});

test('every page takes the mailto links from site.json and the year from the build', () => {
  const site = readSite(ROOT);
  const changed = {
    ...site,
    forms: {
      ...site.forms,
      contact: { ...site.forms.contact, email: 'a@x.test' },
      skills: { ...site.forms.skills, email: 'b@x.test' },
    },
  };
  const projects = loadProjects(ROOT);
  const pages = PAGES.map((p) => [p.slug, p.module.render(p.data || readContent(ROOT, p.content), {
    site: changed, page: p, root: ROOT, projects, posts: POSTS,
  })]);
  pages.push([projects[0].url, project.render(projects[0], {
    site: changed, projects,
  })]);
  const copyright = `© Nellis Architecture ${new Date().getUTCFullYear()}`;
  pages.forEach(([name, page]) => {
    /* The privacy text is CMS content: its own address is not part of the page chrome. */
    const html = page.replace(/<div class="policyContent"[\s\S]*?<\/div>/, '');
    ['a@x.test', 'b@x.test'].forEach((email) => {
      assert.ok(html.includes(`mailto:${email}"`), `${name} ${email}`);
      assert.match(html, new RegExp(`>\\s*${email}</a`), `${name} ${email}`);
    });
    assert.doesNotMatch(html, /mailto:(hello|people)@|>\s*(hello|people)@[^<]*<\/a/, name);
    assert.ok(html.includes(copyright), name);
  });
});

test('no partial and no news template has a fixed footer email or copyright year', () => {
  const dir = path.join(ROOT, 'build', 'lib', 'partials');
  const files = fs.readdirSync(dir).map((f) => path.join(dir, f))
    .concat(path.join(ROOT, 'build', 'news-template.html'));
  files.forEach((f) => {
    const html = fs.readFileSync(f, 'utf8');
    assert.doesNotMatch(html, /(hello|people)@nellisarchitecture\.com/, f);
    assert.doesNotMatch(html, /Nellis Architecture \d{4}/, f);
  });
});

test('every footer links Privacy policy to /privacy/ and Got skills to the skills email', () => {
  const site = readSite(ROOT);
  const [entry] = loadProjects(ROOT);
  const pages = renderPages(ROOT, undefined, POSTS).map((p) => [p.file, p.html]);
  pages.push([entry.url, renderProject(entry, site)]);
  pages.forEach(([name, html]) => {
    assert.ok(!html.includes('href="/#">Privacy policy'), name);
    const skills = [...html.matchAll(/Got skills\?<\/span>[\s\S]*?mailto:([^"]+)"/g)];
    assert.ok(skills.length > 0, name);
    skills.forEach((m) => assert.equal(m[1], site.forms.skills.email, name));
  });
});

test('every footer links FAQ to /faq/ in a new tab (LND-147)', () => {
  const site = readSite(ROOT);
  const [entry] = loadProjects(ROOT);
  const pages = renderPages(ROOT, undefined, POSTS).map((p) => [p.file, p.html]);
  pages.push([entry.url, renderProject(entry, site)]);
  const template = path.join(ROOT, 'build', 'news-template.html');
  pages.push([template, fs.readFileSync(template, 'utf8')]);
  const link = /<div class="polit">\s*<a href="\/faq\/" target="_blank">FAQ<\/a>/g;
  pages.forEach(([name, html]) => {
    const footers = html.match(/<div class="polit">/g) || [];
    const faq = html.match(link) || [];
    assert.ok(footers.length > 0, name);
    assert.equal(faq.length, footers.length, name);
  });
});

test('every page menu has FAQ after Contact (LND-147)', () => {
  const site = readSite(ROOT);
  const [entry] = loadProjects(ROOT);
  const pages = renderPages(ROOT, undefined, POSTS).map((p) => [p.file, p.html]);
  pages.push([entry.url, renderProject(entry, site)]);
  const menu = new RegExp('href="/contact/"[^>]*>Contact</a>\\s*</li>\\s*'
    + '<li class="nav-item">\\s*<a href="/faq/"[^>]*>FAQ</a>');
  pages.forEach(([name, html]) => assert.match(html, menu, name));
});

test('no page and no news template has an empty phone link', () => {
  const site = readSite(ROOT);
  const [entry] = loadProjects(ROOT);
  const pages = renderPages(ROOT, undefined, POSTS).map((p) => [p.file, p.html]);
  pages.push([entry.url, renderProject(entry, site)]);
  const news = fs.readFileSync(path.join(ROOT, 'build', 'news-template.html'), 'utf8');
  pages.push(['news-template.html', news]);
  pages.forEach(([name, html]) => assert.ok(!html.includes('href="tel:"'), name));
});

test('a CMS schema adds one block after the generated one; project pages stay unchanged', () => {
  const site = readSite(ROOT);
  const content = readContent(ROOT, 'privacy');
  const page = { slug: 'privacy', content: 'privacy' };
  const plain = privacy.render(content, { site, page });
  const html = privacy.render(
    { ...content, seo: { ...content.seo, schema: '{"a":"</script>"}' } },
    { site, page },
  );
  const block = '\t<script type="application/ld+json">{"a":"\\u003c/script>"}</script>\n';
  assert.ok(html.includes(`</script>\n${block}\t<!-- / Yoast SEO plugin. -->`));
  assert.equal(html.replace(block, ''), plain);
  const [entry] = loadProjects(ROOT);
  const out = renderProject(entry, site);
  assert.equal(out.match(/application\/ld\+json/g).length, 1);
  assert.ok(!out.includes('{{'));
  assert.ok(out.includes('</script>\n\t<!-- / Yoast SEO plugin. -->'));
});

test('Home has the film opening, a project page does not', () => {
  const home = registryPages().find((p) => p.file === 'index.html').html;
  assert.equal(count(home, '<div class="film" hidden>'), 1);
  assert.ok(home.indexOf('/js/film.js') < home.indexOf('<div class="site-container'));
  const hub = readContent(ROOT, 'projects');
  assert.ok(home.includes(`<p class="film__title">${escText(hub.h1)}</p>`));
  assert.ok(home.includes(`<p class="film__intro">${escText(hub.intro)}</p>`));
  assert.ok(home.includes(`<h2 class="homeIntro__title">${escText(hub.h1)}</h2>`));
  assert.ok(home.includes(`<p class="homeIntro__text">${escText(hub.intro)}</p>`));
  assert.ok(!renderProject(loadProjects(ROOT)[0], readSite(ROOT)).includes('film.js'));
});

test('each start scene of the film has its still picture', () => {
  const script = fs.readFileSync(path.join(ROOT, 'js', 'film.js'), 'utf8');
  const shots = script.match(/SHOTS = \[([^\]]*)/)[1].split(',');
  shots.forEach((_, i) => assert.ok(
    fs.existsSync(path.join(ROOT, 'wp-content/uploads/2026/12', `nellis-film-shot-${i + 1}.jpg`)),
    `shot ${i + 1}`,
  ));
});

const HOME = readContent(ROOT, 'index');
const renderHome = (content = HOME) => homePage.render(content, {
  site: readSite(ROOT),
  page: PAGES.find((p) => p.content === 'index'),
  projects: loadProjects(ROOT),
});

test('Home: the cards, then View more, the 5 slides and the dots (LND-140)', () => {
  const html = renderHome();
  const order = ['<div class="projectGrid">', '<div class="projectsMore" hidden>',
    '<section class="groups"', '<section class="explore"',
    '<div class="elscroll">', '<div class="new--decor">'];
  const at = order.map((s) => {
    assert.equal(count(html, s), 1, s);
    return html.indexOf(s);
  });
  assert.deepEqual(at, [...at].sort((a, b) => a - b));
  const block = html.split('<section class="explore"')[1].split('</section>')[0];
  assert.match(block, /<h2 [^>]*>Explore by category<\/h2>/);
  assert.ok(block.includes('<a class="explore__cta" href="/contact/">'));
  const slides = block.split('<a class="explore__slide"').slice(1);
  assert.deepEqual(HOME.explore.map((e) => e.link), ['/projects/architecture/',
    '/projects/interior-design/', '/projects/landscape/', '/projects/master-planning/',
    '/studio/']);
  assert.equal(slides.length, 5);
  HOME.explore.forEach((e, i) => {
    assert.ok(slides[i].startsWith(` href="${e.link}"`), e.title);
    assert.ok(slides[i].includes(`class="explore__title">${escText(e.title)}</h3>`), e.title);
    assert.ok(slides[i].includes(`<p>${escText(e.text)}</p>`), e.title);
    assert.ok(slides[i].includes('loading="lazy"'), e.title);
  });
});

test('Home escapes the text of the slides', () => {
  const [first, ...rest] = HOME.explore;
  const html = renderHome({
    ...HOME, explore: [{ ...first, title: 'A & <b>', text: '<i>"x"</i>' }, ...rest],
  });
  assert.ok(html.includes('<h3 class="explore__title">A &amp; &lt;b&gt;</h3>'));
  assert.ok(html.includes('aria-label="A &amp; &lt;b&gt;"'));
  assert.ok(!html.includes('<i>'));
});

test('Home: the 4 project groups name real projects (LND-139)', () => {
  const block = renderHome().split('<section class="groups"')[1].split('</section>')[0];
  assert.match(block, /<h2 [^>]*>Project groups<\/h2>/);
  const groups = block.split('<div class="groups__group">').slice(1);
  assert.deepEqual(HOME.groups.map((g) => g.title), ['Residential Villas in UAE',
    'Award Winning Projects', 'Commercial Projects', 'International Projects']);
  assert.equal(groups.length, 4);
  const urls = new Map(loadProjects(ROOT).map((e) => [e.filename, e.url]));
  HOME.groups.forEach((g, i) => {
    assert.match(groups[i], new RegExp(`<h3 [^>]*><button [^>]*>${g.title}<`));
    assert.ok(groups[i].includes(`>${escText(g.text)}</p>`), g.title);
    assert.deepEqual(
      [...groups[i].matchAll(/<a href="([^"]*)"/g)].map((m) => m[1]),
      g.projects.map((name) => urls.get(name)),
      g.title,
    );
    assert.equal(count(groups[i], 'class="explore__marker"'), g.projects.length, g.title);
    assert.equal(count(groups[i], 'class="explore__arrow"'), 2, g.title);
    assert.ok(groups[i].includes(`>1 / ${g.projects.length}</span>`), g.title);
  });
  assert.ok(!block.includes('project__'), 'the theme scripts count and change these classes');
  assert.ok(!/aria-hidden="true"><li|tabindex/.test(block), 'the links work without JS');
  assert.ok(block.includes('<span class="groups__place">Dubai, UAE</span>'), 'no area: no comma');
});

test('Home: a group escapes its text, finds a project by its file and stops on a bad name', () => {
  const groups = (g) => renderHome({ ...HOME, groups: [g] });
  const html = groups({ title: 'A & <b>', text: '<i>x</i>', projects: ['zoya'] });
  assert.ok(html.includes('>A &amp; &lt;b&gt;<svg'));
  assert.ok(!html.includes('<i>'));
  assert.throws(() => groups({ title: 'A', text: '', projects: ['nope'] }), /no project "nope"/);
  const [first] = loadProjects(ROOT);
  const moved = homePage.render({
    ...HOME, groups: [{ title: 'A', text: '', projects: ['file-name'] }],
  }, {
    site: readSite(ROOT),
    page: PAGES.find((p) => p.content === 'index'),
    projects: [{ ...first, filename: 'file-name', url: '/projects/architecture/new-slug/' }],
  });
  assert.ok(moved.split('class="groups"')[1].includes('href="/projects/architecture/new-slug/"'));
});

test('a project page has no View more and no slides', () => {
  const html = renderProject(loadProjects(ROOT)[0], readSite(ROOT));
  assert.ok(!html.includes('projectsMore'));
  assert.ok(!html.includes('class="explore'));
  assert.ok(!html.includes('class="groups'));
});
