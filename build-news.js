/*
 * build-news.js — regenerates news pages from content/news/*.md
 * Runs on Cloudflare Workers Builds after every push (npm run build, see infra/cloudflare.js).
 * Zero dependencies: plain Node 20+.
 *
 *   node build-news.js
 *
 * What it does:
 *   1. Reads every markdown file in content/news/
 *   2. Renders news/<slug>/index.html from build/news-template.html
 *   3. Rebuilds the NewsList sidebar on every news page (newest first)
 *   4. Builds index.html, studio/, people/, privacy/, news/, news/category/<slug>/, contact/ and
 *      projects/<category>/index.html from content/pages/*.json (build/lib/);
 *      their "News" link points at /news/
 *   5. Updates data/news.json (used by the in-page news switcher)
 *   6. Regenerates sitemap.xml
 *   7. Builds projects/<category>/<slug>/index.html, data/filters/*.html and data/search.json
 *      from content/projects/*.json
 *   8. Deletes news/<dir>/ and projects/ folders that no post or project owns
 *   9. Writes _redirects from build/redirects.txt, content/redirects.json and changed news,
 *      landing and project slugs
 *  10. Writes feed.xml (RSS 2.0, 10 newest posts; build/redirects.txt serves it at /feed/)
 *  11. Writes robots.txt from content/robots.json (plus the Sitemap line)
 *  12. Builds <slug>/index.html from content/landing/*.md, deletes the stale landing folders
 *  13. Builds people/<slug>/index.html for each author of a post, deletes the stale ones
 *  First, on Workers Builds only: makes the image variants that build/images.json lacks
 *  (build/lib/images.js)
 */
const fs = require('node:fs');
const path = require('node:path');
const { readContent, readSite, writePages } = require('./build/lib/pages');
const { writePreview } = require('./build/lib/preview');
const {
  customSchema, pageUrl, DOMAIN, INDEX, LOGO, NOINDEX,
} = require('./build/lib/seo');
const redirects = require('./build/lib/redirects');
const { loadProjects, checkUploads, CATEGORY_KEYS } = require('./build/lib/projects');
const project = require('./build/lib/pages/project');
const {
  authorSection, authorsOf, authorUrl, personId,
} = require('./build/lib/pages/author');
const { filterFiles, searchJson } = require('./build/lib/pages/grid');
const { rss } = require('./build/lib/feed');
const { robots } = require('./build/lib/robots');
const { imageSize } = require('./build/lib/image-size');
const { escAttr, isVideo, loadPartial } = require('./build/lib/html');
const {
  follow, navPost, sitekey, emailTokens, phoneTokens, year,
} = require('./build/lib/chrome');
const {
  heroPath, categoryHref, FALLBACK_SRC, NEWS_CATEGORIES,
} = require('./build/lib/pages/news');
const {
  ensureVariants, readManifest, picture, heroVideo, preloadLink,
} = require('./build/lib/images');
const { mdToHtml, parseFrontMatter, SLUG } = require('./build/lib/markdown');
const { loadLanding, pruneLanding } = require('./build/lib/landing');

const ROOT = __dirname;
const MONTHS = [
  'january', 'february', 'march', 'april', 'may', 'june',
  'july', 'august', 'september', 'october', 'november', 'december',
];
/* A full month name or its 3-letter short form (Aug), plus Sept; any case. -1 if unknown. */
function monthIndex(name) {
  const lower = name.toLowerCase();
  if (MONTHS.includes(lower)) return MONTHS.indexOf(lower);
  if (lower === 'sept') return 8;
  return MONTHS.findIndex((m) => m.slice(0, 3) === lower);
}
const ARROW_SVG = '<svg width="15" height="9" viewBox="0 0 15 9" fill="none" '
  + 'xmlns="http://www.w3.org/2000/svg"><path d="M14.3536 4.85355C14.5488 4.65829 14.5488 '
  + '4.34171 14.3536 4.14645L11.1716 0.964466C10.9763 0.769204 10.6597 0.769204 10.4645 '
  + '0.964466C10.2692 1.15973 10.2692 1.47631 10.4645 1.67157L13.2929 4.5L10.4645 '
  + '7.32843C10.2692 7.52369 10.2692 7.84027 10.4645 8.03553C10.2692 8.2308 10.9763 '
  + '8.2308 11.1716 8.03553L14.3536 4.85355Z" fill="currentColor"/></svg>';

