const {
  escText, escAttr, fill, loadPartial,
} = require('../html');
const {
  head, top, affiliations, navPlain, footer, emailTokens,
} = require('../chrome');
const {
  DOMAIN, organization, pageUrl, seoTokens,
} = require('../seo');
const { picture } = require('../images');
const { excerpt } = require('./news');

/* The author pages: /people/<slug>/ for each person of content/pages/people.json who is the
   author of a post (the `author` that loadPosts resolves). */

const SEP = '<span aria-hidden="true">›</span>';

const authorSlug = (person) => `people/${person.slug}`;
const authorUrl = (person) => pageUrl(authorSlug(person));
const personId = (person) => `${authorUrl(person)}#person`;

const authorsOf = (posts) => [...new Set(posts.map((p) => p.author).filter(Boolean))];

/* The end of the post text. Empty for a post without an author. */
function authorSection(author) {
  if (!author) return '';
  return '<aside class="NewsAuthor"><hr /><p>Written by '
    + `<a href="${escAttr(`/${authorSlug(author)}/`)}">${escText(author.name)}</a>, `
    + `${escText(author.role)}</p></aside>`;
}

function crumbs(name) {
  return '<nav class="projectBreadcrumbs" aria-label="Breadcrumb">'
    + `<a href="/">Home</a> ${SEP} <a href="/people/">People</a> ${SEP} `
    + `<span aria-current="page">${escText(name)}</span></nav>\n            `;
}

function schema(person, name, description, follow) {
  const url = authorUrl(person);
  const org = organization(follow);
  return JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'ProfilePage',
        '@id': url,
        url,
        name,
        description,
        mainEntity: {
          '@type': 'Person',
          '@id': personId(person),
          name: person.name,
          jobTitle: person.role,
          description,
          image: new URL(person.photo.src, DOMAIN).href,
          url,
          worksFor: { '@id': org['@id'] },
        },
        breadcrumb: { '@id': `${url}#breadcrumb` },
        inLanguage: 'en-US',
      },
      org,
      {
        '@type': 'BreadcrumbList',
        '@id': `${url}#breadcrumb`,
        itemListElement: [
          { name: 'Home', item: `${DOMAIN}/` },
          { name: 'People', item: `${DOMAIN}/people/` },
          { name: person.name },
        ].map((crumb, i) => ({ '@type': 'ListItem', position: i + 1, ...crumb })),
      },
    ],
  }).replace(/</g, '\\u003c');
}

function render(person, { site, page, manifest }) {
  const title = `${person.name} | ${person.role} | Nellis Architecture`;
  const description = excerpt({ description: person.bio });
  const photo = picture({
    src: person.photo.src, alt: person.photo.alt || person.name, slot: 'teaser', priority: true,
  }, manifest);
  const headHtml = head({
    BEFORE: '',
    OG_TYPE: 'profile',
    MODIFIED_TIME: '',
    SCHEMA: schema(person, title, description, site.follow),
    ...seoTokens({ title, seo: { description } }, page),
  // Shortcut: no dates, so drop the empty modified_time line (as on the category pages).
  // Upgrade: a head token for the whole line.
  }).replace('\t<meta property="article:modified_time" content="" />\n', '');
  return [
    headHtml,
    top(person.name, site),
    fill(loadPartial('page-text'), {
      NAV: navPlain(site.nav),
      AFFILIATIONS: affiliations(site.affiliations, '    '),
      ...emailTokens(site),
      CRUMBS: crumbs(person.name),
      TITLE: escText(person.name),
      BODY: `<div style="max-width: 320px;">${photo}</div>\n`
        + `<p>${escText(person.role)}</p>\n<p>${escText(person.bio)}</p>\n`,
    }),
    footer(site),
  ].join('\n');
}

/* The renderPages entries. */
const authorPages = (posts) => authorsOf(posts).map((person) => ({
  slug: authorSlug(person), module: { render }, priority: '0.5', data: person,
}));

module.exports = {
  render, authorPages, authorSection, authorsOf, authorUrl, personId,
};
