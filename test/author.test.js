const { test } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { renderPages } = require('../build/lib/pages');
const { readManifest, walk } = require('../build/lib/images');
const { NEWS_CATEGORIES } = require('../build/lib/pages/news');
const { authorSection, authorsOf } = require('../build/lib/pages/author');
const {
  loadPosts, pruneAuthors, sitemap, writeRedirects,
} = require('../build-news');

const ROOT = path.join(__dirname, '..');
const PERSON_URL = 'https://nellisarchitecture.com/people/ann-lee/';
const PHOTO = '/wp-content/uploads/2025/02/IMG_5420-1.jpg';
const ANN = {
  name: 'Ann Lee',
  slug: 'ann-lee',
  role: 'Architect',
  photo: { src: PHOTO, alt: '' },
  bio: 'word '.repeat(40),
};
const NASTY = {
  ...ANN, name: 'A $& "B" </script>', role: "R $' <i>", bio: 'Bio $& <b> </script> & "q"',
};
const post = (author, slug = 'p') => ({
  slug, title: 'T', category: 'interior-design', html: '<p>x</p>', dateObj: new Date(0), author,
});
const count = (text, part) => text.split(part).length - 1;
const meta = (html, name) => [
  ...html.matchAll(new RegExp(`(?:property|name)="${name}" content="([^"]*)"`, 'g')),
].map((m) => m[1]);
const ldJson = (html) => JSON.parse(
  html.match(/<script type="application\/ld\+json"[^>]*>(.*?)<\/script>/)[1],
);

function tempSite(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'author-'));
  Object.entries(files).forEach(([file, text]) => {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), text);
  });
  return dir;
}

/* The author that loadPosts gives a post with this front matter line, and the log lines. */
function load(t, line, people) {
  const dir = tempSite({
    'p.md': `---\ntitle: T\nslug: p\ncategory: interior-design\n${line}\n---\nBody\n`,
  });
  const log = t.mock.method(console, 'log', () => {});
  try {
    const [{ author }] = loadPosts(dir, {}, people);
    return { author, lines: log.mock.calls.map((c) => c.arguments.join(' ')) };
  } finally {
    log.mock.restore();
    fs.rmSync(dir, { recursive: true });
  }
}

/* The real site files with the posts of the test. Each category page needs a post. */
const render = (posts) => renderPages(ROOT, undefined, [
  ...Object.keys(NEWS_CATEGORIES).map((category) => ({ ...post(null), category })),
  ...posts,
], readManifest(ROOT), []);
const authorPage = (person) => render([post(person)]).find((p) => p.slug === 'people/ann-lee').html;

test('loadPosts gives the person whose slug is the author', (t) => {
  const bob = { ...ANN, name: 'Bob', slug: 'bob' };
  ['author: ann-lee', 'author: "ann-lee"', "author: 'ann-lee'"].forEach((line) => {
    const { author, lines } = load(t, line, [bob, ANN]);
    assert.equal(author, ANN, line);
    assert.deepEqual(lines, [], line);
  });
});

test('no author gives null and no log, also next to people with no slug', (t) => {
  const none = { ...ANN, slug: undefined };
  ['', 'author:', 'author: ""', "author: ''"].forEach((line) => {
    const { author, lines } = load(t, line, [none, none, { ...ANN, slug: '' }]);
    assert.equal(author, null, line);
    assert.deepEqual(lines, [], line);
  });
});

test('an author that no person has gives null and one log line, in any format', (t) => {
  ['gone', 'null', 'Bad Slug', '../x', 'constructor'].forEach((slug) => {
    const { author, lines } = load(t, `author: ${slug}`, [ANN, { name: 'No slug' }]);
    assert.equal(author, null, slug);
    assert.equal(lines.length, 1, slug);
    assert.ok(lines[0].includes('p.md') && lines[0].includes(`"${slug}"`), lines[0]);
  });
});

test('an author that two people have fails and names the file', (t) => {
  assert.throws(
    () => load(t, 'author: ann-lee', [ANN, { ...ANN, name: 'Other' }]),
    /p\.md: more than one person/,
  );
});

test('an author with a bad slug fails and names the file', (t) => {
  ['Bad Slug', '../x', 'a/b', 'Upper', 'a--b', 'index.html'].forEach((slug) => {
    assert.throws(
      () => load(t, `author: ${slug}`, [{ ...ANN, slug }]),
      /p\.md: author slug must be lowercase/,
      slug,
    );
  });
});

