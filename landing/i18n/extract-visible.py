#!/usr/bin/env python3
"""Create a translation inventory from the current Russian landing.

Existing translations are retained when the inventory is regenerated. This
inventory covers HTML text and accessibility/metadata attributes only. Dynamic
scenes, scripts, artwork and audio have their own localization and checks.
"""
import importlib.util
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location('landing_text_audit', ROOT / 'check-cyrillic.py')
audit = importlib.util.module_from_spec(spec)
spec.loader.exec_module(audit)

source = ROOT.parent / 'site/ru/index.html'
destination = ROOT / 'landing-visible.json'
existing = json.loads(destination.read_text()) if destination.exists() else {}
shared = json.loads((ROOT / 'app-shared.json').read_text())
parser = audit.VisibleText()
parser.feed(source.read_text(encoding='utf-8'))

entries = {}
for _, value in parser.findings:
    # Attribute names describe where text occurs and are not part of the copy.
    for name in audit.ATTRIBUTES:
        prefix = name + ': '
        if value.startswith(prefix):
            value = value[len(prefix):]
            break
    if value and value not in entries:
        entries[value] = existing.get(value, shared.get(value, {'en': '', 'es': ''}))

destination.write_text(json.dumps(entries, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
for lang in ('en', 'es'):
    translated = sum(bool(item.get(lang)) for item in entries.values())
    print(f'{lang}: {translated}/{len(entries)} HTML strings have candidate translations')
print('Review every candidate and separately localize scripts, artwork and audio.')
