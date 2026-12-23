# Maintaining the repository

Some settings live on GitHub and cannot be set by files in this repository. **None of the settings below is on until the maintainer turns it on.** Check each one in the repository settings before relying on it. The menu names can change; if a path below does not match, look for the setting by name.

Commands marked "run by the maintainer" are examples for the repository owner. Agents and contributors do not run them.

## Maintainer settings

| Setting | Why | Where to turn it on |
|---|---|---|
| Branch ruleset for `main` and `develop`: require a pull request | No change reaches a protected branch without review | Settings > Rules > Rulesets |
| One approving review from the code owners; dismiss stale approvals | One reviewer is enough, and an old approval does not survive a new push | Same ruleset: "Require a pull request before merging" |
| Required status checks (see the list below); branch up to date before merge | A merge needs every check to pass on the current code | Same ruleset: "Require status checks to pass" |
| Block force pushes and branch deletion | Protected history cannot be rewritten or removed | Same ruleset |
| Merge methods per branch: `develop` takes squash or rebase, `main` takes merge or rebase | A feature pull request becomes one commit titled with its PR title; a release keeps every commit and its author | The branch rulesets ("Require a pull request", allowed merge methods) |
| Tag ruleset for `v*`; only the maintainer creates tags | Only a version tag starts a release | Settings > Rules > Rulesets, target "Tag" |
| Secret scanning and push protection | Stops tokens and keys from entering the history | Settings > Advanced Security (shown as Code security) |
| Dependabot alerts and Dependabot security updates | Vulnerable dependencies are reported and updated | Settings > Advanced Security (shown as Code security) |
| Private vulnerability reporting | Reports arrive privately, as `SECURITY.md` asks | Settings > Advanced Security (shown as Code security) |
| Code scanning default setup: off | The CodeQL workflow in the repository is the one that runs | Settings > Advanced Security (shown as Code security) (shown as Code security), Code scanning |
| Default workflow token: read-only | Workflows get `contents: read` unless they ask for more | Settings > Actions > General, Workflow permissions |
| Approval for first-time contributors and for all outside collaborators' workflow runs | Workflows from forks do not run unchecked | Settings > Actions > General, fork pull request workflows |
| Require actions to be pinned to a full commit SHA | A third-party action cannot be changed under a tag | Settings > Actions > General, policies |
| Two-factor authentication for every maintainer | Protects the accounts that can merge, tag and publish | Account security settings |

Releases are made only from tags, as `docs/RELEASING.md` describes.

## Required status checks

The `main` and `develop` rulesets require these checks. Each check guards the part of the project listed next to it.

| Check | Guards |
|---|---|
| `test` | Types and ESLint, unit tests (vitest), `pnpm audit --audit-level high`, import cycles |
| `ui` | Browser checks on a production build. Aggregates the three `ui-shard` jobs, each with a screenshot artifact, kept 14 days |
| `authorship` | No commit names an AI assistant as author or co-author |
| `dependency-review` | No added dependency with a known vulnerability; no SSPL or BUSL licence |
| `workflows` | Workflow files pass actionlint |
| `secrets` | gitleaks over the branch history; no archive, database or GEDCOM file committed outside `tests/`, `docs/`, `public/` and `drizzle/` |
| `local-install` | Install without Docker; update from the last release on the same data; concurrency and crash scenarios |
| `server-install` | Install with `--server` on a Linux machine like the ones people rent, and it survives a reboot |
| `docker` | Image builds and answers; Trivy finds no critical vulnerability that has a fix |
| `analyze` (workflow CodeQL) | Code scanning |

## Reviewing a pull request

