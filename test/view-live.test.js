const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { PAGES } = require('../build/lib/pages');
const { loadProjects } = require('../build/lib/projects');
const { loadPosts } = require('../build-news');

const ROOT = path.join(__dirname, '..');
const config = fs.readFileSync(path.join(ROOT, 'admin', 'config.yml'), 'utf8');

/* Source (without extension) → preview_path of each folder collection and each file. */
const paths = Object.fromEntries(config.split(/^(?= {2}- | {6}- )/m).flatMap((block) => {
  const source = block.match(/^(?: {4}folder| {8}file): "(content\/[^"]+?)(?:\.\w+)?"$/m);
  const preview = block.match(/^(?: {4}| {8})preview_path: "([^"]+)"$/m);
  return source ? [[source[1], preview ? preview[1] : undefined]] : [];
}));

const FOLDERS = {
  'content/news': 'news/{{fields.slug}}/',
  'content/landing': '{{fields.slug}}/',
  'content/projects': 'projects/{{fields.category}}/{{fields.slug}}/',
};

const fill = (folder, entry) => `/${paths[folder]}`
  .replace(/\{\{fields\.(\w+)\}\}/g, (_, field) => entry[field]);

test('each entry of admin/config.yml opens the page it builds (View Live)', () => {
  const pages = PAGES.filter((p) => p.content)
    .map((p) => [`content/pages/${p.content}`, p.slug ? `${p.slug}/` : '/']);
  assert.ok(pages.length > 1);
  assert.deepEqual(paths, {
    ...FOLDERS,
    ...Object.fromEntries(pages),
    'content/pages/site': '/',
    'content/robots': 'robots.txt',
    'content/redirects': undefined,
  });
});

test('View Live of each news post opens /news/<slug>/', () => {
  const posts = loadPosts(path.join(ROOT, 'content', 'news'));
  assert.ok(posts.length);
  posts.forEach((p) => assert.equal(fill('content/news', p), `/news/${p.slug}/`));
});

test('View Live of each project opens its URL', () => {
  const list = loadProjects(ROOT);
  assert.ok(list.length);
  list.forEach((e) => assert.equal(fill('content/projects', e.p), e.url));
});

test('the View Live link of an entry without a page (the bare site_url) is hidden', () => {
  const html = fs.readFileSync(path.join(ROOT, 'admin', 'index.html'), 'utf8');
  const site = config.match(/^site_url: (\S+)$/m)[1];
  const rule = `a[rel="noopener noreferrer"][target="_blank"][href="${site}"] { display: none; }`;
  assert.ok(html.includes(`<style>${rule}</style>`), rule);
});
