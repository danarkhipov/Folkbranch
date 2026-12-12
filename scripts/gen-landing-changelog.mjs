// Writes the website's changelog pages (landing/site/changelog/ and landing/site/ru/changelog/) from CHANGELOG.md, so the
// description of changes has one source and the app only links to it. The look is the site's own: the style, header and
// footer are taken from the privacy page of each language, so a change to the site's chrome follows here by itself.
//   node scripts/gen-landing-changelog.mjs            writes the pages and adds them to sitemap.xml
//   node scripts/gen-landing-changelog.mjs --check    exits 1 when the pages on disk differ from what CHANGELOG.md gives
// Released versions only (the "Unreleased" section is the next release's draft). Entries are in English on both pages.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const site = path.join(root, 'landing/site')
const SITE = 'https://folkbranch.com'

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
/** Inline markdown of a changelog line: `code`, **bold**, [text](https url). Anything else stays text. */
export function inline(text) {
  const codes = []
  let out = esc(text).replace(/`([^`]+)`/g, (_, c) => { codes.push(`<code>${c}</code>`); return `\u0000${codes.length - 1}\u0000` })
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
  out = out.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, (_, t, u) => `<a href="${u}">${t}</a>`)
  return out.replace(/\u0000(\d+)\u0000/g, (_, i) => codes[Number(i)])
}

/** The released sections of a changelog: { version, date, intro: [paragraph], groups: [{ name, items }] }, newest first. */
export function parseChangelog(md) {
  const sections = []
  let cur = null, group = null, item = null, para = null
  for (const line of md.split('\n')) {
    const h2 = /^## (\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?) - (\d{4}-\d{2}-\d{2})\s*$/.exec(line)
    if (h2) { cur = { version: h2[1], date: h2[2], intro: [], groups: [] }; sections.push(cur); group = item = para = null; continue }
    if (line.startsWith('## ')) { cur = null; continue }
    if (!cur) continue
    const h3 = /^### (.+)$/.exec(line)
    if (h3) { group = { name: h3[1].trim(), items: [] }; cur.groups.push(group); item = para = null; continue }
    if (line.startsWith('- ') && group) { item = line.slice(2); group.items.push(item); continue }
    if (/^\s+\S/.test(line) && item !== null && group) { group.items[group.items.length - 1] += ` ${line.trim()}`; continue }
    if (!line.trim()) { item = null; para = null; continue }
    if (!group) { if (para === null) { cur.intro.push(line.trim()); para = true } else cur.intro[cur.intro.length - 1] += ` ${line.trim()}` }
  }
  return sections
}

const LANGS = {
  en: {
    dir: '', locale: 'en-GB', html: 'en', title: 'Folkbranch changelog: what is new in every version', description: 'Every Folkbranch release, newest first: what was added, changed, fixed and secured, and what to do when you update.',
    kicker: 'Changelog', h1: 'What is new in Folkbranch', lead: 'Find the version you installed and read what changed in the releases above it. Before updating, save a full backup and read the upgrade notes for your new version.',
    crumb: 'Home', crumbs: 'Breadcrumb', other: 'ru', groups: {},
  },
  ru: {
    dir: 'ru/', locale: 'ru-RU', html: 'ru', title: 'Журнал изменений Folkbranch: что нового в каждой версии', description: 'Все выпуски Folkbranch, новые сверху: что добавлено, изменено, исправлено и защищено, и что сделать при обновлении.',
    kicker: 'Журнал изменений', h1: 'Что нового в Folkbranch', lead: 'Найдите свою версию. Выше перечислены изменения в более новых выпусках. Перед обновлением сохраните полную копию архива и прочитайте раздел Upgrading для нужной версии. Описания выпусков даны на английском.',
    crumb: 'Главная', crumbs: 'Хлебные крошки', other: 'en',
    groups: { Highlights: 'Главное', Added: 'Добавлено', Changed: 'Изменено', Fixed: 'Исправлено', Security: 'Безопасность', Upgrading: 'Обновление', Compatibility: 'Совместимость', Removed: 'Удалено', Deprecated: 'Устарело' },
  },
}

function page(lang, sections) {
  const L = LANGS[lang]
  const tpl = readFileSync(path.join(site, L.dir, 'privacy/index.html'), 'utf8')
  const style = /<style>[\s\S]*?<\/style>/.exec(tpl)[0]
  const fonts = [...tpl.matchAll(/<link rel="preload"[^>]*>/g)].map((m) => m[0]).join('\n')
  const header = /<header class="top">[\s\S]*?<\/header>/.exec(tpl)[0]
  const footer = /<footer>[\s\S]*?<\/footer>/.exec(tpl)[0]
  const toOther = (h) => h.replace(lang === 'en' ? /href="\/ru\/privacy\/"/g : /href="\/privacy\/"/g, `href="${lang === 'en' ? '/ru/' : '/'}changelog/"`)
  const url = `${SITE}/${L.dir}changelog/`
  const fmt = new Intl.DateTimeFormat(L.locale, { dateStyle: 'long', timeZone: 'UTC' })
  const body = sections.map((s) => {
    const id = `v${s.version.replace(/\./g, '-')}`
    const groups = s.groups.map((g) => `<h3>${esc(L.groups[g.name] ?? g.name)}</h3>\n<ul>\n${g.items.map((i) => `<li>${inline(i)}</li>`).join('\n')}\n</ul>`).join('\n')
    return `<section class="release" id="${id}">\n<h2>${s.version} <span class="when"><time datetime="${s.date}">${fmt.format(new Date(`${s.date}T12:00:00Z`))}</time></span></h2>\n${s.intro.map((p) => `<p>${inline(p)}</p>`).join('\n')}\n${groups}\n</section>`
  }).join('\n')
  const latest = sections[0]
  const ld = { '@context': 'https://schema.org', '@graph': [
    { '@type': 'SoftwareApplication', '@id': `${SITE}/#software`, name: 'Folkbranch', url: `${SITE}/`, applicationCategory: 'LifestyleApplication', operatingSystem: 'macOS, Linux, Windows', softwareVersion: latest.version, isAccessibleForFree: true, offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' } },
    { '@type': 'WebPage', '@id': `${url}#webpage`, url, name: L.title, headline: L.h1, description: L.description, inLanguage: L.html, isPartOf: { '@id': `${SITE}/#website` }, about: { '@id': `${SITE}/#software` }, publisher: { '@id': `${SITE}/#org` }, image: `${SITE}/assets/social-preview.png`, breadcrumb: { '@id': `${url}#breadcrumb` }, datePublished: latest.date, dateModified: latest.date },
    { '@type': 'BreadcrumbList', '@id': `${url}#breadcrumb`, itemListElement: [{ '@type': 'ListItem', position: 1, name: L.crumb, item: `${SITE}/${L.dir}` }, { '@type': 'ListItem', position: 2, name: L.kicker, item: url }] },
  ] }
  const alt = (l, href) => `<link rel="alternate" hreflang="${l}" href="${href}">`
  return `<!doctype html>
<html lang="${L.html}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(L.title)}</title>
<meta name="description" content="${esc(L.description)}">
<link rel="canonical" href="${url}">
${alt('en', `${SITE}/changelog/`)}
${alt('ru', `${SITE}/ru/changelog/`)}
${alt('x-default', `${SITE}/changelog/`)}
<meta name="robots" content="index, follow, max-image-preview:large">
<meta name="theme-color" content="#f6f1e7">
<meta name="color-scheme" content="only light">
<link rel="icon" href="/assets/logo.svg" type="image/svg+xml">
${fonts}
<meta property="og:type" content="website">
<meta property="og:site_name" content="Folkbranch">
<meta property="og:title" content="${esc(L.title)}">
<meta property="og:description" content="${esc(L.description)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${SITE}/assets/social-preview.png">
<script type="application/ld+json">${JSON.stringify(ld)}</script>
${style}
<style>.doc .release h2{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 14px}.doc .when{font:400 16px 'Golos Text',system-ui,sans-serif;color:var(--soft)}.doc .release:first-of-type h2{margin-top:28px}</style>
</head>
<body>
<a class="skip" href="#main">${lang === 'en' ? 'Skip to content' : 'Перейти к содержимому'}</a>
${toOther(header)}
<main id="main" tabindex="-1" class="doc">
<nav class="crumbs" aria-label="${L.crumbs}"><ol><li><a href="/${L.dir}">${L.crumb}</a></li><li aria-current="page">${L.kicker}</li></ol></nav>
<article>
<p class="kicker"><svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle;margin-right:8px"><path d="M3 11a9 9 0 1 1 2 7M3 4v7h6M12 7v5l4 2"/></svg>${L.kicker}</p>
<h1>${L.h1}</h1>
<p class="lead">${L.lead}</p>
${body}
</article>
</main>
${toOther(footer)}
<script>document.addEventListener('click',function(e){var a=e.target.closest('a[hreflang]');if(a)try{localStorage.setItem('fb-lang',a.getAttribute('hreflang'))}catch(_){}});</script>
</body>
</html>
`
}