1. Open the pull request's `ui-shard` runs and download the `ui-screenshots-*` artifacts. It is kept for 14 days, so review within that time.
2. Read the before and after screenshots (laptop and phone) in the pull request, and compare them with the artifact.
3. Read the Speed section. For a screen with many items, the author should say how it was checked on a large family.
4. Read the `CHANGELOG.md` line under **Unreleased**. It should describe what people can do now, not which file changed.
5. Find the test that fails without the fix. The pull request says how the author checked it. If it is unclear, revert the fix on a local branch and run the test.
6. Check that no real family data appears in code, tests, screenshots or issues.
7. If the pull request writes data in a new way, check it against [When you add a feature that changes data](FOR_AGENTS.md#when-you-add-a-feature-that-changes-data): one operation in the registry, a tool for agents or a stated reason, no field an agent could use to open something to readers, agent tests (assistant, token, reader, review queue, privacy) and the tool listed in `docs/AI_AND_FORMATS.md`. Check too that `docs/AGENT_GUIDE.md` describes the feature (its section and a recipe with real tool names), and that `lib/ops/agent-guide-text.ts` was regenerated with it (`node scripts/gen-agent-guide.mjs`).
8. Squash-merge into `develop`. The PR title becomes the commit message, so it must follow Conventional Commits.

## Updating pinned actions

Third-party actions are pinned to a full commit SHA, with the version in a comment next to it. Dependabot checks npm every day at 04:17 UTC and Actions and Docker weekly, targeting `develop`. Version updates wait three days after release. npm patches and minors share one PR. Security updates still target `main` independently.

After CI succeeds, the auto-merge workflow checks the signed Dependabot commit for every update type and enables squash auto-merge only for patches and minors. Enable **Allow auto-merge** under Settings → General. Keep the required checks and code-owner review. An owner must still approve each PR under the current rules. The workflow never approves changes or bypasses protection.

The daily audit runs on the default branch at 03:37 UTC, including weekends. High or critical findings reopen or update one issue assigned to danarkhipov. Check the failed run for registry errors. For email, watch the repository, enable Dependabot email alerts and enable email for participating notifications. Apply these settings as the intended recipient or repository administrator as appropriate.

```sh
gh repo edit danarkhipov/Folkbranch --enable-auto-merge
gh api --method PUT repos/danarkhipov/Folkbranch/subscription -F subscribed=true
```

The workflows request write access to issues for reporting and to contents and pull requests for merging. The repository default can stay read-only. Both workflows and the Dependabot configuration must reach the default branch to take effect.

For each Dependabot pull request that updates an action:

1. Check that the version comment next to the SHA names the new version.
2. Read the release notes for that version. Look for breaking changes, new permissions and changed inputs.
3. Check that the SHA is the commit of the release tag named in the comment. The tag page on the action's repository shows it.
4. Let the checks run. Merge on green, like any other pull request.

Run by the maintainer, to apply the repository-level settings from the command line (the other settings above are only in the web interface):

```bash
# Vulnerability alerts on
gh api -X PUT repos/OWNER/REPO/vulnerability-alerts

# Secret scanning and push protection on
gh api -X PATCH repos/OWNER/REPO \
  -F security_and_analysis[secret_scanning][status]=enabled \
  -F security_and_analysis[secret_scanning_push_protection][status]=enabled

# Private vulnerability reporting on
gh api -X PUT repos/OWNER/REPO/private-vulnerability-reporting

# Classic branch protection on develop (the rulesets above are preferred; this is a fallback)
gh api -X PUT repos/OWNER/REPO/branches/develop/protection --input protection.json
```

Replace `OWNER` and `REPO` with the repository's owner and name. `protection.json` holds the required checks and the review rule in the form the branch protection endpoint expects. Check the result in the web interface before relying on it.

## Audit exceptions

`pnpm.auditConfig.ignoreGhsas` in `package.json` lists advisories that `pnpm audit` skips. Keep it empty when possible. An entry needs a reason here and a removal condition.

## The face of the project: README pictures, About text and social preview

- **README pictures** are real screenshots of the app on the invented demo family, never drawings. Remake them for a release with `pnpm build && node scripts/readme-shots.mjs`: it writes `chart-*.png`, `map-*.png`, `story-phone-*.png` and `docs/brand/social-preview.png` (the `hero-*.png` pictures are made separately) (1280×640, well under GitHub's 1 MB limit) in English and Russian. Look at the pictures before committing them: no toast, no cut-off cards, nothing real.
- **Social preview** is a setting, not a file in the repository: Settings → General → Social preview → Upload an image, with `docs/brand/social-preview.png`. The website's own `og:image` is a separate thing.
- **About** (the line under the repository name): "Free, self-hosted family tree software. Preserve photos and voice stories, invite relatives by link, and keep your family history private." Website: https://folkbranch.com. Keep the topics short and about the use (`family-tree`, `genealogy`, `self-hosted`, `gedcom`, `family-history`) before the stack.
- **The website** (folkbranch.com) lives in `landing/` (see its README). After each release update its structured data (`softwareVersion`), the version and date in its footer, `sitemap.xml` and `llms.txt`; `tests/landing.test.ts` fails when the version or the markup drifts. Deploy it with `railway up` from that folder.