test('the author section links to the author page and is empty without an author', () => {
  assert.equal(
    authorSection(ANN),
    '<aside class="NewsAuthor"><hr /><p>Written by <a href="/people/ann-lee/">Ann Lee</a>, '
      + 'Architect</p></aside>',
  );
  [null, undefined].forEach((none) => assert.equal(authorSection(none), ''));
  assert.ok(authorSection(NASTY).includes(
    '>A $&amp; "B" &lt;/script&gt;</a>, R $\' &lt;i&gt;</p>',
  ));
});

test('each author of a post has one page; a person with no post has none', () => {
  const bob = { ...ANN, name: 'Bob', slug: 'bob' };
  const files = render([post(ANN), post(null, 'q'), post(bob, 'r'), post(ANN, 's')])
    .map((p) => p.file).filter((f) => f.startsWith('people/'));
  assert.deepEqual(files, ['people/index.html', 'people/ann-lee/index.html',
    'people/bob/index.html']);
  assert.deepEqual(
    render([post(null)]).map((p) => p.file).filter((f) => f.startsWith('people/')),
    ['people/index.html'],
  );
  assert.deepEqual(authorsOf([post(ANN), post(null), post(ANN)]), [ANN]);
});

test('the author page shows the name, the crumbs, the photo, the role and the bio', () => {
  const html = authorPage(ANN);
  assert.ok(!html.includes('{{'));
  assert.equal(count(html, '<h1>Ann Lee</h1>'), 1);
  const crumb = html.match(/<nav class="projectBreadcrumbs".*?<\/nav>/)[0];
  assert.equal(crumb.replace(/<[^>]*>/g, ''), 'Home › People › Ann Lee');
  assert.deepEqual([...crumb.matchAll(/href="([^"]*)"/g)].map((m) => m[1]), ['/', '/people/']);
  const body = html.match(/<div class="policyContent"[\s\S]*?<\/section>/)[0];
  assert.ok(body.includes('<div style="max-width: 320px;"><picture'));
  assert.match(body, /<source type="image\/avif"[^>]* sizes="\(max-width: 759px\) [^"]*, 320px"/);
  assert.ok(body.includes(
    ' alt="Ann Lee" decoding="async" loading="eager" fetchpriority="high"',
  ));
  assert.equal(count(html, 'fetchpriority="high"'), 1);
  assert.ok(body.includes('<p>Architect</p>'));
  assert.ok(body.includes(`<p>${'word '.repeat(40)}</p>`));
  const photo = { src: PHOTO, alt: 'Ann at work' };
  assert.ok(authorPage({ ...ANN, photo }).includes(' alt="Ann at work" decoding="async"'));
});

test('the author page has its title, description, canonical, robots and og tags', () => {
  const html = authorPage(ANN);
  const title = 'Ann Lee | Architect | Nellis Architecture';
  const description = `${Array(32).fill('word').join(' ')}…`;
  assert.deepEqual(html.match(/^ {2}<title>.*<\/title>/gm), [`  <title>${title}</title>`]);
  assert.deepEqual(meta(html, 'og:title'), [title]);
  assert.deepEqual(meta(html, 'description'), [description]);
  assert.deepEqual(meta(html, 'og:description'), [description]);
  assert.deepEqual(html.match(/<link rel="canonical"[^>]*>/g), [
    `<link rel="canonical" href="${PERSON_URL}" />`]);
  assert.deepEqual(meta(html, 'og:url'), [PERSON_URL]);
  assert.deepEqual(meta(html, 'og:type'), ['profile']);
  assert.equal(count(html, "<meta name='robots' content='index, follow, "), 1);
  assert.ok(!html.includes('noindex'));
  assert.ok(!html.includes('article:modified_time'));
});

test('the author page schema is ProfilePage with the Person, Organization, BreadcrumbList', () => {
  const [page, org, crumbs] = ldJson(authorPage(ANN))['@graph'];
  assert.equal(page['@type'], 'ProfilePage');
  assert.equal(page.url, PERSON_URL);
  assert.deepEqual(page.mainEntity, {
    '@type': 'Person',
    '@id': `${PERSON_URL}#person`,
    name: 'Ann Lee',
    jobTitle: 'Architect',
    description: `${Array(32).fill('word').join(' ')}…`,
    image: `https://nellisarchitecture.com${PHOTO}`,
    url: PERSON_URL,
    worksFor: { '@id': 'https://nellisarchitecture.com/#organization' },
  });
  assert.equal(org['@type'], 'Organization');
  assert.equal(org['@id'], 'https://nellisarchitecture.com/#organization');
  assert.equal(page.breadcrumb['@id'], crumbs['@id']);
  assert.deepEqual(crumbs.itemListElement.map((i) => [i.position, i.name, i.item]), [
    [1, 'Home', 'https://nellisarchitecture.com/'],
    [2, 'People', 'https://nellisarchitecture.com/people/'],
    [3, 'Ann Lee', undefined],
  ]);
});

test('the author page escapes the CMS text and keeps $& literal', () => {
  const html = authorPage(NASTY);
  assert.ok(html.includes('<h1>A $&amp; "B" &lt;/script&gt;</h1>'));
  assert.ok(html.includes("<p>R $' &lt;i&gt;</p>"));
  assert.ok(html.includes('<p>Bio $&amp; &lt;b&gt; &lt;/script&gt; &amp; "q"</p>'));
  assert.ok(html.includes(' alt="A $&amp; &quot;B&quot; &lt;/script&gt;"'));
  assert.deepEqual(meta(html, 'og:title'), [
    "A $&amp; &quot;B&quot; &lt;/script&gt; | R $' &lt;i&gt; | Nellis Architecture"]);
  const { mainEntity } = ldJson(html)['@graph'][0];
  assert.deepEqual(
    [mainEntity.name, mainEntity.jobTitle, mainEntity.description],
    [NASTY.name, NASTY.role, NASTY.bio],
  );
});

test('the sitemap lists the author page once', () => {
  const xml = sitemap([], render([post(ANN), post(ANN, 'q')]));
  assert.equal(count(xml, '/people/ann-lee/'), 1);
  assert.ok(xml.includes(`<url><loc>${PERSON_URL}</loc><priority>0.5</priority></url>`));
});

test('pruneAuthors deletes only the folders directly in people/ that no author owns', () => {
  const dir = tempSite({
    'people/index.html': '',
    'people/note.txt': '',
    'people/ann-lee/index.html': '',
    'people/ann-lee/old/index.html': '',
    'people/old/index.html': '',
    'people/empty/note.txt': '',
    'old/index.html': '',
  });
  pruneAuthors(dir, [ANN]);
  assert.deepEqual(fs.readdirSync(path.join(dir, 'people')).sort(), [
    'ann-lee', 'index.html', 'note.txt']);
  ['people/ann-lee/index.html', 'people/ann-lee/old/index.html', 'old/index.html']
    .forEach((f) => assert.ok(fs.existsSync(path.join(dir, f)), f));
  fs.rmSync(dir, { recursive: true });
});

test('a manual 301 from a stale author folder fails before the prune and works after it', () => {
  const dir = tempSite({
    'build/redirects.txt': '',
    'content/redirects.json': '{"redirects":[{"from":"/people/old/","to":"/people/"}]}',
    'people/index.html': '',
    'people/old/index.html': '',
  });
  assert.throws(() => writeRedirects(dir, []), /is a live page or file/);
  pruneAuthors(dir, []);
  writeRedirects(dir, []);
  const out = fs.readFileSync(path.join(dir, '_redirects'), 'utf8');
  assert.ok(out.includes('/people/old /people/ 301\n/people/old/ /people/ 301\n'));
  fs.rmSync(dir, { recursive: true });
});

const PEOPLE = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'content', 'pages', 'people.json'), 'utf8'),
).people;

