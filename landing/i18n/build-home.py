#!/usr/bin/env python3
"""Build review copies of the new landing in English and Spanish.

Fails on unknown visible copy. These review files are not deployable until
localized artwork, guide pages, language links and analytics are verified.
"""
import html
import json
import re
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SITE = ROOT.parent / 'site'
CATALOG = json.loads((ROOT / 'landing-visible.json').read_text())
CYRILLIC = re.compile(r'[А-Яа-яЁё]')
ATTRIBUTES = {'alt', 'aria-label', 'placeholder', 'title', 'content'}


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
            obj['inLanguage'] = self.lang
            obj['url'] = 'https://folkbranch.com/' + ('es/' if self.lang == 'es' else '')
            if 'description' in obj:
                obj['description'] = self.translate(obj['description'])
            self.parts.append(json.dumps(obj, ensure_ascii=False).replace('</', '<\\/'))
        elif self.ignored:
            self.parts.append(data)
        else:
            self.parts.append(html.escape(self.translate(data), quote=False))


source = (SITE / 'ru/index.html').read_text(encoding='utf-8')
for lang in ('en', 'es'):
    parser = Localize(lang)
    parser.feed(source)
    if parser.missing:
        raise SystemExit(f'{lang}: untranslated HTML strings: ' + repr(sorted(parser.missing)))
    output = ''.join(parser.parts)
    prefix = '/es/' if lang == 'es' else '/'
    # Guide links stay in the selected language; their localized pages must be
    # present before these review copies can be deployed.
    output = re.sub(r'href="/ru/([a-z][a-z0-9-]*/)', lambda m: 'href="' + prefix + m.group(1), output)
    output = re.sub(r'<details class="locale">.*?</details>', lambda m:
        '<details class="locale"><summary aria-label="' + ('Page language' if lang == 'en' else 'Idioma de la página') + '">' + lang.upper() +
        '</summary><div><a href="/" hreflang="en" lang="en"' + (' aria-current="true"' if lang == 'en' else '') + '>English</a>' +
        '<a href="/es/" hreflang="es" lang="es"' + (' aria-current="true"' if lang == 'es' else '') + '>Español</a>' +
        '<a href="/ru/" hreflang="ru" lang="ru">' + ('Russian' if lang == 'en' else 'Ruso') + '</a></div></details>', output, count=1, flags=re.S)
    output = re.sub(r'(<link rel="canonical" href=")https://folkbranch\.com/ru/',
                    r'\g<1>https://folkbranch.com' + prefix, output)
    output = output.replace('<link rel="alternate" hreflang="x-default"',
                            '<link rel="alternate" hreflang="es" href="https://folkbranch.com/es/">\n<link rel="alternate" hreflang="x-default"', 1)
    output = output.replace('content="https://folkbranch.com/ru/"', 'content="https://folkbranch.com' + prefix + '"')
    output = re.sub(r'src="/assets/family/app\.[^"]+\.js"', 'src="scenes.js"', output, count=1)
    directory = ROOT / 'build' / lang
    directory.mkdir(parents=True, exist_ok=True)
    (directory / 'index.html').write_text(output, encoding='utf-8')
    print(f'{lang}: localized home review copy built')
