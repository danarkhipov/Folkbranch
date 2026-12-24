#!/usr/bin/env python3
"""Generate localized homes from the published Russian DOM and translated artwork."""
import hashlib
import subprocess
import html
import json
import re
import shutil
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SITE = ROOT.parent / 'site'
CATALOG = json.loads((ROOT / 'landing-visible.json').read_text())
CYRILLIC = re.compile(r'[А-Яа-яЁё]')
# The message box placeholder lives in CSS, which the text translator skips.
MESSAGE_CSS = r'content:"\421\43e\43e\431\449\435\43d\438\435"'
MESSAGE = {'en': 'Message', 'es': 'Mensaje', 'ca': 'Missatge'}
FAQ_LD = re.compile(r'<script type="application/ld\+json" id="faq-ld">.*?</script>\n?', re.S)
ATTRIBUTES = {'data-who', 'alt', 'aria-label', 'placeholder', 'title', 'content'}


class Localize(HTMLParser):
    def __init__(self, lang):
        super().__init__(convert_charrefs=True)
        self.lang = lang
        self.parts = []
        self.ignored = None
        self.json_ld = False
        self.missing = set()

    def translate(self, text):
        stripped = ' '.join(text.split())
        if not CYRILLIC.search(stripped):
            return text
        entry = CATALOG.get(stripped, {}).get(self.lang)
        if not entry:
            self.missing.add(stripped)
            return text
        before = text[:len(text) - len(text.lstrip())]
        after = text[len(text.rstrip()):]
        return before + entry + after

    def handle_decl(self, decl):
        self.parts.append('<!' + decl + '>')

    def handle_comment(self, data):
        self.parts.append('<!--' + data + '-->')

    def handle_starttag(self, tag, attrs):
        raw = self.get_starttag_text()
        if tag == 'html':
            raw = re.sub(r'\blang="ru"', 'lang="' + self.lang + '"', raw)
        for key, value in attrs:
            if key in ATTRIBUTES and value and CYRILLIC.search(value):
                translated = html.escape(self.translate(value), quote=True)
                raw = re.sub(r'(?<![\w-])' + re.escape(key) + r'\s*=\s*(["\']).*?\1',
                             lambda m: key + '=' + m.group(1) + translated + m.group(1), raw, count=1)
        if tag in ('script', 'style'):
            self.ignored = tag
            self.json_ld = tag == 'script' and dict(attrs).get('type') == 'application/ld+json'
        self.parts.append(raw)

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)

    def handle_endtag(self, tag):
        self.parts.append('</' + tag + '>')
        if tag == self.ignored:
            self.ignored = None
            self.json_ld = False

    def handle_data(self, data):
        if self.json_ld:
            obj = json.loads(data)
            if obj.get('@type') == 'WebSite':
                self.parts.append(data)
                return
            obj['inLanguage'] = self.lang
            obj['url'] = 'https://folkbranch.com/' + ('' if self.lang == 'en' else self.lang + '/')
            if 'description' in obj:
                obj['description'] = self.translate(obj['description'])
            self.parts.append(json.dumps(obj, ensure_ascii=False).replace('</', '<\\/'))
        elif self.ignored:
            self.parts.append(data)
        else:
            self.parts.append(html.escape(self.translate(data), quote=False))


def with_faq(page):
    """FAQPage markup made from the questions the page shows, so the two cannot differ."""
    page = FAQ_LD.sub('', page)
    plain = lambda part: ' '.join(html.unescape(re.sub(r'<[^>]+>', '', part)).split())
    pairs = re.findall(r'<span class="fbfaq-q">(.*?)</span>.*?<div class="fbfaq-answer">(.*?)</div></details>', page, re.S)
    if not pairs:
        raise SystemExit('no FAQ questions found')
    data = {'@context': 'https://schema.org', '@type': 'FAQPage', 'mainEntity': [
        {'@type': 'Question', 'name': plain(q), 'acceptedAnswer': {'@type': 'Answer', 'text': plain(re.sub(r'</p>|<br>', ' ', a))}}
        for q, a in pairs]}
    block = json.dumps(data, ensure_ascii=False).replace('</', '<\\/')
    return page.replace('</head>', f'<script type="application/ld+json" id="faq-ld">{block}</script>\n</head>', 1)


