# folkbranch.com

Read [the module, page and release checklist](EDITORIAL.md) before changing the site. Regenerate shared navigation with `node scripts/site-menu.mjs` from the repository root.

The public site: home pages, eight guides and a release feed in English, Russian, Spanish and Catalan, a 404 page, `sitemap.xml`, `robots.txt` and `llms.txt`. It is plain HTML behind nginx, with no build step.

- Edit the files in `site/`. Keep each page's `<title>`, description, canonical, `hreflang`, Open Graph and JSON-LD in step with its text, and update `softwareVersion`, `dateModified`, the visible "updated" date in the footer, `sitemap.xml` lastmod and `llms.txt` with every release.
- `nginx.conf` holds the host redirect (`www` to the bare domain), the cache headers and the 404 page.
- The isolated browser-preview packaging and local Nginx smoke use `pnpm test:landing-browser-preview-nginx` from the repository root. It builds `landing/.generated-browser-preview`, verifies its ownership manifest, then builds and runs the separate `Dockerfile.browser-preview` against an already available `nginx:1.27-alpine` image. The test does not pull images, change `site/`, or deploy; preview assets are served with `no-cache`, WASM MIME, COOP/COEP and the site security headers.
- Check locally: `docker build -t folkbranch-landing landing && docker run --rm -p 8081:8080 folkbranch-landing`.
- Deploy (public): `railway up --project 5153e471-ba06-4523-a79f-005db5ba52a4 --environment production --service landing --ci` from this folder, then compare the live HTML with `site/`.
- Keep the same demo family across home-page scenes and related guides. Older generations appear below their children.

### Rebuild translations

From the repository root, edit the Russian pages and the matching catalogs in `landing/i18n/`. The home page animations live in `landing/i18n/scenes.js`. The home builder minifies and localizes that source for all four languages. Rebuild in this order so localized navigation, release dates and links stay in sync.

```sh
python3 landing/i18n/build-home.py
python3 landing/i18n/build-guides.py --write alternatives gedcom genogram install map mcp privacy stories
node scripts/gen-landing-changelog.mjs
node scripts/gen-landing-changelog.mjs --check
node scripts/site-menu.mjs
node landing/i18n/build-markers.mjs --check
node landing/i18n/check-labels.mjs
node landing/i18n/check-badge-masonry.mjs
node landing/i18n/check-home.mjs
node landing/i18n/check-story-audio.mjs
node landing/i18n/check-analytics.mjs
node landing/i18n/check-consent.mjs
```

Without `--write`, the guide builder only creates review copies in `landing/i18n/build/`. Add Spanish and Catalan translations of each Russian release heading and paragraph to `landing/i18n/guides-visible.json`.

### Release highlights

Each version in CHANGELOG.md gets a short entry in scripts/landing-releases.json. For 1.12.0 the first three sections of each localized release note in `docs/releases/1.12.0/` supply the full text.
Add a distinct language-neutral paper illustration for that version and a matching icon. Use the topic key from scripts/release-art.mjs, a Russian title and paragraph, then an English title and paragraph.
Describe one concrete change, include essential upgrade caveats and keep technical notes in the GitHub release.
Run `node scripts/gen-landing-changelog.mjs` from the repository root, then run it with `--check`.
Existing version anchors such as `#v1-10-0` continue to work.

## Genogram markers

The marker panel of the four home pages and the count above it are written by `landing/i18n/build-markers.mjs` (run by `build-home.py`) from `lib/genogram-catalogue.ts`, the app's marker icons and `locales/`. Do not edit them in the pages. `tests/landing.test.ts` fails when a page is behind the catalogue. `site/assets/badge-pack.js` packs the opened cards into columns with level bottoms; `check-badge-masonry.mjs` checks that in a browser (`BROWSER=webkit` for Safari's engine, `SHOTS=<folder>` for pictures).

## Arrows and button labels

A link that leaves the page ends in `<span class="fb-ext" aria-hidden="true"></span>`, never in a typed arrow: iPadOS draws `↗` as a colour emoji. `check-labels.mjs` opens the home, install and changelog pages at eight widths and two text sizes and fails on a word broken in two, on a label that wraps although one line would fit, on the icon leaving its label and on a character that may turn into an emoji. Run it with `BROWSER=webkit` as well for Safari's engine. `tests/landing.test.ts` repeats the character rule without a browser.

## Website UI kit

Open [UI-Kit.html](UI-Kit.html) locally. It lives outside the public root. Expand the markup beneath an example to reuse it. The interactive controls in the catalog demonstrate styling and states. Bind actions to the feature on the destination page.

- Edit [ui-kit.css](site/assets/ui-kit.css) for shared design tokens and components. Prefer the semantic variables `--fb-surface`, `--fb-text`, `--fb-action` and `--fb-on`. Apply `fb-dark` to a dark section. Product screenshots and app controls inside simulations retain the app's design.
- Use `fb-button` with `fb-primary` or `fb-link`, `fb-row`, `fb-stack`, `fb-card`, `fb-media`, `fb-avatar`, `fb-disclosure`, `fb-tabs` and `fb-table`. A real tab switcher needs keyboard handling, linked panels and updated selection. A video needs controls and captions where applicable.
- Regenerate the release feed first when it changes. Run `node scripts/site-menu.mjs` and `node scripts/site-kit.mjs` from the repository root. The first command embeds styles in the Russian home and optional offline copies, and versions the shared CSS on other pages. The second collects release artwork, portraits, palette and live examples.

### Landing analytics

Set `POSTHOG_PROJECT_TOKEN` (the public `phc_` project token) and `POSTHOG_REGION=eu` in the Railway service environment. The container entrypoint supports the same variables. Missing or invalid settings leave analytics disabled. The script is limited to the known landing and guide routes, never the app or demo.

In PostHog Insights, count events by language and layout. Use a funnel from $pageview through landing_scroll (percent 25, 50, 75, 90, 100). The percentage measures the bottom of the viewport against document height. Break down landing_section by section to see which modules entered view. These are impressions, not reading times. Break down landing_action by action and section to locate demo, GitHub, installation, prompt and map interactions. A click does not confirm an install.

PostHog and Cloudflare Web Analytics share one choice. In prompt mode, including an unknown country, both wait for permission. In notice mode both start immediately. Withdrawal stops PostHog events immediately and prevents Cloudflare from loading on subsequent pages. The footer reopens the choice stored in localStorage. DNT, GPC, automated browsers and `?stats=off` exclude both services. The Cloudflare script is restricted to the two production hostnames.

PostHog receives a random session ID, campaign labels, the referring hostname and interaction details such as button labels. Requests go directly to the EU endpoint without cookies, full query strings, form contents, session replay or person profiles. Verify the project's IP handling and privacy disclosures before enabling production collection.

Run `node landing/i18n/check-analytics.mjs` to exercise consent, withdrawal, privacy signals and payload exclusions against a mocked endpoint. A mock test does not prove that the live PostHog project receives events.

## Home page translations

Run `python3 landing/i18n/build-home.py` from the repository root after changing the Russian page or the translation catalogs. Run `node landing/i18n/check-home.mjs` and `node landing/i18n/check-analytics.mjs` before deployment. The Spanish and Catalan pages link to English guides where translated pages are unavailable.
