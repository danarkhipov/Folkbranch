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
