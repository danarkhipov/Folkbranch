import { addMenu } from './site-menu.mjs'
// Dates and version anchors come from CHANGELOG.md. Keep short localized highlights in landing-releases.json.
// Full technical notes and downloads live in GitHub Releases. Both pages reuse the privacy page header and footer.
//   node scripts/gen-landing-changelog.mjs            writes the pages and adds them to sitemap.xml
//   node scripts/gen-landing-changelog.mjs --check    exits 1 when the pages on disk differ from what CHANGELOG.md gives
// Released versions only (the "Unreleased" section is the next release's draft).
import { icon, illustration } from './release-art.mjs'
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const site = path.join(root, 'landing/site')
const highlights = JSON.parse(readFileSync(path.join(root, 'scripts/landing-releases.json'), 'utf8'))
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

const translations = JSON.parse(readFileSync(path.join(root, 'landing/i18n/guides-visible.json'), 'utf8'))
function translated(text, lang) {
  const value = translations[text]?.[lang]
  if (!value) throw new Error('Missing ' + lang + ' release translation: ' + text)
  return value
}
const LANGS = {
  ca: {
    skip: 'Ves al contingut', release: version => `Versió ${version} a GitHub`,
    dir: 'ca/', locale: 'ca-ES', html: 'ca', title: 'Historial de canvis de Folkbranch i novetats de cada versió',
    description: 'Novetats de Folkbranch amb exemples, dates de publicació i enllaços a les instruccions d’actualització a GitHub.',
    kicker: 'Historial de canvis', h1: 'Novetats de Folkbranch', lead: 'Busca la teva versió i consulta què ha canviat des d’aleshores. Desa una còpia completa de l’arxiu abans d’actualitzar.',
    crumb: 'Inici', crumbs: 'Fil d’Ariadna',
  },
  es: {
    skip: 'Saltar al contenido', release: version => `Versión ${version} en GitHub`,
    dir: 'es/', locale: 'es-ES', html: 'es', title: 'Historial de cambios de Folkbranch: novedades de cada versión',
    description: 'Novedades de Folkbranch con ejemplos, fechas de publicación y enlaces a instrucciones de actualización en GitHub.',
    kicker: 'Historial de cambios', h1: 'Novedades de Folkbranch', lead: 'Encuentra tu versión y consulta qué ha cambiado desde entonces. Guarda una copia completa del archivo antes de actualizar.',
    crumb: 'Inicio', crumbs: 'Ruta de navegación',
  },
  en: {
    skip: 'Skip to content', release: version => `Release ${version} on GitHub`,
    dir: '', locale: 'en-GB', html: 'en', title: 'Folkbranch changelog: what is new in every version', description: 'Explore new Folkbranch features by version, with examples, release dates and links to upgrade instructions on GitHub.',
    kicker: 'Changelog', h1: 'What’s new in Folkbranch', lead: 'See what changed since your last update. Back up your archive before you install a new version.',
    crumb: 'Home', crumbs: 'Breadcrumb',
  },
  ru: {
    skip: 'Перейти к содержимому', release: version => `Версия ${version} на GitHub`,
    dir: 'ru/', locale: 'ru-RU', html: 'ru', title: 'Журнал изменений Folkbranch: что нового в каждой версии', description: 'Новые возможности Folkbranch с примерами, датами выпуска и ссылками на инструкции по обновлению в GitHub.',
    kicker: 'Журнал изменений', h1: 'Что нового в Folkbranch', lead: 'Найдите свою версию и посмотрите, что появилось с тех пор. Перед обновлением сохраните полную копию архива.',
    crumb: 'Главная', crumbs: 'Хлебные крошки',
  },
}

// Use the same opening sections as the localized release notes, up to the upgrade instructions.
function releaseDetails(version, lang, summary) {
  const file = path.join(root, 'docs/releases', version, lang + '.md')
  if (!existsSync(file)) return `<p>${esc(summary)}</p>`
  const notes = readFileSync(file, 'utf8')
  return notes.split(/^### /m).slice(1, 4).map((section) => {
    const [title, ...blocks] = section.trim().split('\n\n')
    const content = blocks.map((block) => block.startsWith('- ')
      ? `<ul>${block.slice(2).split('\n- ').map((line) => `<li>${inline(line)}</li>`).join('')}</ul>`
      : `<p>${inline(block)}</p>`)
    return [`<h3>${esc(title)}</h3>`, ...content].join('\n')
  }).join('\n')
}

