#!/usr/bin/env python3
"""Check static analytics injection without a real project token or network."""
import os
from pathlib import Path
import shutil
import subprocess
import sys

here = Path(__file__).resolve().parent
fixture = here / 'build/injection-test'
shutil.rmtree(fixture, ignore_errors=True)
(fixture / 'es').mkdir(parents=True)
shutil.copyfile(here / '../site/analytics.js', fixture / 'analytics.js')
for file in (fixture / 'index.html', fixture / 'es/index.html'):
    file.write_text('<html><body>Example</body></html>', encoding='utf-8')
env = {**os.environ, 'POSTHOG_PROJECT_TOKEN':'phc_test', 'POSTHOG_REGION':'eu'}
cmd = [sys.executable, str(here / 'inject-analytics.py'), str(fixture)]
try:
    for _ in range(2):
        subprocess.run(cmd, env=env, check=True, stdout=subprocess.DEVNULL)
    for file in (fixture / 'index.html', fixture / 'es/index.html'):
        assert file.read_text().count('data-ph-project=') == 1
    env['POSTHOG_REGION'] = 'us'
    assert subprocess.run(cmd, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode != 0
    print('Static injection covers pages, is repeatable, and rejects the wrong region: OK')
finally:
    shutil.rmtree(fixture, ignore_errors=True)
