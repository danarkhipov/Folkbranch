#!/usr/bin/env python3
"""Create review copies of fully translated guides; never publish partial ones."""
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
prefixes = {'en': '/', 'es': '/es/', 'ca': '/ca/'}


class Guide(home.Localize):
    def translate(self, text):
        key = ' '.join(text.split())
        if self.lang == 'ca' and key == 'Family Trees → Export → GEDCOM.':
            return text.replace(key, 'Arbres genealògics → Exporta → GEDCOM.')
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


write = sys.argv[1:2] == ['--write']
pages = sys.argv[2:] if write else sys.argv[1:]
outputs = {}
if not pages:
    raise SystemExit('Usage: build-guides.py [--write] stories map genogram [...]')
for page in pages:
    if page == 'changelog':
        raise SystemExit('Use node scripts/gen-landing-changelog.mjs for release notes.')
    if not re.fullmatch(r'[a-z-]+', page):
        raise SystemExit('Invalid page name: ' + page)
    source = (home.SITE / 'ru' / page / 'index.html').read_text(encoding='utf-8')
    # Navigation and footer are rebuilt by site-menu after translating the guide.
    source = re.sub(r'<footer>.*?</footer>', '<footer></footer>', source, flags=re.S)
    source = re.sub(r'<a class="(?:demo-direct|guide-demo)"[^>]*>.*?</a>', '', source)
    for lang in prefixes:
        parser = Guide(lang)
        parser.feed(source)
        if parser.missing:
            raise SystemExit(f'{lang}/{page}: incomplete translations: ' + repr(sorted(parser.missing)))
        output = ''.join(parser.parts)
        output = output.replace('-cyrillic-wght-normal.woff2', '-latin-wght-normal.woff2')
        prefix = prefixes[lang]
        output = re.sub(r'href="/ru/([^"#]*)', lambda m: 'href="' + prefix + m.group(1), output)
        output = re.sub(r'<details class="locale">.*?</details>', lambda m:
            '<details class="locale"><summary aria-label="' + {'en': 'Page language', 'es': 'Idioma de la página', 'ca': 'Idioma de la pàgina'}[lang] + '">' + lang.upper() +
            '</summary><div><a href="/' + page + '/" hreflang="en" lang="en"' + (' aria-current="true"' if lang == 'en' else '') + '>English</a>' +
            '<a href="/es/' + page + '/" hreflang="es" lang="es"' + (' aria-current="true"' if lang == 'es' else '') + '>Español</a>' +
            '<a href="/ca/' + page + '/" hreflang="ca" lang="ca"' + (' aria-current="true"' if lang == 'ca' else '') + '>Català</a>' +
            '<a href="/ru/' + page + '/" hreflang="ru" lang="ru">' + {'en': 'Russian', 'es': 'Ruso', 'ca': 'Rus'}[lang] + '</a></div></details>', output, count=1, flags=re.S)
        output = re.sub(r'<a href="/[^"]+" hreflang="en" lang="en">In English</a>', '', output)
        output = re.sub(r'(<link rel="canonical" href=")https://folkbranch\.com/ru/',
                        r'\g<1>https://folkbranch.com' + prefix, output)
        if 'hreflang="es"' not in output.split('</head>',1)[0]:
            output = output.replace('<link rel="alternate" hreflang="x-default"',
                                    '<link rel="alternate" hreflang="es" href="https://folkbranch.com/es/' + page + '/">\n<link rel="alternate" hreflang="x-default"', 1)
        output = output.replace('content="https://folkbranch.com/ru/' + page + '/"', 'content="https://folkbranch.com' + prefix + page + '/"')
        locales = {'ru': 'ru_RU', 'es': 'es_ES', 'en': 'en_GB', 'ca': 'ca_ES'}
        output = output.replace('property="og:locale" content="ru_RU"',
                                'property="og:locale" content="' + locales[lang] + '"')
        alternates = [value for code, value in locales.items() if code != lang]
        output = re.sub(r'(?:<meta property="og:locale:alternate" content="[^"]+">\s*)+',
                        ''.join(f'<meta property="og:locale:alternate" content="{locale}">\n' for locale in alternates), output)
        covers = sorted((home.SITE / 'assets/family').glob(lang + '-cover.*.jpg'))
        if len(covers) != 1:
            raise SystemExit(f'{lang}: expected one localized cover, found {len(covers)}')
        cover = 'https://folkbranch.com/' + covers[0].relative_to(home.SITE).as_posix()
        output = output.replace('https://folkbranch.com/assets/social-preview.png',
                                cover)
        output = re.sub(r'https://folkbranch\.com/assets/family/cover\.[a-f0-9]+\.jpg', cover, output)
        output = output.replace('property="og:image:width" content="1280"', 'property="og:image:width" content="1200"')
        output = output.replace('property="og:image:height" content="640"', 'property="og:image:height" content="630"')
        # Standalone review copies also need the shared footer before site-menu runs.
        localized_home = (home.SITE / prefix.strip('/') / 'index.html').read_text()
        footer = re.search(r'<footer>.*?</footer>', localized_home, re.S).group()
        output = output.replace('<footer></footer>', footer)
        directory = ROOT / 'build' / lang / page
        directory.mkdir(parents=True, exist_ok=True)
        (directory / 'index.html').write_text(output, encoding='utf-8')
        print(f'{lang}/{page}: translated review copy built')

        if write:
            outputs[home.SITE / prefix.strip('/') / page / 'index.html'] = output

# Finish validation of all languages for every guide before touching the site.
for path, output in outputs.items():
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(output, encoding='utf-8')
