# Contributing

Thanks for helping. Bugs, ideas and pull requests are all welcome. For a larger change, please open an issue first, so we can agree on the approach.

## Run it

You need Node 24 and [pnpm](https://pnpm.io) 9: `corepack enable` gives you the version `package.json` names.

```bash
pnpm install
pnpm dev
```

The app opens on http://localhost:3417 with its data in `./data`, which Git ignores. Tick "Load the demo family" on the first screen to get an invented family to work with.

If a page keeps reloading by itself in `pnpm dev`, the development cache is stale. Stop the server, run `rm -rf .next/dev` and start it again. Your data is not in there.

### Open the app without an invitation link

```bash
pnpm dev:local            # next dev on port 3000 (--port N for another); the address is printed
pnpm dev:local --reset    # throw the data away and start from a fresh seed
pnpm dev:local --prod     # the same on the build in .next (after pnpm build)
```

It makes `.local/dev-data` (Git ignores it) with the invented Sokolov family, its genogram markers and relationship lines, and starts the app on `127.0.0.1`. Opening the address signs you in as the owner of that test archive, with no link; every developer gets the same archive. Signing out brings you back in. To try another role, open an invitation link made in Settings.

This is developer sign-in (`/dev-login`). It is on only when **all** of these hold, on every request, and otherwise the route answers the app's own 404: `FOLKBRANCH_DEV_LOGIN=1` is set; the data folder is inside `.local/`, the temp folder or `~/.folkbranch-dev/`; the launcher declares a loopback-only bind (`FOLKBRANCH_DEV_LOGIN_BOUND=127.0.0.1`, with `next start -H 127.0.0.1`: `pnpm dev:local` does both, and so must you if you start the app yourself); the public address is plain `http://` on a loopback host, the app is not shared through a tunnel, and the request comes to such a Host with no proxy header and no cross-site `Sec-Fetch-Site`; the archive carries the test mark that only `scripts/dev-seed.mjs` writes (setup, import and restore never do) **and has exactly one account and no invitations at all** (invite a relative to a test archive and sign-in stops working: `pnpm dev:local --reset`); demo mode is off; and it is not a production build, unless `FOLKBRANCH_DEV_LOGIN_ALLOW_PRODUCT_BUILD=1` is also set (a local `next start`; never on a server). No Dockerfile, compose file, install script or bundle sets these, and `tests/dev-login.test.ts` fails if one does. A copy you started yourself before the mark existed: `DATA_DIR=… BETTER_AUTH_SECRET=… BETTER_AUTH_URL=http://127.0.0.1:<port> pnpm dev:mark` (only under `.local/` or the temp folder, and only an archive with one account and no invitations). The dev copy's session cookie carries its port in its name, because browsers share cookies between ports on `127.0.0.1`. See [SECURITY.md](SECURITY.md).

Plain `pnpm dev` (port 3417) no longer signs you in by itself: it shows the invitation-only screen like a real install, and you open it with the link it prints on first run.

**You answer for what you send**, however it was written: run it, look at it and check it yourself before you open a pull request.

## Check it

**While you work, run `pnpm test`** (the fast set, about half a minute). **Before you upload anything, run `pnpm verify`**: types, translations, ESLint, the ratchets, every unit and migration test, the public site, the build and every browser check, in order, stopping at the first failure, with a summary table; `--jobs 4` runs the browser checks side by side, `--since develop` only what your changes touch. Which command when: [docs/TESTING.md](docs/TESTING.md). Where code lives and the other entry points: [AGENTS.md](AGENTS.md).

| Command | What it is for |
|---|---|
| `pnpm test`, `pnpm test:area <area>` | The fast set; one area's tests |
| `pnpm verify` | Everything before a push (options: `--quick`, `--jobs <n>`, `--ui <names>`, `--since <ref>`, `--keep-going`) |
| `pnpm review:restart` | (Re)start the review copy with developer sign-in, check it, print its address |
| `pnpm rehearse <copy of a data folder>` | This version on a copy of a real archive before a release reaches it (`--fixture all` for the released versions' archives) |
| `pnpm smoke <url>` | Right after a deploy: read-only checks of the live address |
| `pnpm check:stale` | Does a running copy still serve the build in `.next`? |
| `pnpm check:full` | Install, upgrade, crash and restore scenarios in Docker |
| `pnpm check:perf` | Speed budgets on 2,000 people (weekly in CI) |

ESLint findings that were there before it was switched on are listed in `eslint-suppressions.json`, so only new ones fail. When you fix old ones, run `pnpm exec eslint . --prune-suppressions` to shrink the list.

CI runs the same stages on every pull request, whatever its base (stacked `release/*` pull requests included): lint, ratchets, tests, a few browser checks, the release rehearsal on every released version's archive, the vulnerability audit, a review of added dependencies and their licences, CodeQL code scanning, the install without Docker, the update from the last release on the same data, and the Docker image with a scan for critical vulnerabilities.

Turn on the repository's Git hooks once after cloning: `git config core.hooksPath .githooks`. They refuse a commit that names an AI assistant as author or co-author, which CI also checks: you may use any tool, but the commit is yours.

## Check it like a user before you open a pull request

`pnpm check` does not see what a person sees. For a change people can see, also use it yourself in a browser before you open the pull request:

1. **Walk the whole flow you touched**, at a laptop width and at a phone width (375 and 390 px, with touch). Try empty, normal and very large data. Sign in as each role the change affects: owner, editor and reader. Keep before and after screenshots, for laptop and phone.
2. **Check speed on a large family.** Reload the screen you changed and use it at once. Run `pnpm check:perf`, or import a 2,000-person family made with `python3 tests/ui/gen-placed-family.py 2000` (create the towns first, as `tests/ui/serve.mjs` does). In the DevTools Performance panel with CPU throttled 4x, no task over 200 ms may run while the user waits. Do not build anything before the data has arrived, and do not do work for every person that could be done once.
3. **Check the phone layout.** Bars show icons only, and every icon has an accessible name. Controls are at least 44 px (the automated check allows 40 px). Nothing is wider than the screen, nothing lies over anything else, and every control can be reached from the keyboard.
4. **Check the languages.** Wrap every new user-visible word in `t()`, with its English text as the key (a sentence is one phrase with `{placeholders}`, never glued from pieces). The English is the source: write it, then run `pnpm i18n:check`, which lists the phrases the other languages still lack. Add the phrase to every listed language, beta ones included: `pnpm i18n:phrase` writes all of them from one JSON file; native readers review the wording ([docs/TRANSLATING.md](docs/TRANSLATING.md)). Use the project's terms: árbol / arbre for tree, ficha / fitxa for a person's card, hecho / fet for a dated life event on the map, familiar for relative, archivo / arxiu for archive. Use informal tú / tu, never usted or vós. Keep `{placeholders}` and «quotes» as they are.
5. **Check privacy.** Readers and reader tokens must never receive a living person. A hidden person's dates, places and marriages stay hidden. New read tools go into the reader sweep in `tests/api.test.ts`.
6. **Write a test that fails without your fix**: a unit test in `tests/`, or a browser test in `tests/ui/`. Check that it fails without the fix, and say in the pull request how you checked.
7. **Add a changelog line** under **Unreleased** in `CHANGELOG.md`, written for people who use the app. If a promise changed, update `README.md` and the matching page in `docs/` too.
8. **Keep real family data out of everything**: code, tests, screenshots and issues. This repository is public. Tests, docs, fixtures, screenshots and logs use only invented names, identifiers, file names and paths (never a real person, a real catalogue number or a local account's home folder). When you replace real data, replace every linked value (names, ids, file names, expected results) and check it by comparing with the old version: search the whole tree and the old file for each old value; there must be no hits.

Bug classes found in the map work are worth checking by eye:

- a hidden or folded element catches clicks meant for the one on top;
- a screen is slow only in the first seconds after a reload;
- a text label does not fit a phone;
- an English word appears on a Spanish or Catalan screen;
- a link to a deleted record silently points at a namesake;
- a reader sees a hidden person's marriage;
- edits waiting for the server are lost when the tab closes.

Coding agents and automation: [docs/FOR_AGENTS.md](docs/FOR_AGENTS.md) is the same list as a loop to run before saying "done". The testing guide is [docs/TESTING.md](docs/TESTING.md). CI repeats the automated parts of this list on every pull request. The browser checks upload their screenshots as the `ui-screenshots` artifact, which is kept for 14 days. A pull request that changes a screen without phone screenshots will be asked for them.

## How the code is organised

- All changes to data go through one path, `lib/ops/`. The app, REST and MCP share it, so a new operation belongs in `lib/ops/registry.ts`. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
- **A feature that changes data must reach agents too**: the assistant and MCP get a tool for it, or a stated reason why not, with the right confirmation, labels, an answer type and tests for the assistant, a token, a reader, the review queue and privacy. An agent may never widen who sees something. It also goes into [docs/AGENT_GUIDE.md](docs/AGENT_GUIDE.md), the guide agents read through `describe_app`; `tests/agent-guide.test.ts` fails when a tool is missing there. The checklist is in [docs/FOR_AGENTS.md](docs/FOR_AGENTS.md#when-you-add-a-feature-that-changes-data); `tests/parity.test.ts` enforces what it can.
- Anything a reader can get must hide living people. Add new read tools to the reader sweep in `tests/api.test.ts`.
- A change to what is stored (data, archive, API or file formats, settings, what the UI expects of a stored value) follows [docs/MIGRATIONS.md](docs/MIGRATIONS.md): older versions' data keeps reading (fixtures), an explicit idempotent migration with a backup, a fixture and test, a line under Compatibility in `CHANGELOG.md`, and `tests/migration-published-versions.test.ts` passing.
- A schema change: edit `lib/db/schema-*.ts` (which `schema.ts` gives out), run `pnpm exec drizzle-kit generate`, commit the migration. Migrations only add: never drop or rename a column or table people's data is in, since an update must open every older archive. `tests/migrations-order.test.ts` and the update check in CI guard this.
- A new word in the interface: wrap it in `t()` with its English text as the key and add its lines to `locales/<code>.json`; `pnpm i18n:check` and CI fail on a missing, unused or mismatched one. A new language is one line in `lib/languages.ts` plus its file (`pnpm i18n:add`); see [docs/TRANSLATING.md](docs/TRANSLATING.md).
- Use the project's terms in Spanish and Catalan (árbol / arbre for the tree, ficha / fitxa for a card, hecho / fet for an event on the map) and speak to the reader as tú / tu.
- A changed logo: edit the sources in `docs/brand`, then run `node scripts/make-icons.mjs`.
- Shared logic lives in one place: the module map, the import rules and where a helper goes are in [docs/MODULES.md](docs/MODULES.md). `lib/` never imports components, the kit never imports feature components, browser code never imports the database; ESLint fails a new break. `pnpm audit:modules` prints duplication, import cycles and big files, and `tests/modularity.test.ts` fails when one grows.

## Pull requests

- `main` is what is released, and work goes to `develop`. Please aim pull requests at `develop`.
- Commit messages follow [Conventional Commits](https://www.conventionalcommits.org): `feat:`, `fix:`, `docs:`, `test:`.
- Note anything people will notice in `CHANGELOG.md`, under **Unreleased**. How a version is chosen and a release is cut is in [docs/RELEASING.md](docs/RELEASING.md).
- **Never commit real family data.** Tests and the demo use invented people only. Please do not attach real names or photos to issues either.

By contributing you agree that your work is licensed under [AGPL-3.0](LICENSE).

## Local review and testing

To look at the running app, use developer sign-in so there is no invitation link to expire:

```bash
pnpm review:restart                 # port 3811, Russian test archive; prints only the address once it has checked it
pnpm review:restart --port 3921 --lang en
pnpm review:restart --stop
```

It stops the previous copy on that port (a server left behind included), builds when a source is newer than `.next`, starts
`pnpm dev:local --prod`, and checks sign-in, the chart and that the server runs the build in `.next` before it prints the address.
The data (`.local/dev-data`) and the session secret (`.local/dev-secret`) persist across restarts; `--reset` starts from a fresh
seed. Developer sign-in works only for a test archive on this computer (see SECURITY.md, "Developer sign-in"): never set
`FOLKBRANCH_DEV_LOGIN` on a real server. Details: [docs/TESTING.md](docs/TESTING.md#the-review-copy).