def main():
    russian = SITE / 'ru/index.html'
    languages = ['en','es','ca']
    subprocess.run(['node', ROOT/'build-scenes.mjs', *languages], check=True)
    script = (ROOT / 'build/ru/scenes.js').read_bytes()
    name = 'app.' + hashlib.sha256(script).hexdigest()[:10] + '.js'
    (SITE / 'assets/family' / name).write_bytes(script)
    source = russian.read_text(encoding='utf-8')
    source, count = re.subn(r'src="/assets/family/app\.[a-f0-9]+\.js"', f'src="/assets/family/{name}"', source)
    if count != 1:
        raise SystemExit('Expected one home page scene script')
    if 'hreflang="ca" href="https://folkbranch.com/ca/"' not in source:
        source = source.replace('<link rel="alternate" hreflang="x-default"',
            '<link rel="alternate" hreflang="es" href="https://folkbranch.com/es/">\n'
            '<link rel="alternate" hreflang="ca" href="https://folkbranch.com/ca/">\n'
            '<link rel="alternate" hreflang="x-default"',1)
        russian.write_text(source,encoding='utf-8')
    russian.write_text(with_faq(source), encoding='utf-8')
    source = FAQ_LD.sub('', source)
    # The markers panel and its count come from the app's catalogue and locales (build-markers.mjs), not from here.
    source = re.sub(r'<section[^>]*class="badgePanel deferArt">.*?</section>', '<!--markers-->', source, flags=re.S)
    source = re.sub(r'(<h3 data-marker-counts>)[^<]*', r'\1', source)
    source = re.sub(r'<details class="locale">.*?</details>', '', source, flags=re.S)
    for key,value in json.loads((ROOT/'ca.json').read_text()).items():
        CATALOG.setdefault(key, {})['ca'] = value
    for lang in languages:
        parser = Localize(lang)
        parser.feed(source)
        if parser.missing:
            raise SystemExit(f'{lang}: untranslated HTML strings: ' + repr(sorted(parser.missing)))
        output = ''.join(parser.parts).replace(MESSAGE_CSS, 'content:"' + MESSAGE[lang] + '"')
        prefix = '/' if lang == 'en' else '/' + lang + '/'
        output = output.replace('href="/ru/" aria-current="page"', f'href="{prefix}" aria-current="page"')
        output = output.replace('href="/ru/', 'href="/').replace('?lang=ru','?lang='+lang)
        if lang in ('es', 'ca'):
            output = re.sub(r'href="/(alternatives|changelog|gedcom|genogram|install|map|mcp|privacy|stories)/',
                            rf'href="{prefix}\1/', output)
        for tag in ['rel="canonical" href', 'property="og:url" content']:
            output = output.replace(tag+'="https://folkbranch.com/ru/"',tag+'="https://folkbranch.com'+prefix+'"')
        output = output.replace('ru_RU', {'en':'en_GB','es':'es_ES','ca':'ca_ES'}[lang])
        output = output.replace('/assets/stories/ru.m4a', '/assets/stories/' + ('es' if lang == 'ca' else lang) + '.m4a')
        if lang == 'en':
            output = output.replace(' 0:06</span>Mom smiled', ' 0:05</span>Mom smiled', 1)
        # The Russian first-screen subset does not contain all Latin accents.
        output = re.sub(r'/assets/family/font-b66efadfa3\.[a-f0-9]+\.woff2','/assets/fonts/literata-latin-wght-normal.woff2',output)
        output = re.sub(r'/assets/family/font-3d236c43e4\.[a-f0-9]+\.woff2','/assets/fonts/golos-text-latin-wght-normal.woff2',output)
        output = re.sub(r'(<link rel="preload" href=")/assets/family/font-[^"]+',r'\1/assets/fonts/literata-latin-wght-normal.woff2',output)
        def asset(source, stem=None):
            digest = hashlib.sha256(source.read_bytes()).hexdigest()[:10]
            stem = stem or f'{lang}-{source.stem}'
            dest = SITE / 'assets' / 'family' / f'{stem}.{digest}{source.suffix}'
            shutil.copyfile(source, dest)
            return '/' + dest.relative_to(SITE).as_posix()
        output = re.sub(r'/assets/family/cover\.[a-f0-9]+\.jpg', asset(ROOT / 'artwork' / lang / 'cover.jpg'), output)
        scene = asset(ROOT / 'build' / lang / 'scenes.js', 'app')
        output = re.sub(r'src="/assets/family/app\.[^"]+\.js"', f'src="{scene}"', output, count=1)
        output = re.sub(r'<link\s+rel="preload"\s+as="image"[^>]*app-laptop-ancestors[^>]*>',
                        '<link rel="preload" as="image" href="art/laptop.webp" type="image/webp" fetchpriority="high">', output, count=1)
        directory = SITE / prefix.strip('/')
        directory.mkdir(parents=True, exist_ok=True)
        artwork = {'app-laptop-ancestors':'laptop', 'app-phone-genogram':'phone',
                   'classic':'classic', 'geno':'geno', 'legend':'legend',
                   'preview':'preview', 'formats':'formats'}
        def localize_picture(match):
            picture = match.group(0)
            img = re.search(r'<img\b[^>]*>', picture)
            if not img:
                return picture
            src = re.search(r'\bsrc="/assets/family/([a-z-]+)\.[^"]+"', img.group(0))
            if not src or src.group(1) not in artwork:
                return picture
            name = artwork[src.group(1)]
            asset_file = ROOT / 'artwork' / lang / (name + '.webp')
            if not asset_file.exists():
                raise SystemExit(f'{lang}: missing localized artwork {name}')
            tag = re.sub(r'\bsrc="[^"]+"', 'src="' + asset(asset_file) + '"', img.group(0), count=1)
            tag = re.sub(r'\s+srcset="[^"]*"', '', tag)
            tag = re.sub(r'\s+sizes="[^"]*"', '', tag)
            width,height = {'laptop':(1280,800),'phone':(510,1042),
                            'classic':(1000,1532 if lang == 'ca' else 1538), 'geno':(1000,1140),
                            'legend':(1000,1268 if lang == 'ca' else 1267),
                            'preview':(828,524),'formats':(812,146)}[name]
            tag = re.sub(r'\bwidth="\d+"', 'width="' + str(width) + '"', tag, count=1)
            tag = re.sub(r'\bheight="\d+"', 'height="' + str(height) + '"', tag, count=1)
            return '<picture>' + tag + '</picture>'
        output = re.sub(r'<picture\b[^>]*>.*?</picture>', localize_picture, output, flags=re.S)
        output = output.replace('art/laptop.webp', asset(ROOT / 'artwork' / lang / 'laptop.webp'))
        (directory / 'index.html').write_text(with_faq(output), encoding='utf-8')
        print(f'{lang}: localized home built')


    subprocess.run(['node', ROOT / 'build-markers.mjs'], check=True)
    subprocess.run(['node', ROOT.parents[1] / 'scripts/site-menu.mjs'], check=True)

if __name__ == '__main__':
    main()