const FALLBACK_IMG = {
  url: `${DOMAIN}${FALLBACK_SRC}`,
  width: 968,
  height: 504,
  type: 'image/png',
};

function parseDate(s) {
  const m = (s || '').match(/([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})/);
  if (!m) return new Date(0);
  const month = Math.max(monthIndex(m[1]), 0);
  return new Date(Date.UTC(+m[3], month, +m[2]));
}

function esc(s) {
  return (s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function idNum(p) {
  const n = parseInt(p.id, 10);
  return Number.isNaN(n) ? 0 : n;
}

/* ---------- NewsList markup (matches original theme) ---------- */
function newsList(posts) {
  return posts.map((p) => `                  <div class="NewsListItem"
            style="cursor: pointer;"
            data-id="${p.id}"
            data-slug="${p.slug}"
            data-permalink="../${p.slug}/index.html">
            <div class="NewsListData">${p.date || ''}</div>
            <h3 class="NewsListTitle">
              ${p.title}            </h3>
          </div>`).join('\n');
}

/* The person whose slug is the `author` of the post, else null. */
function findAuthor(slug, people, file) {
  if (!slug) return null;
  const found = people.filter((person) => person.slug === slug);
  if (!found.length) {
    console.log(`${file}: no person has the author slug "${slug}"`);
    return null;
  }
  if (found.length > 1) {
    throw new Error(`${file}: more than one person has the author slug "${slug}"`);
  }
  if (!SLUG.test(slug)) {
    throw new Error(`${file}: author slug must be lowercase letters, digits and dashes: "${slug}"`);
  }
  return found[0];
}

function loadPosts(dir, manifest = {}, people = readContent(ROOT, 'people').people) {
  const posts = fs.readdirSync(dir).filter((f) => f.endsWith('.md')).map((f) => {
    const file = path.join(dir, f);
    const { fm, body } = parseFrontMatter(fs.readFileSync(file, 'utf8'), file);
    if (!SLUG.test(fm.slug || '')) {
      throw new Error(`${file}: slug must be lowercase letters, digits and dashes: "${fm.slug}"`);
    }
    if (!['true', 'false', '', undefined].includes(fm.noindex)) {
      throw new Error(`${file}: noindex must be true or false: "${fm.noindex}"`);
    }
    if (!Object.hasOwn(NEWS_CATEGORIES, fm.category || '')) {
      const keys = Object.keys(NEWS_CATEGORIES).join(', ');
      throw new Error(`${file}: category must be one of ${keys}: "${fm.category}"`);
    }
    fm.noindex = fm.noindex === 'true';
    if (!fm.id) fm.id = `md${fm.slug}`;
    fm.filename = f.slice(0, -3);
    fm.html = mdToHtml(body, manifest);
    fm.dateObj = parseDate(fm.date);
    fm.author = findAuthor(fm.author, people, file);
    return fm;
  });
  return posts.sort((a, b) => (b.dateObj - a.dateObj) || (idNum(b) - idNum(a)));
}

function articleSchema(p, imageUrl) {
  return JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Article',
        headline: p.title,
        description: p.description || '',
        image: imageUrl,
        datePublished: p.dateObj.toISOString(),
        mainEntityOfPage: `${DOMAIN}/news/${p.slug}/`,
        author: p.author ? {
          '@type': 'Person',
          '@id': personId(p.author),
          name: p.author.name,
          url: authorUrl(p.author),
        } : { '@type': 'Organization', name: 'Nellis Architecture' },
        publisher: { '@type': 'Organization', name: 'Nellis Architecture', logo: LOGO },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          {
            '@type': 'ListItem', position: 1, name: 'Home', item: `${DOMAIN}/`,
          },
          {
            '@type': 'ListItem', position: 2, name: 'News', item: `${DOMAIN}/news/`,
          },
          { '@type': 'ListItem', position: 3, name: p.title }],
      },
    ],
  }).replace(/</g, '\\u003c');
}

/* og:image = the hero when it is a local JPEG/PNG; else the theme image. */
function ogImage(p) {
  const rel = heroPath(p);
  const size = rel && imageSize(path.join(ROOT, rel));
  return size ? { url: DOMAIN + rel, ...size } : FALLBACK_IMG;
}

