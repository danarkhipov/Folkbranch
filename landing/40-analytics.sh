#!/bin/sh
set -eu
cd /usr/share/nginx/html
# Recreate the runtime tag on container restarts. The static and offline files stay inert.
for page in index.html ru/index.html; do
  sed -i 's|<script defer data-ph-project="[^"]*"[^>]*></script>||g' "$page"
done
[ -n "${POSTHOG_PROJECT_TOKEN:-}" ] || exit 0
case "${POSTHOG_REGION:-}" in us|eu) ;; *) echo 'PostHog disabled: expected region us or eu' >&2; exit 0;; esac
if ! printf '%s' "$POSTHOG_PROJECT_TOKEN" | grep -Eq '^phc_[a-zA-Z0-9_-]+$' || [ "$(printf '%s' "$POSTHOG_PROJECT_TOKEN" | wc -l)" -ne 0 ]; then
  echo 'PostHog disabled: expected a public project token' >&2
  exit 0
fi
tag="<script defer data-ph-project=\"$POSTHOG_PROJECT_TOKEN\" data-region=\"$POSTHOG_REGION\" src=\"/analytics.js\"></script>"
printf 's|</body>|%s</body>|\n' "$tag" | sed -i -f - index.html ru/index.html
