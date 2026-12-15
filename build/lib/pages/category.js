const {
  escText, escAttr, fill, loadPartial,
} = require('../html');
const {
  head, top, affiliations, navPlain, footer, emailTokens,
} = require('../chrome');
const {
  DOMAIN, organization, pageUrl, seoTokens,
} = require('../seo');
const {
  CATEGORIES, CATEGORY_KEYS, categoryHref, inCategory, listImage, cardAlt,
} = require('../projects');
const { picture, readManifest } = require('../images');

/* The /projects/ hub uses this module with category 'all'. */
const HUB = 'all';
const HUB_HREF = '/projects/';
/* The hub shows this many projects; "View more projects" adds the same number. */
const HUB_PAGE = 12;
const IND = ' '.repeat(20);
const SEP = '<span aria-hidden="true">›</span>';

/* Projects of the category (hub: all projects), in project order. */
function members(projects, cat) {
  const list = cat === HUB ? projects : projects.filter((e) => inCategory(e, cat));
  if (!list.length) throw new Error(`projects/${cat}/: no project in this category`);
  return list;
}

/* An empty line (Atelier, W44, Zephyr have no area) gets no <br>. */
function location(p) {
  return [p.area, p.region]
    .filter((t) => t && t.trim())
    .map(escText)
    .join(` <br>\n${' '.repeat(28)}`);
}

/* The first card is the page priority image. */
function items(list, manifest) {
  const tpl = loadPartial('category-item');
  return list.map((e, i) => fill(tpl, {
    HREF: escAttr(e.url),
    NAME_ATTR: escAttr(e.name),
    IMG: picture({
      src: listImage(e), alt: cardAlt(e), slot: 'card', cls: 'project__item-img', priority: !i,
    }, manifest),
    NAME: escText(e.name),
    LOCATION: location(e.p),
  })).join('\n');
}

/* One line "area, region" (no <br>), for the hub list. */
const place = (p) => [p.area, p.region].filter((t) => t && t.trim()).join(', ');

const hubAlt = (e) => {
  if (e.p.card_alt) return e.p.card_alt;
  const where = place(e.p);
  const alt = `${e.name}, ${CATEGORIES[e.cat].label.toLowerCase()} project`;
  return where ? `${alt} in ${where}` : alt;
};

/* The slash and the place after the name. Nothing when the project has no place. */
const LOC_INDENT = `\n${' '.repeat(32)}`;
const placeHtml = (p) => {
  const where = place(p);
  if (!where) return '';
  return `${LOC_INDENT}<span aria-hidden="true">/</span>`
    + `${LOC_INDENT}<span class="projectsList__loc">${escText(where)}</span>`;
};

/* The hub list: all items in the HTML. Items after HUB_PAGE wait for "View more" (JS only). */
function hubList(list, manifest) {
  const tpl = loadPartial('projects-list-item');
  const total = list.length;
  const rows = list.map((e, i) => fill(tpl, {
    MORE: i < HUB_PAGE ? '' : ' projectsList__item--more',
    HREF: escAttr(e.url),
    IMG: picture({
      src: listImage(e), alt: hubAlt(e), slot: 'card', cls: 'projectsList__img', priority: !i,
    }, manifest),
    NAME: escText(e.name),
    PLACE: placeHtml(e.p),
    TYPE: escText(CATEGORIES[e.cat].label),
    NUM: `${String(i + 1).padStart(2, '0')} / ${total}`,
  })).join('\n');
  return fill(loadPartial('projects-list'), {
    ITEMS: rows,
    COUNT: total > HUB_PAGE ? `${HUB_PAGE} of ${total} projects` : `All ${total} projects shown`,
  });
}

const labelOf = (cat) => (cat === HUB ? 'Projects' : CATEGORIES[cat].label);

/* Breadcrumb after Home. Hub: Projects is the current page. */
function crumbs(cat, label) {
  const current = `${IND}<span aria-current="page">${escText(label)}</span>`;
  if (cat === HUB) return current;
  return `${IND}<a href="${HUB_HREF}">Projects</a> ${SEP}\n${current}`;
}

/* Hub only: links to the category pages. Category pages: empty. */
function categoryLinks(cat) {
  if (cat !== HUB) return '';
  const links = CATEGORY_KEYS.map((k) => `${IND}<a href="${escAttr(categoryHref(k))}">`
    + `${escText(CATEGORIES[k].label)}</a>`);
  return `\n${' '.repeat(16)}<nav class="projectBreadcrumbs" aria-label="Categories">\n`
    + `${links.join(' <span aria-hidden="true">·</span>\n')}\n${' '.repeat(16)}</nav>`;
}

function schema(url, name, desc, cat, label, follow) {
  const hubItem = {
    '@type': 'ListItem', position: 2, name: 'Projects', item: DOMAIN + HUB_HREF,
  };
  const tail = cat === HUB
    ? [{ '@type': 'ListItem', position: 2, name: label }]
    : [hubItem, { '@type': 'ListItem', position: 3, name: label }];
  return JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        '@id': url,
        url,
        name,
        description: desc,
        breadcrumb: { '@id': `${url}#breadcrumb` },
        inLanguage: 'en-US',
      },
      {
        '@type': 'BreadcrumbList',
        '@id': `${url}#breadcrumb`,
        itemListElement: [
          {
            '@type': 'ListItem', position: 1, name: 'Home', item: `${DOMAIN}/`,
          },
          ...tail,
        ],
      },
      ...(cat === HUB ? [organization(follow)] : []),
    ],
  }).replace(/</g, '\\u003c');
}

function render(content, {
  site, page, root, projects, manifest = readManifest(root),
}) {
  const label = labelOf(page.category);
  const list = members(projects, page.category);
  const seo = content.seo || {};
  const headHtml = head({
    BEFORE: '',
    OG_IMAGE: `  <meta property="og:image" content="${escAttr(DOMAIN + listImage(list[0]))}">`,
    OG_TYPE: 'website',
    MODIFIED_TIME: '',
    SCHEMA: schema(
      pageUrl(page.slug),
      seo.title || content.h1,
      seo.description || '',
      page.category,
      label,
      site.follow,
    ),
    ...seoTokens(content, page),
  // Shortcut: no dates, so drop the empty modified_time line (as on project pages).
  // Upgrade: a head token for the whole line.
  }).replace('\t<meta property="article:modified_time" content="" />\n', '');
  return [
    headHtml,
    top(content.h1, site),
    fill(loadPartial('page-category'), {
      NAV: navPlain(site.nav),
      AFFILIATIONS: affiliations(site.affiliations, '    '),
      ...emailTokens(site),
      HUB_CLASS: page.category === HUB ? ' projectsHub' : '',
      CRUMBS: crumbs(page.category, label),
      H1: escText(content.h1),
      INTRO: escText(content.intro),
      CATEGORY_LINKS: categoryLinks(page.category),
      ITEMS: page.category === HUB ? hubList(list, manifest) : items(list, manifest),
    }),
    footer(site),
  ].join('\n');
}

module.exports = {
  render, members, location, place, hubAlt,
};
