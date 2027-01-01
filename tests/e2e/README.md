# End-to-end scripts

`tests/run-all.sh` (`pnpm check:full`) runs most of these in throwaway Docker containers; CI runs the install and
concurrency ones (`.github/workflows/ci.yml`), and `map.mjs` is one of the browser checks. The rest are run by hand,
when the part they look at changes:

| Script | What it looks at | How to run |
|---|---|---|
| `demo.mjs`, `demo-ru.mjs` | the public demo: the router, two app copies, a short life for a copy | `pnpm build && node tests/e2e/demo.mjs` (about 3 minutes) |
| `map-live.mjs` | the map while someone else edits the archive | `pnpm dev:local --port 3528`, then `FG_URL=http://localhost:3528 node tests/e2e/map-live.mjs` |
| `map-speed.mjs` | the map's speed on a large family with places | the same, on an archive with a large family |
| `mobile-space.mjs` | storage the app takes on a phone | needs Docker: `FG_IMAGE=<image> node tests/e2e/mobile-space.mjs` |
| `offline-touch.mjs` | work without a connection on touch screens | needs Docker: `FG_IMAGE=<image> node tests/e2e/offline-touch.mjs` |
| `self-update-ui.mjs` | the "Update now" button as the owner sees it | two bundles: `FG_BUNDLE`, `FG_NEXT_BUNDLE` (see the file) |

`lib.mjs`, `model-stub.mjs`, `no-tour.mjs` and the `gen-*.py` files are helpers. `tests/e2e-listed.test.ts` fails when
a script is in no runner and not in the table above.
