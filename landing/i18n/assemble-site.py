#!/usr/bin/env python3
"""Assemble translated, static Railway Website output. Does not inject analytics."""
from pathlib import Path
import shutil, subprocess, sys, xml.etree.ElementTree as ET

root = Path(__file__).resolve().parents[2]
i18n = root / 'landing/i18n'
source = root / 'landing/site'
output = i18n / 'build/deploy'
marker = output / '.folkbranch-generated'
if output.exists():
    if not marker.is_file():
        sys.exit(f'Refusing to replace unmarked directory: {output}')
    shutil.rmtree(output)
for command in ([sys.executable, str(i18n/'build-home.py')], ['node', str(i18n/'build-scenes.mjs')], [sys.executable, str(i18n/'build-guides.py'), 'alternatives', 'changelog', 'gedcom', 'genogram', 'install', 'map', 'mcp', 'privacy', 'stories']):
    subprocess.run(command, cwd=root, check=True)
shutil.copytree(source, output)
marker.touch()
pages = ('', 'alternatives', 'changelog', 'gedcom', 'genogram', 'install', 'map', 'mcp', 'privacy', 'stories')
for lang, prefix in (('en', ''), ('es', 'es')):
    generated = i18n / 'build' / lang
    target = output / prefix
    target.mkdir(exist_ok=True)
    for page in pages:
        dest = target / page / 'index.html'
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(generated / page / 'index.html', dest)
    shutil.copy2(generated / 'scenes.js', target / 'scenes.js')
    shutil.copytree(generated / 'art', target / 'art', dirs_exist_ok=True)
    cover = output / 'assets/localized' / lang / 'cover.jpg'
    cover.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(i18n / 'artwork' / lang / 'cover.jpg', cover)
ns = 'http://www.sitemaps.org/schemas/sitemap/0.9'
xhtml = 'http://www.w3.org/1999/xhtml'
ET.register_namespace('', ns); ET.register_namespace('xhtml', xhtml)
urlset = ET.Element(f'{{{ns}}}urlset')
for page in pages:
    suffix = page + '/' if page else ''
    links = {'en': f'https://folkbranch.com/{suffix}', 'es': f'https://folkbranch.com/es/{suffix}', 'ru': f'https://folkbranch.com/ru/{suffix}'}
    for lang in ('en', 'es', 'ru'):
        url = ET.SubElement(urlset, f'{{{ns}}}url')
        ET.SubElement(url, f'{{{ns}}}loc').text = links[lang]
        for alternate in ('en', 'es', 'ru', 'x-default'):
            ET.SubElement(url, f'{{{xhtml}}}link', {'rel': 'alternate', 'hreflang': alternate, 'href': links.get(alternate, links['en'])})
ET.ElementTree(urlset).write(output/'sitemap.xml', encoding='utf-8', xml_declaration=True)
security = '  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n  X-Frame-Options: SAMEORIGIN\n  Strict-Transport-Security: max-age=31536000\n'
(output/'_headers').write_text('/version.json\n  Access-Control-Allow-Origin: *\n  Cache-Control: no-cache\n' + security + '\n/assets/*\n  Cache-Control: public, max-age=2592000\n' + security + '\n/*\n  Cache-Control: public, max-age=300\n' + security)
print(f'Static output assembled: {output} (analytics not injected)')