function sitemap(sections) {
  const file = path.join(site, 'sitemap.xml')
  let xml = readFileSync(file, 'utf8')
  const lastmod = sections[0]?.date ?? ''
  const entry = (dir) => `  <url><loc>${SITE}/${dir}changelog/</loc><lastmod>${lastmod}</lastmod><xhtml:link rel="alternate" hreflang="en" href="${SITE}/changelog/"/><xhtml:link rel="alternate" hreflang="ru" href="${SITE}/ru/changelog/"/><xhtml:link rel="alternate" hreflang="x-default" href="${SITE}/changelog/"/></url>\n`
  xml = xml.replace(/  <url><loc>https:\/\/folkbranch\.com\/(?:ru\/)?changelog\/<\/loc>.*<\/url>\n/g, '')
  return xml.replace('</urlset>', `${entry('')}${entry('ru/')}</urlset>`)
}

export function build() {
  const sections = parseChangelog(readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8'))
  if (!sections.length) throw new Error('CHANGELOG.md has no released version')
  return { 'changelog/index.html': page('en', sections), 'ru/changelog/index.html': page('ru', sections), 'sitemap.xml': sitemap(sections) }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const files = build()
  if (process.argv.includes('--check')) {
    const stale = Object.entries(files).filter(([f, text]) => !existsSync(path.join(site, f)) || readFileSync(path.join(site, f), 'utf8') !== text).map(([f]) => f)
    if (stale.length) { console.error(`Out of date: ${stale.join(', ')}. Run: node scripts/gen-landing-changelog.mjs`); process.exit(1) }
    console.log('The changelog pages match CHANGELOG.md.')
  } else {
    for (const [f, text] of Object.entries(files)) { mkdirSync(path.dirname(path.join(site, f)), { recursive: true }); writeFileSync(path.join(site, f), text) }
    console.log(`Wrote ${Object.keys(files).join(', ')}`)
  }
}
