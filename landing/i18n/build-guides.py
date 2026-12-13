#!/usr/bin/env python3
"""Create review copies of fully translated guides; never publish partial ones."""
import html
import importlib.util
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location('build_home', ROOT / 'build-home.py')
home = importlib.util.module_from_spec(spec)
spec.loader.exec_module(home)
home.CATALOG = json.loads((ROOT / 'guides-visible.json').read_text())
prefixes = {'en': '/', 'es': '/es/'}


class Guide(home.Localize):
    def translate(self, text):
        key = ' '.join(text.split())
        if self.lang == 'es' and key == 'Family Trees → Export → GEDCOM.':
            return text.replace(key, 'Árboles familiares → Exportar → GEDCOM.')
        item = home.CATALOG.get(key)
        if home.CYRILLIC.search(key) and item and not item.get('en_reviewed'):
            self.missing.add('unreviewed English: ' + key)
        return super().translate(text)

    def handle_data(self, data):
        if not self.json_ld:
            return super().handle_data(data)
        def visit(value):
            if isinstance(value, list):
                return [visit(x) for x in value]
            if isinstance(value, dict):
                return {k: visit(v) for k, v in value.items()}
            if isinstance(value, str):
                if value == 'ru':
                    return self.lang
                if value.startswith('https://folkbranch.com/ru/'):
                    return value.replace('https://folkbranch.com/ru/', 'https://folkbranch.com' + prefixes[self.lang], 1)
                return self.translate(value)
            return value
        self.parts.append(json.dumps(visit(json.loads(data)), ensure_ascii=False).replace('</', '<\\/'))


pages = sys.argv[1:]
if not pages:
    raise SystemExit('Usage: build-guides.py stories map genogram [...]')
for page in pages:
    if not re.fullmatch(r'[a-z-]+', page):
        raise SystemExit('Invalid page name: ' + page)
    source = (home.SITE / 'ru' / page / 'index.html').read_text(encoding='utf-8')
    for lang in ('en', 'es'):
        parser = Guide(lang)
        parser.feed(source)
        if parser.missing:
            raise SystemExit(f'{lang}/{page}: incomplete translations: ' + repr(sorted(parser.missing)))
        output = ''.join(parser.parts)
        prefix = prefixes[lang]
        output = re.sub(r'href="/ru/([^"#]*)', lambda m: 'href="' + prefix + m.group(1), output)
        output = re.sub(r'<details class="locale">.*?</details>', lambda m:
            '<details class="locale"><summary aria-label="' + ('Page language' if lang == 'en' else 'Idioma de la página') + '">' + lang.upper() +
            '</summary><div><a href="/' + page + '/" hreflang="en" lang="en"' + (' aria-current="true"' if lang == 'en' else '') + '>English</a>' +
            '<a href="/es/' + page + '/" hreflang="es" lang="es"' + (' aria-current="true"' if lang == 'es' else '') + '>Español</a>' +
            '<a href="/ru/' + page + '/" hreflang="ru" lang="ru">' + ('Russian' if lang == 'en' else 'Ruso') + '</a></div></details>', output, count=1, flags=re.S)
        output = re.sub(r'<a href="/[^"]+" hreflang="en" lang="en">In English</a>', '', output)
        output = re.sub(r'(<link rel="canonical" href=")https://folkbranch\.com/ru/',
                        r'\g<1>https://folkbranch.com' + prefix, output)
        if 'hreflang="es"' not in output.split('</head>',1)[0]:
            output = output.replace('<link rel="alternate" hreflang="x-default"',
                                    '<link rel="alternate" hreflang="es" href="https://folkbranch.com/es/' + page + '/">\n<link rel="alternate" hreflang="x-default"', 1)
        output = output.replace('content="https://folkbranch.com/ru/' + page + '/"', 'content="https://folkbranch.com' + prefix + page + '/"')
        output = output.replace('https://folkbranch.com/assets/social-preview.png',
                                'https://folkbranch.com/assets/localized/' + lang + '/cover.jpg')
        output = output.replace('https://folkbranch.com/assets/family/cover.b5623e5d50.jpg',
                                'https://folkbranch.com/assets/localized/' + lang + '/cover.jpg')
        output = output.replace('property="og:image:width" content="1280"', 'property="og:image:width" content="1200"')
        output = output.replace('property="og:image:height" content="640"', 'property="og:image:height" content="630"')
        directory = ROOT / 'build' / lang / page
        directory.mkdir(parents=True, exist_ok=True)
        (directory / 'index.html').write_text(output, encoding='utf-8')
        print(f'{lang}/{page}: translated review copy built')
