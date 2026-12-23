#!/usr/bin/env python3
"""Report untranslated Cyrillic in rendered landing HTML and local scripts.

Run after producing each localized build. Assets containing text need a separate
visual review; this check deliberately does not claim to inspect images or audio.
"""
import re
import sys
from html.parser import HTMLParser
from pathlib import Path

CYRILLIC = re.compile(r'[А-Яа-яЁё]')
ATTRIBUTES = {'alt', 'aria-label', 'placeholder', 'title', 'content'}


class VisibleText(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.ignored = 0
        self.findings = []

    def handle_starttag(self, tag, attrs):
        if tag in ('script', 'style'):
            self.ignored += 1
        if not self.ignored:
            for key, value in attrs:
                if key in ATTRIBUTES and value and CYRILLIC.search(value):
                    self.findings.append((self.getpos()[0], f'{key}: {value.strip()}'))

    def handle_endtag(self, tag):
        if tag in ('script', 'style') and self.ignored:
            self.ignored -= 1

    def handle_data(self, data):
        if not self.ignored and CYRILLIC.search(data):
            self.findings.append((self.getpos()[0], ' '.join(data.split())))


def main():
    if len(sys.argv) < 2:
        raise SystemExit('Usage: check-cyrillic.py FILE.html [...]')
    found = False
    for argument in sys.argv[1:]:
        path = Path(argument)
        parser = VisibleText()
        parser.feed(path.read_text(encoding='utf-8'))
        for line, text in parser.findings:
            print(f'{path}:{line}: {text}')
            found = True
    raise SystemExit(1 if found else 0)


if __name__ == '__main__':
    main()
