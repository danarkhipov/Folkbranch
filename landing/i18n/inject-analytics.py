#!/usr/bin/env python3
"""Add a public PostHog project token to an already-built static site.

The token is supplied in the environment, never as a command-line argument. Do
not run against tracked source: only a disposable, git-ignored deployment tree.
"""
import os
from pathlib import Path
import re
import sys

if len(sys.argv) != 2:
    raise SystemExit('Usage: inject-analytics.py BUILD_DIRECTORY')
token = os.environ.get('POSTHOG_PROJECT_TOKEN', '')
if not re.fullmatch(r'phc_[a-zA-Z0-9_-]+', token):
    raise SystemExit('A valid public PostHog project token is required in the environment')
if os.environ.get('POSTHOG_REGION') != 'eu':
    raise SystemExit('Expected the EU PostHog project')
root = Path(sys.argv[1]).resolve()
allowed = (Path(__file__).resolve().parent / 'build').resolve()
if not root.is_relative_to(allowed) or root == allowed:
    raise SystemExit('Build directory must be a subdirectory of landing/i18n/build')
pages = sorted(root.rglob('*.html'))
if not pages or not (root / 'analytics.js').is_file():
    raise SystemExit('Expected a built site containing HTML pages and analytics.js')
tag = '<script defer data-ph-project="' + token + '" src="/analytics.js"></script>'
old = re.compile(r'<script defer data-ph-project="[^"]*"[^>]*></script>')
prepared = []
for page in pages:
    data = old.sub('', page.read_text(encoding='utf-8'))
    if data.count('</body>') != 1:
        raise SystemExit('Expected one closing body tag in each page: ' + str(page.relative_to(root)))
    prepared.append((page, data))
for page, data in prepared:
    page.write_text(data.replace('</body>', tag + '</body>'), encoding='utf-8')
print(f'Analytics configured for {len(pages)} pages in the generated site')
