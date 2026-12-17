const {
  escText, escAttr, fill, loadPartial,
} = require('../html');
const {
  head, top, affiliations, navSite, follow, footer, emailTokens, phoneTokens, year,
} = require('../chrome');
const { seoTokens, yoastPage } = require('../seo');
const { earlyScript, listImage, place } = require('../projects');
const { picture, prioritize, readManifest } = require('../images');
const { grid } = require('./grid');

/* Fixed head values, raw HTML. SEO values come from content.seo (seoTokens). */
/* eslint-disable @stylistic/max-len -- raw WordPress head values, kept byte for byte */
const HEAD = {
  BEFORE: '',
  OG_TYPE: 'website',
  MODIFIED_TIME: '2026-04-23T11:09:57+00:00',
};
const SCHEMA = '{"@context":"https:\\/\\/schema.org","@graph":[{"@type":"WebPage","@id":"https:\\/\\/nellisarchitecture.com\\/","url":"https:\\/\\/nellisarchitecture.com\\/","name":"{{NAME}}","isPartOf":{"@id":"https:\\/\\/nellisarchitecture.com\\/#website"},"datePublished":"2025-02-15T22:04:15+00:00","dateModified":"2026-04-23T11:09:57+00:00","description":"{{DESCRIPTION}}","breadcrumb":{"@id":"https:\\/\\/nellisarchitecture.com\\/#breadcrumb"},"inLanguage":"en-US","potentialAction":[{"@type":"ReadAction","target":["https:\\/\\/nellisarchitecture.com\\/"]}]},{"@type":"BreadcrumbList","@id":"https:\\/\\/nellisarchitecture.com\\/#breadcrumb","itemListElement":[{"@type":"ListItem","position":1,"name":"Home"}]},{"@type":"WebSite","@id":"https:\\/\\/nellisarchitecture.com\\/#website","url":"https:\\/\\/nellisarchitecture.com\\/","name":"Nellis Architecture","description":"","potentialAction":[{"@type":"SearchAction","target":{"@type":"EntryPoint","urlTemplate":"https:\\/\\/nellisarchitecture.com\\/?s={search_term_string}"},"query-input":{"@type":"PropertyValueSpecification","valueRequired":true,"valueName":"search_term_string"}}],"inLanguage":"en-US"}]}';
/* eslint-enable @stylistic/max-len */

/* The project overlay stays closed and empty on Home: each project has its own page. */
const CLOSED_PROJECT = {
  OPEN_CLASS: '',
  BREADCRUMB: '',
  NAME: '',
  AREA: '',
  REGION: '',
  HERO: '',
  CONTENT: '',
  TYPE_SET: '',
};

/* One line marker per slide. */
const markers = (names, indent) => names.map((name) => `${' '.repeat(indent)
}<button type="button" class="explore__marker" aria-label="${escAttr(name)}"></button>`)
  .join('\n');

/* The project groups (js/groups.js, js/explore.js). A project is named by its file in
   content/projects/: the file name stays after a slug change. The link has the text, so the alt
   is empty. */
function groups(list, projects, manifest) {
  const item = loadPartial('group-item');
  const group = loadPartial('group');
  const find = (name) => {
    const entry = projects.find((e) => e.filename === name);
    if (!entry) throw new Error(`content/pages/index.json: groups: no project "${name}"`);
    return entry;
  };
  return fill(loadPartial('groups'), {
    GROUPS: list.map((g) => fill(group, {
      TITLE: escText(g.title),
      TEXT: escText(g.text),
      TOTAL: g.projects.length,
      MARKERS: markers(g.projects.map((name) => find(name).name), 32),
      ITEMS: g.projects.map(find).map((e) => fill(item, {
        HREF: escAttr(e.url),
        IMG: picture({ src: listImage(e), alt: '', slot: 'group' }, manifest),
        NAME: escText(e.name),
        PLACE: escText(place(e.p)),
      })).join('\n'),
    })).join('\n'),
  });
}

/* The "Explore by category" slides (js/explore.js). The link has the text, so the alt is empty. */
function explore(list, manifest) {
  const slide = loadPartial('explore-slide');
  return fill(loadPartial('explore'), {
    TOTAL: list.length,
    SLIDES: list.map((e, i) => fill(slide, {
      HREF: escAttr(e.link),
      IMG: picture({ src: e.image, alt: '', slot: 'explore' }, manifest),
      N: i + 1,
      TOTAL: list.length,
      TITLE: escText(e.title),
      TEXT: escText(e.text),
    })).join('\n'),
    MARKERS: markers(list.map((e) => e.title), 28),
  });
}

/* hub: content/pages/projects.json, its heading and intro show over the film and above the grid. */
function render(content, {
  site, page, projects, manifest = readManifest(), hub = { h1: '', intro: '' },
}) {
  const followHtml = follow(site.follow);
  const intro = { TITLE: escText(hub.h1), INTRO: escText(hub.intro) };
  return [
    head({
      ...HEAD,
      SCHEMA: yoastPage(SCHEMA, content, site.follow),
      EARLY_SCRIPT: earlyScript(projects),
      ...seoTokens(content, page),
    }),
    top(content.h1, site),
    fill(loadPartial('page-index'), {
      FILM: fill(loadPartial('film'), intro),
      NAV: navSite(site.nav),
      AFFILIATIONS: affiliations(site.affiliations, '  '),
      ...emailTokens(site),
      PROJECT_COUNT: projects.length,
      /* The first grid image is the page priority image. */
      PROJECTS: prioritize(fill(loadPartial('index-projects'), {
        CENTER_CLASS: '',
        INTRO: fill(loadPartial('home-intro'), intro),
        PROJECT_COUNT: projects.length,
        GRID: grid(projects, { manifest }),
        BLOCKS: loadPartial('view-more') + groups(content.groups, projects, manifest)
          + explore(content.explore, manifest),
        FOLLOW: followHtml,
        ...emailTokens(site),
        ...phoneTokens(site),
        YEAR: year(),
        CURRENT_PROJECT: fill(loadPartial('current-project'), {
          ...CLOSED_PROJECT,
          FOLLOW: followHtml,
          ...emailTokens(site),
          ...phoneTokens(site),
          YEAR: year(),
        }),
      })),
    }),
    footer(site),
  ].join('\n');
}

module.exports = { render };