function readingTime(html) {
  const words = html.replace(/<[^>]*>/g, ' ').split(/\s+/).filter(Boolean).length;
  const n = Math.max(1, Math.ceil(words / 200));
  return `${n} minute${n === 1 ? '' : 's'}`;
}

/* The post priority image. The switcher (data/news.json) shows the same markup. */
function heroPicture(p, manifest) {
  return picture({
    src: p.hero, alt: p.hero_alt || p.title, slot: 'post', priority: true,
  }, manifest);
}

function newsImg(p, manifest = {}) {
  if (!p.hero) return '<div class="NewsImg" style="display: none;">\n          </div>';
  const inner = isVideo(p.hero) ? heroVideo(p.hero, manifest).html : heroPicture(p, manifest);
  return `<div class="NewsImg">\n            ${inner}\n          </div>`;
}

/* As on live WordPress: the SEO title, else the post title, with no site name added. */
const seoTitle = (p) => p.seo_title || p.title;

function renderPost(template, p, list, manifest = {}, site = readSite(ROOT)) {
  const img = ogImage(p);
  const newsBtn = p.link
    ? `<a target="_blank" href="${p.link}" class="NewsBtn">MORE INFO ${ARROW_SVG}</a>`
    : '<a href="/" class="NewsBtn"></a>';

  return template
    .replaceAll('{{SEO_TITLE}}', esc(seoTitle(p)))
    .replaceAll('{{PRELOAD}}', p.hero && isVideo(p.hero)
      ? preloadLink(heroVideo(p.hero, manifest).href) : '')
    .replaceAll('{{ROBOTS}}', p.noindex ? NOINDEX : INDEX)
    .replaceAll('{{META_DESC}}', esc(p.description || ''))
    .replace(/\{\{SLUG\}\}/g, p.slug)
    .replaceAll('{{OG_TITLE}}', esc(p.og_title || seoTitle(p)))
    .replaceAll('{{OG_DESC}}', esc(p.description || ''))
    .replaceAll('{{PUB_TIME}}', p.dateObj.toISOString())
    .replaceAll('{{OG_IMAGE}}', escAttr(img.url))
    .replaceAll('{{OG_IMAGE_WIDTH}}', img.width)
    .replaceAll('{{OG_IMAGE_HEIGHT}}', img.height)
    .replaceAll('{{OG_IMAGE_TYPE}}', img.type)
    .replaceAll('{{READ_TIME}}', readingTime(p.html))
    .replaceAll('{{AUTHOR}}', () => escAttr(p.author ? p.author.name : 'Santaclaus'))
    .replaceAll('{{SCHEMA}}', () => articleSchema(p, img.url))
    .replaceAll('{{NEWS_IMG}}', newsImg(p, manifest))
    .replaceAll('{{IMAGES_CSS}}', loadPartial('images-css'))
    .replaceAll('{{ANALYTICS}}', () => loadPartial('analytics'))
    .replaceAll('{{TITLE}}', p.title)
    .replaceAll('{{DATE}}', p.date || '')
    .replaceAll('{{CATEGORY_HREF}}', categoryHref(p.category))
    .replaceAll('{{CATEGORY}}', esc(NEWS_CATEGORIES[p.category].name))
    .replaceAll('{{CONTENT}}', () => `\n${p.html}${authorSection(p.author)}\n        `)
    .replaceAll('{{NEWS_BTN}}', newsBtn)
    .replaceAll('{{NEWSLIST}}', list)
    .replaceAll('{{TURNSTILE_SITEKEY}}', sitekey())
    .replaceAll('{{NAV}}', () => navPost(site.nav))
    .replaceAll('{{FOLLOW}}', () => follow(site.follow))
    .replaceAll('{{SCHEMA_EXTRA}}', () => customSchema(p.schema, `content/news/${p.filename}.md`));
}

function fillSite(template, site) {
  return Object.entries({ ...emailTokens(site), ...phoneTokens(site), YEAR: year() })
    .reduce((html, [key, value]) => html.replaceAll(`{{${key}}}`, () => value), template);
}