/* The whole build in a copy of the repo. wp-content is a link (a junction on Windows). */
test('a build writes the author page, then prunes, then writes the redirects', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'author-build-'));
  const { slug } = PEOPLE[0];
  const at = (file) => path.join(dir, file);
  const read = (file) => fs.readFileSync(at(file), 'utf8');
  try {
    ['build', 'content', 'data', 'admin', 'news', 'people', 'projects', 'index.html',
      'infra', 'build-news.js'].flatMap((f) => walk(path.join(ROOT, f))).forEach((file) => {
      const copy = at(path.relative(ROOT, file));
      fs.mkdirSync(path.dirname(copy), { recursive: true });
      fs.copyFileSync(file, copy);
    });
    fs.symlinkSync(path.join(ROOT, 'wp-content'), at('wp-content'), 'junction');
    const [post1, post2] = loadPosts(at('content/news'));
    const source = `content/news/${post1.filename}.md`;
    [post1, post2].forEach(({ filename }) => {
      const file = `content/news/${filename}.md`;
      fs.writeFileSync(at(file), read(file).replace(/^author:.*\n/m, ''));
    });
    fs.writeFileSync(at(source), read(source).replace('---\n', `---\nauthor: "${slug}"\n`));
    fs.writeFileSync(at('content/redirects.json'), '{"redirects":'
      + '[{"from":"/people/old-author/","to":"/people/"}]}');
    fs.mkdirSync(at('people/old-author'));
    fs.writeFileSync(at('people/old-author/index.html'), 'stale');
    const env = { ...process.env, WORKERS_CI: '' };
    execFileSync(process.execPath, ['build-news.js'], { cwd: dir, env, stdio: 'pipe' });

    assert.equal(count(read(`people/${slug}/index.html`), 'content="profile"'), 1);
    assert.ok(!fs.existsSync(at('people/old-author')));
    assert.ok(read('_redirects').includes('/people/old-author/ /people/ 301\n'));
    assert.equal(count(
      read('sitemap.xml'),
      `<loc>https://nellisarchitecture.com/people/${slug}/</loc><priority>0.5</priority>`,
    ), 1);
    const html = read(`news/${post1.slug}/index.html`);
    assert.equal(count(html, '<aside class="NewsAuthor">'), 1);
    assert.equal(ldJson(html)['@graph'][0].author['@id'], ldJson(
      read(`people/${slug}/index.html`),
    )['@graph'][0].mainEntity['@id']);
    const { content } = JSON.parse(read('data/news.json'))[post1.id].data;
    assert.equal(count(content, `<a href="/people/${slug}/">`), 1);
    assert.ok(!read(`news/${post2.slug}/index.html`).includes('NewsAuthor'));
  } finally {
    /* The link first: the delete must never reach the real uploads. */
    if (fs.existsSync(at('wp-content'))) fs.unlinkSync(at('wp-content'));
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

const CONFIG = fs.readFileSync(path.join(ROOT, 'admin', 'config.yml'), 'utf8');

test('every real person has a distinct valid slug', () => {
  assert.ok(PEOPLE.length > 0);
  PEOPLE.forEach((p) => assert.match(p.slug, /^[a-z0-9]+(-[a-z0-9]+)*$/, p.name));
  assert.equal(new Set(PEOPLE.map((p) => p.slug)).size, PEOPLE.length);
});

test('the CMS author list reads the people slugs and has room for every person', () => {
  const start = CONFIG.indexOf('      - label: "Author"');
  const field = CONFIG.slice(start, CONFIG.indexOf('\n      - ', start + 1));
  assert.ok(start > 0 && start < CONFIG.indexOf('- name: "pages"'));
  ['name: "author"', 'widget: "relation"', 'required: false', 'collection: "pages"',
    'file: "people"', 'value_field: "people.*.slug"', 'display_fields: ["people.*.name"]',
    'search_fields: ["people.*.name"]'].forEach((line) => assert.ok(field.includes(line), line));
  const room = Number(field.match(/options_length: (\d+)/)[1]);
  assert.ok(room >= PEOPLE.length, `${room} options for ${PEOPLE.length} people`);
});

test('the CMS person slug is required and has the pattern of the news slug', () => {
  const slugs = CONFIG.split('\n').filter((l) => l.includes('label: "URL slug", name: "slug"'));
  const people = CONFIG.slice(CONFIG.indexOf('file: "content/pages/people.json"'));
  const line = people.slice(0, people.indexOf('- name: "projects"')).split('\n')
    .find((l) => l.includes('name: "slug"'));
  const pattern = /pattern: (\[.*?\]), hint/;
  assert.ok(line.includes('^[a-z0-9]+(-[a-z0-9]+)*$'));
  assert.equal(line.match(pattern)[1], slugs[0].match(pattern)[1]);
  assert.ok(!line.includes('required: false'));
});
