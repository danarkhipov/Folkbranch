# folkbranch.com

Read [the module, page and release checklist](EDITORIAL.md) before changing the site. Regenerate shared navigation with `node scripts/site-menu.mjs` from the repository root.

The public site: English and Russian home pages, eight guides and a release feed in each language, a 404 page, `sitemap.xml`, `robots.txt` and `llms.txt`. It is plain HTML behind nginx, with no build step.

- Edit the files in `site/`. Keep each page's `<title>`, description, canonical, `hreflang`, Open Graph and JSON-LD in step with its text, and update `softwareVersion`, `dateModified`, the visible "updated" date in the footer, `sitemap.xml` lastmod and `llms.txt` with every release.
- `nginx.conf` holds the host redirect (`www` to the bare domain), the cache headers and the 404 page.
- Check locally: `docker build -t folkbranch-landing landing && docker run --rm -p 8081:8080 folkbranch-landing`.
- Deploy (public): `railway up --project 5153e471-ba06-4523-a79f-005db5ba52a4 --environment production --service landing --ci` from this folder, then compare the live HTML with `site/`.
- Keep the same demo family across home-page scenes and related guides. Older generations appear below their children.

### Release highlights

Each version in CHANGELOG.md gets a short entry in scripts/landing-releases.json.
Add a distinct language-neutral paper illustration for that version and a matching icon. Use the topic key from scripts/release-art.mjs, a Russian title and paragraph, then an English title and paragraph.
Describe one concrete change, include essential upgrade caveats and keep technical notes in the GitHub release.
Run `node scripts/gen-landing-changelog.mjs` from the repository root, then run it with `--check`.
Existing version anchors such as `#v1-10-0` continue to work.

## Website UI kit

Open [UI-Kit.html](UI-Kit.html) locally. It lives outside the public root. Expand the markup beneath an example to reuse it. The interactive controls in the catalog demonstrate styling and states. Bind actions to the feature on the destination page.

- Edit [ui-kit.css](site/assets/ui-kit.css) for shared design tokens and components. Prefer the semantic variables `--fb-surface`, `--fb-text`, `--fb-action` and `--fb-on`. Apply `fb-dark` to a dark section. Product screenshots and app controls inside simulations retain the app's design.
- Use `fb-button` with `fb-primary` or `fb-link`, `fb-row`, `fb-stack`, `fb-card`, `fb-media`, `fb-avatar`, `fb-disclosure`, `fb-tabs` and `fb-table`. A real tab switcher needs keyboard handling, linked panels and updated selection. A video needs controls and captions where applicable.
- Regenerate the release feed first when it changes. Run `node scripts/site-menu.mjs` and `node scripts/site-kit.mjs` from the repository root. The first command embeds styles in the Russian home and optional offline copies, and versions the shared CSS on other pages. The second collects release artwork, portraits, palette and live examples.

### Landing analytics

Set POSTHOG_PROJECT_TOKEN (public phc_ project token only) and POSTHOG_REGION (eu or us) on the landing container. Recreate the container after changing settings. Missing or invalid settings leave analytics disabled. Only / and /ru/ load the script. Static exports, guides, the app and demo are outside its scope.

In PostHog Insights, count events by language and layout. Use a funnel from $pageview through landing_scroll (percent 25, 50, 75, 90, 100). The percentage measures the bottom of the viewport against document height. Break down landing_section by section to see which modules entered view. These are impressions, not reading times. Break down landing_action by action and section to locate demo, GitHub, installation, prompt and map interactions. A click does not confirm an install.

Each load gets a new random ID. Counts represent page loads, not unique people across visits. Requests go directly to the selected PostHog Cloud region (network address visible to the receiver), without cookies, replay, query strings, form contents or person profiles. DNT and GPC opt out. Check site privacy disclosures and applicable consent requirements before enabling in production.