function newsJsonEntry(p, manifest) {
  return {
    success: true,
    data: {
      title: p.title,
      content: p.html + authorSection(p.author),
      data: p.date || '',
      img: p.hero || '',
      imgalt: p.hero_alt || p.title,
      picture: p.hero && !isVideo(p.hero) ? heroPicture(p, manifest) : '',
      link: p.link || '',
      slug: p.slug,
      category: NEWS_CATEGORIES[p.category].name,
      category_href: categoryHref(p.category),
    },
  };
}

function sitemap(posts, pages, projects = []) {
  const urls = [
    ...pages.filter((p) => !p.noindex).map((p) => ({ loc: pageUrl(p.slug), pr: p.priority })),
    ...projects.filter((e) => !(e.p.seo || {}).noindex)
      .map((e) => ({ loc: `${DOMAIN}${e.url}`, pr: '0.7' })),
    ...posts.filter((p) => !p.noindex).map((p) => ({
      loc: `${DOMAIN}/news/${p.slug}/`, pr: '0.6', lastmod: p.dateObj.toISOString().slice(0, 10),
    })),
  ];
  const rows = urls.map((u) => {
    const lastmod = u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : '';
    return `  <url><loc>${u.loc}</loc>${lastmod}<priority>${u.pr}</priority></url>`;
  });
  return '<?xml version="1.0" encoding="UTF-8"?>\n'
    + '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    + `${rows.join('\n')}\n</urlset>\n`;
}

/* Only folders directly inside news/ are deleted. news/category/ holds the category pages. */
function pruneNews(root, posts) {
  const newsRoot = path.join(root, 'news');
  const slugs = new Set(posts.map((p) => p.slug));
  fs.readdirSync(newsRoot, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !slugs.has(d.name) && d.name !== 'category')
    .forEach((d) => {
      fs.rmSync(path.join(newsRoot, d.name), { recursive: true });
      console.log(`deleted stale news/${d.name}/`);
    });
}

/* Refresh the NewsList inside every news/<dir>/index.html (incl. untouched ones).
   news/index.html (the /news/ page) has no NewsList and stays as it is. */
function refreshNewsLists(root, list) {
  const newsRoot = path.join(root, 'news');
  fs.readdirSync(newsRoot)
    .map((d) => path.join(newsRoot, d, 'index.html'))
    .filter((f) => fs.existsSync(f))
    .forEach((f) => {
      const src = fs.readFileSync(f, 'utf8');
      const i = src.indexOf('<div class="NewsList">');
      const j = src.indexOf('<div class="elscroll"></div>', i);
      if (i > -1 && j > i) {
        const head = `${src.slice(0, i)}<div class="NewsList">\n`;
        fs.writeFileSync(f, `${head}${list}\n                ${src.slice(j)}`);
      }
    });
}

/* Only folders inside projects/ are deleted. Category folders always stay
   (they hold the category page, card PKvQRDwy); files are never deleted. */