function page(lang, sections) {
  const L = LANGS[lang]
  const tpl = readFileSync(path.join(site, L.dir, 'privacy/index.html'), 'utf8')
  const style = '<link rel="stylesheet" href="/assets/guides.css">'
  const fonts = [...tpl.matchAll(/<link rel="preload"[^>]*>/g)].map((m) => m[0]).join('\n')
  const cover = /<meta property="og:image" content="([^"]+)">/.exec(tpl)[1]
  const coverAlt = /<meta property="og:image:alt" content="([^"]+)">/.exec(tpl)[1]
  const header = /<header class="top">[\s\S]*?<\/header>/.exec(tpl)[0]
  const footer = /<footer>[\s\S]*?<\/footer>/.exec(tpl)[0]
  const toOther = (h) => h.replace(lang === 'en' ? /href="\/ru\/privacy\/"/g : /href="\/privacy\/"/g, `href="${lang === 'en' ? '/ru/' : '/'}changelog/"`)
  const url = `${SITE}/${L.dir}changelog/`
  const fmt = new Intl.DateTimeFormat(L.locale, { dateStyle: 'long', timeZone: 'UTC' })
  const body = sections.map((s) => {
    const id = `v${s.version.replace(/\./g, '-')}`
    const entry = highlights[s.version]
    if (!entry) throw new Error('Add English and Russian release highlights for ' + s.version)
    const [heading, summary] = lang === 'es' || lang === 'ca' ? entry.slice(1, 3).map(text => translated(text, lang)) : lang === 'ru' ? entry.slice(1, 3) : entry.slice(3)
    const date = fmt.format(new Date(`${s.date}T12:00:00Z`))
    return `<section class="release" id="${id}">
<div class="when"><a href="#${id}">${icon(entry[0])}v${s.version}</a><time datetime="${s.date}">${date}</time></div>
<h2>${esc(heading)}</h2>
${illustration(s.version)}
${releaseDetails(s.version, lang, summary)}
<a class="release-link" href="https://github.com/danarkhipov/folkbranch/releases/tag/v${s.version}">${L.release(s.version)}<span class="fb-ext" aria-hidden="true"></span></a>
</section>`
  }).join('\n')
  const latest = sections[0]
  const ld = { '@context': 'https://schema.org', '@graph': [
    { '@type': 'SoftwareApplication', '@id': `${SITE}/#software`, name: 'Folkbranch', url: `${SITE}/`, applicationCategory: 'LifestyleApplication', operatingSystem: 'macOS, Linux, Windows', softwareVersion: latest.version, isAccessibleForFree: true, offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' } },
    { '@type': 'WebPage', '@id': `${url}#webpage`, url, name: L.title, headline: L.h1, description: L.description, inLanguage: L.html, isPartOf: { '@id': `${SITE}/#website` }, about: { '@id': `${SITE}/#software` }, publisher: { '@id': `${SITE}/#org` }, image: cover, breadcrumb: { '@id': `${url}#breadcrumb` }, datePublished: latest.date, dateModified: latest.date },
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
${alt('es', `${SITE}/es/changelog/`)}
${alt('ru', `${SITE}/ru/changelog/`)}
${alt('ca', `${SITE}/ca/changelog/`)}
${alt('x-default', `${SITE}/changelog/`)}
<meta name="robots" content="index, follow, max-image-preview:large">
<meta name="theme-color" content="#f6f1e7">
<meta name="color-scheme" content="only light">
<link rel="icon" href="/favicon.ico" sizes="48x48">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="icon" href="/favicon-120.png" type="image/png" sizes="120x120">
<link rel="icon" href="/favicon-96.png" type="image/png" sizes="96x96">
<link rel="icon" href="/favicon-144.png" type="image/png" sizes="144x144">
<link rel="manifest" href="/site.webmanifest">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
${fonts}
<meta property="og:type" content="website">
<meta property="og:site_name" content="Folkbranch">
<meta property="og:title" content="${esc(L.title)}">
<meta property="og:description" content="${esc(L.description)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${cover}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${coverAlt}">
<meta name="twitter:image" content="${cover}">
<meta name="twitter:image:alt" content="${coverAlt}">
<meta name="twitter:card" content="summary_large_image">
<script type="application/ld+json">${JSON.stringify(ld)}</script>
${style}
<link rel="stylesheet" href="/assets/releases.css">
</head>
<body>
<a class="skip" href="#main">${L.skip}</a>
${toOther(header).replace(`href="/${L.dir}privacy/" aria-current="page"`, `href="/${L.dir}privacy/"`).replace(`href="/${L.dir}changelog/"`, `href="/${L.dir}changelog/" aria-current="page"`)}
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
  const entry = (dir) => `  <url><loc>${SITE}/${dir}changelog/</loc><lastmod>${lastmod}</lastmod><xhtml:link rel="alternate" hreflang="en" href="${SITE}/changelog/"/><xhtml:link rel="alternate" hreflang="es" href="${SITE}/es/changelog/"/><xhtml:link rel="alternate" hreflang="ru" href="${SITE}/ru/changelog/"/><xhtml:link rel="alternate" hreflang="ca" href="${SITE}/ca/changelog/"/><xhtml:link rel="alternate" hreflang="x-default" href="${SITE}/changelog/"/></url>\n`
  xml = xml.replace(/  <url><loc>https:\/\/folkbranch\.com\/(?:(?:ru|es|ca)\/)?changelog\/<\/loc>.*<\/url>\n/g, '')
  return xml.replace('</urlset>', `${entry('')}${entry('es/')}${entry('ru/')}${entry('ca/')}</urlset>`)
}

export function build() {
  const sections = parseChangelog(readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8'))
  if (!sections.length) throw new Error('CHANGELOG.md has no released version')
  const files = { 'sitemap.xml': sitemap(sections) }
  for (const [lang, { dir }] of Object.entries(LANGS)) {
    const route = dir + 'changelog/'
    files[route + 'index.html'] = addMenu(page(lang, sections), route)
  }
  return files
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
