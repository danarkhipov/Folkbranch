#!/usr/bin/env python3
"""Inventory Russian guide text, preserving edits and suggesting English copy.

English suggestions come from existing pages at the same DOM position and must
be reviewed; a matched position alone does not prove equivalent meaning.
"""
from collections import defaultdict
from html.parser import HTMLParser
import json
import re
from pathlib import Path

HERE = Path(__file__).resolve().parent
SITE = HERE.parent / 'site'
VOID = set('area base br col embed hr img input link meta param source track wbr'.split())
ATTRS = {'alt', 'aria-label', 'placeholder', 'title', 'content'}
CYRILLIC = re.compile(r'[А-Яа-яЁё]')


class TextByPosition(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.stack = [['', 0]]
        self.ignored = 0
        self.text = {}
        self.text_count = defaultdict(int)

    def handle_starttag(self, tag, attrs):
        parent = self.stack[-1]
        parent[1] += 1
        path = parent[0] + '/' + tag + '[' + str(parent[1]) + ']'
        if not self.ignored:
            for key, value in attrs:
                if key in ATTRS and value and value.strip():
                    self.text[path + '@' + key] = ' '.join(value.split())
        if tag not in VOID:
            self.stack.append([path, 0])
            self.ignored += tag in ('script', 'style')

    def handle_endtag(self, tag):
        if tag not in VOID and len(self.stack) > 1:
            self.stack.pop()
            self.ignored -= tag in ('script', 'style')

    def handle_data(self, text):
        if not self.ignored and text.strip():
            parent = self.stack[-1][0]
            self.text_count[parent] += 1
            self.text[parent + '#text[' + str(self.text_count[parent]) + ']'] = ' '.join(text.split())


output = HERE / 'guides-visible.json'
previous = json.loads(output.read_text()) if output.exists() else {}
home = json.loads((HERE / 'landing-visible.json').read_text())
candidates = defaultdict(set)
found = set()
for source in sorted((SITE / 'ru').glob('*/index.html')):
    english = SITE / source.parent.name / 'index.html'
    ru, en = TextByPosition(), TextByPosition()
    ru.feed(source.read_text(encoding='utf-8'))
    en.feed(english.read_text(encoding='utf-8'))
    for position, text in ru.text.items():
        if not CYRILLIC.search(text):
            continue
        found.add(text)
        candidate = en.text.get(position)
        if candidate and not CYRILLIC.search(candidate):
            candidates[text].add(candidate)

entries = {}
for text in sorted(found):
    if text in previous:
        entries[text] = previous[text]
    elif text in home:
        entries[text] = {**home[text], 'en_reviewed': True}
    else:
        possible = candidates[text]
        entries[text] = {'en': next(iter(possible)) if len(possible) == 1 else '',
                         'es': '', 'en_reviewed': False}
output.write_text(json.dumps(entries, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
print(f'{len(entries)} distinct guide strings')
for lang in ('en', 'es'):
    print(f'{lang}: {sum(bool(x.get(lang)) for x in entries.values())}/{len(entries)} candidates')
print(f'English suggestions awaiting review: {sum(not x.get("en_reviewed") for x in entries.values())}')