function pruneProjects(root, list) {
  const projRoot = path.join(root, 'projects');
  const keep = new Set(list.map((e) => path.join(e.cat, e.slug)));
  const dirs = (rel) => fs.readdirSync(path.join(projRoot, rel), { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => path.join(rel, d.name));
  const remove = (rel) => {
    fs.rmSync(path.join(projRoot, rel), { recursive: true });
    console.log(`deleted stale projects/${rel}/`);
  };
  dirs('').forEach((cat) => {
    if (!CATEGORY_KEYS.includes(cat)) remove(cat);
    else dirs(cat).filter((d) => !keep.has(d)).forEach(remove);
  });
}

/* Only folders directly inside people/ are deleted. Run before writeRedirects: a stale folder
   would fail a manual 301. */
function pruneAuthors(root, authors) {
  const peopleRoot = path.join(root, 'people');
  const slugs = new Set(authors.map((person) => person.slug));
  fs.readdirSync(peopleRoot, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !slugs.has(d.name))
    .forEach((d) => {
      fs.rmSync(path.join(peopleRoot, d.name), { recursive: true });
      console.log(`deleted stale people/${d.name}/`);
    });
}

function writeProjects(root, list, manifest, site) {
  list.forEach((e) => {
    const outDir = path.join(root, e.url);
    fs.mkdirSync(outDir, { recursive: true });
    const html = project.render(e, {
      site, manifest, projects: list,
    });
    fs.writeFileSync(path.join(outDir, 'index.html'), html);
  });
  pruneProjects(root, list);
}

/* data/filters/ and data/search.json, for js/static-backend.js. */
function writeProjectData(root, list, manifest) {
  Object.entries(filterFiles(list, manifest)).forEach(([name, text]) => {
    fs.writeFileSync(path.join(root, 'data', 'filters', `${name}.html`), text);
  });
  fs.writeFileSync(path.join(root, 'data', 'search.json'), searchJson(list, manifest));
}

/* Run after every page write: the checks read the final tree. */
function writeRedirects(root, posts, landing = [], projects = []) {
  const exists = redirects.onDisk(root);
  const json = fs.readFileSync(path.join(root, 'content', 'redirects.json'), 'utf8');
  const manual = redirects.parseRules(json);
  const auto = [
    ...redirects.autoNewsRules(posts),
    ...redirects.autoLandingRules(landing),
    ...redirects.autoProjectRules(projects),
  ];
  const rules = redirects.mergeRules(manual, auto, exists);
  const fixedText = fs.readFileSync(path.join(root, redirects.FIXED_FILE), 'utf8');
  const fixed = redirects.parseFixed(fixedText);
  const fixedFroms = redirects.fixedFroms(fixed);
  projects.forEach((e) => {
    const file = redirects.hitsFixed(e.url, fixedFroms);
    if (file) throw new Error(`content/projects/${e.filename}.json: ${e.url} matches ${file}`);
  });
  const errors = redirects.validate(rules, { exists, fixedFroms });
  if (errors.length) throw new Error(`content/redirects.json:\n${errors.join('\n')}`);
  fs.writeFileSync(path.join(root, '_redirects'), redirects.render(rules, fixed));
  return rules;
}

/* manifest: build/images.json, plus the variants that CI made (ensureVariants). */
function build(manifest = readManifest(ROOT)) {
  const landing = loadLanding(ROOT);
  const posts = loadPosts(path.join(ROOT, 'content', 'news'), manifest);
  if (!posts.length) {
    console.log('no posts');
    return;
  }
  const list = newsList(posts);
  const site = readSite(ROOT);

  /* ---------- per-post page ---------- */
  const raw = fs.readFileSync(path.join(ROOT, 'build', 'news-template.html'), 'utf8');
  const template = fillSite(raw, site);
  const newsJson = {};
  posts.forEach((p) => {
    const outDir = path.join(ROOT, 'news', p.slug);
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(
      path.join(outDir, 'index.html'),
      renderPost(template, p, list, manifest, site),
    );
    newsJson[p.id] = newsJsonEntry(p, manifest);
  });

  pruneNews(ROOT, posts);

  refreshNewsLists(ROOT, list);

  const newest = posts[0];
  const projects = loadProjects(ROOT);
  checkUploads(ROOT, projects);
  const pages = writePages(ROOT, projects, posts, manifest, landing);
  pruneLanding(ROOT, landing);
  pruneAuthors(ROOT, authorsOf(posts));
  writeProjects(ROOT, projects, manifest, site);
  writeProjectData(ROOT, projects, manifest);
  writePreview(ROOT, manifest);

  fs.writeFileSync(path.join(ROOT, 'data', 'news.json'), JSON.stringify(newsJson, null, 2));
  fs.writeFileSync(path.join(ROOT, 'sitemap.xml'), sitemap(posts, pages, projects));
  fs.writeFileSync(path.join(ROOT, 'feed.xml'), rss(posts));
  const robotsJson = fs.readFileSync(path.join(ROOT, 'content', 'robots.json'), 'utf8');
  fs.writeFileSync(path.join(ROOT, 'robots.txt'), robots(JSON.parse(robotsJson).rules));
  const rules = writeRedirects(ROOT, posts, landing, projects);

  console.log(`built ${posts.length} news pages; newest: ${newest.slug}; `
    + `${projects.length} project pages; ${rules.length} redirects`);
}

if (require.main === module) ensureVariants(ROOT).then((manifest) => build(manifest));

module.exports = {
  parseDate,
  monthIndex,
  esc,
  idNum,
  sitemap,
  loadPosts,
  articleSchema,
  renderPost,
  fillSite,
  newsImg,
  newsJsonEntry,
  newsList,
  readingTime,
  pruneNews,
  pruneAuthors,
  refreshNewsLists,
  pruneProjects,
  writeProjectData,
  writeRedirects,
};
