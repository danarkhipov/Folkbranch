#!/bin/sh
set -eu
cd /usr/share/nginx/html
# Recreate the runtime tag on container restarts. The static and offline files stay inert.
find . -type f -name '*.html' | while IFS= read -r page; do
  sed -i 's|<script defer data-ph-project="[^"]*"[^>]*></script>||g' "$page"
done
[ -n "${POSTHOG_PROJECT_TOKEN:-}" ] || exit 0
case "${POSTHOG_REGION:-}" in eu) ;; *) echo 'PostHog disabled: this site uses the EU project' >&2; exit 0;; esac
if ! printf '%s' "$POSTHOG_PROJECT_TOKEN" | grep -Eq '^phc_[a-zA-Z0-9_-]+$' || [ "$(printf '%s' "$POSTHOG_PROJECT_TOKEN" | wc -l)" -ne 0 ]; then
  echo 'PostHog disabled: expected a public project token' >&2
  exit 0
fi
revision=$(sha256sum analytics.js | cut -c1-16)
tag="<script defer data-ph-project=\"$POSTHOG_PROJECT_TOKEN\" src=\"/analytics.js?v=$revision\"></script>"
find . -type f -name '*.html' | while IFS= read -r page; do
  printf 's|</body>|%s</body>|\n' "$tag" | sed -i -f - "$page"
done
