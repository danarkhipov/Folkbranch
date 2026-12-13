# Folkbranch 1.11 performance checks

Local synthetic data, Russian interface, 13 December 2026. No production server or family archive participated. These timings measure a visible card. They do not measure the first successful interaction.

## Cold loads

Five runs per configuration, medians. Baseline was release commit `59626cd0`. The initial comparison alternated order. The numbers below use the final remeasurements at `e875c998` after compacting portraits and deferring the relationship dialogs, with five new runs of each optimized demo. Other tests were running on the machine. Treat small differences as noise.

| Measurement | Before | After |
| --- | ---: | ---: |
| Public static demo, first card | 5,512 ms | 4,935 ms |
| Static demo, bytes scheduled by first card | 1,936,424 | 1,721,624 |
| Static demo, requests by first card | 84 | 85 |
| Server demo, entrance click to first card | 1,645 ms | 1,660 ms |
| Server demo, completed response bytes | 1,371,724 | 1,153,196 |
| Server demo, script bytes | 823,503 | 612,347 |
| Server demo, app resource entries | 136 | 124 |

The static demo sends compact avatars in its seed, retains the original thumbnails for the gallery and loads the selected language alongside SQLite. Offline copies keep their original media. On the server demo, fewer bytes did not produce a measurable improvement in first-card time. The startup animation has a minimum duration.

Run from each checkout after installing the locked dependencies. The tests use Playwright's bundled Chromium. Keep the router port and the following port free.

```sh
pnpm build:demo-website
node tests/browser-demo-website.mjs
node tests/browser-demo-speed.mjs .local/browser-demo-website 5
pnpm build
node tests/demo-first-tree.mjs . 43861 ru
FG_DELAY_HELLO=1 node tests/demo-first-tree.mjs . 43861 ru
FOLKBRANCH_SCALE=1 pnpm exec vitest run tests/archive-scale.test.ts --reporter=verbose
```

The static test uses 390 × 844, 100 ms latency, gzip and a shared 500 kB/s response queue including the worker. The server test uses a warm demo slot, fresh 1280 × 860 browser, 45 ms latency and 1.5 MB/s down. Its CDP counters include the entrance page and run until 3.2 seconds after the first card. The request count is from the app resource timeline. The delayed handshake reproduced two graph transfers before the fix and one afterwards. A changed or missing validator still triggers refresh.

## Large archives

On the integrated branch, 1,000 people took 443 ms to lay out. Listing 100 page headings took 1 ms, listing 100 photos took 7 ms and checking access to 100 photos took 8 ms. The fixture contains 100,000 media records and 100,000 short pages of about 1,600 characters each. Real image decoding, upload bandwidth and book-length pages will cost more.

A separate browser exercise with 1,001 people rendered 66 cards and requested 66 avatars. The gallery requested zero thumbnails before opening, 18 at first view and 34 in total after jumping to the last photo in a set of 100.

The cold full-text index remains expensive. A selective query took 5,228 ms to build and search it. The repeated query took less than 1 ms. Journal appends keep the index warm until page content is committed. Public and restricted searches still rebuild to respect visibility.

## Verification and outstanding limits

- The final application passed the build, type check, lint (warnings remain), translation checks, dependency audit and cycle checks. Vitest reported 3,403 passing, two expected failures and two skips. The opt-in scale case passed separately.
- All 15 upgrade rehearsals passed on the integrated 1.11 branch. The static demo passed language, isolation, mobile, worker and compatibility checks. A synthetic 32 MiB volume returned 507 on exhaustion, kept reads working, resumed writes after freeing space and passed SQLite integrity checks.
- The 73-scenario browser run used an earlier build. 70 passed immediately, two on retry and the assistant loading assertion failed. It was updated to check loading on demand and passed on the combined build. The two retries, the additional loader check and the affected chart and relationship scenarios passed on focused runs. One standalone run missed the relationship line toolbar. The repeat passed, so the intermittent behavior remains unconfirmed.
- The full Docker suite remains red. After targeted fixes and reruns, the renderer, screen inventory and card inventory still report issues. The renderer measured 561 KiB before idle against a 380 KiB budget, up from 556 KiB on control `f9c860c7`. Idle JS fell from 211 to 0 KiB. The combined window fell from 767 to 561 KiB. This separate Docker test uses a 1,000-person chart and a different cutoff from the demo tests.
- Seven of 17 screen inventory rules passed, up from six on the control. Review the remaining type sizes, spacing, text clipping, tooltips, contrast and target heights. All 21 card operations passed with zero script errors. The geometry inventory scored 2,855 of 3,060. It includes 125 cases treating intentionally scrollable tab rows as clipped, along with 80 other findings. Thresholds were kept in place.
- The full suites ran in stages with targeted retests after changes. The combined results do not represent a single green run on the final commit.

## Follow-up on release base 02a114c0

The archive-wide source list is now built only for an open, editable chooser. The card exercise requires a document from a different person to be available. It passed 21/21 operations and 3,060/3,060 geometry checks with no browser errors. The earlier geometry score is not directly comparable. The test now requires the selected tab to stay in view on a scrollable strip and recognizes an enclosing title containing the complete label.

The build, pnpm check (3,403 tests passed, two expected failures, two skipped), static demo edits and reloads, assistant and mobile rotation checks passed. The rail, rows and tab checks passed. After a landscape overlap fix the legend check passed at 844×390 and the other tested sizes. Screen inventory improved to 10/17, including contrast and clipping. Remaining rules cover font sizes, line height, line length, button text, redundant tooltips, casing or punctuation and control heights. The renderer budget above remains open. These were focused reruns.

## Local follow-up on 17d916f8

The Docker screen inventory on 21adc586 passed 13/17 rules. Font sizes went from eight to six. Both the line-height and estimated line-width checks went from 44 findings to zero. Contrast, clipping and unnamed controls still passed. Four checks remain open. T9 counts nine long button labels, including relatives and story titles. T11 counts eleven matching titles, including the settings rail that hides its labels at intermediate widths. T14 flags four items including abbreviations. T15 finds twelve control heights against a limit of six. The thresholds are unchanged.

The renderer on the first typography pass still transferred 561 KiB of initial JavaScript against a 380 KiB budget. It recorded zero idle KiB and no page errors. The final two typography adjustments were checked in the screen inventory only. The separate large-archive test on the release base covered 1,000 people with 100 photos and 100 pages each. Cold search took 5.33 s locally.

The Node 24 check passed with 3,404 passing tests, two expected failures and two skips. On Node 26 the cancellation test in agent-e2e-stub timed out and ten subsequent cases failed. All 37 cases passed in isolation on Node 24. The landing preview exercised English, Spanish, Russian and Catalan with fictional archives and blocked external and server API requests. The consent check intercepts PostHog requests locally and cannot establish ingestion by the live project.

## Overview and marker catalogue on top of 38f48497

The local renderer used 1,000 synthetic people, bundled Chromium and an isolated container. The earlier typography run had 12,507 DOM elements at full zoom-out. Below 25% scale the chart now keeps a named keyboard target per person and skips portrait images, captions and marker controls. The overview-only run had 6,507 elements and still loaded 561 KiB of JavaScript.

Separating the marker data hooks from the editor and icon picker reduced first-screen JavaScript from 561 to 525 KiB. Idle JavaScript stayed at zero. The 380 KiB budget still fails. This test measures encoded script bodies before the warm mark, separately from the demo cold-load measurements above.

The combined run had 6,508 elements, 1,000 cards and no portrait or caption elements at full zoom-out. After zooming back towards a person, all 61 mounted cards had portraits and captions again. Both print modes completed without page errors. The fixture uses generated portraits, so these element counts do not establish network savings for photos.

## Mobile offline and zoom checks

Run these with bundled headless Chromium and the project browser guard. For the installed app, set `FG_IMAGE` to a local production image. The test uses a disposable synthetic archive on port 18462.

- `tests/e2e/offline-touch.mjs` waits for atlas storage, cuts connectivity before opening a card, changes a name, opens the map and checks the server graph after reconnecting. Automatic preparation passed at 390×844, 820×1180, 1180×820 and 1366×900 without opening Settings. No API paths appeared in Cache Storage.
- The installed app needs an authenticated open tab. Its automatic preparation skips guests and also loads the document editor on data saver and 2G. It loads code and public geography. A full reload, uncached media and previously unopened documents still need connectivity. The private archive is never placed in the public service worker cache.
- After `pnpm build:demo-website`, `tests/demo-offline.mjs` waits for automatic preparation of the fictional Russian demo without a download button, then reopens it offline, edits a card, visits its tabs and opens the map. No other language's archive was downloaded. Edits in this temporary demo still disappear on reload.
- `tests/demo-zoom.mjs` checks the legend, chart pinch and atlas coverage at the three sizes above and 844×390. In one run all 324 sampled frames covered the viewport within one CSS pixel. Each touch atlas canvas stayed within 3 million pixels (about 12 MB at four bytes per pixel, excluding other layers and browser buffers). The check measures geometry, not dropped frames, GPU memory or pixel correctness. Safari and physical devices remain untested.

## Rust/WASM scope

The existing crossing counter runs Rust compiled to WASM for 64 through 16,384 endpoints. A local Node 24.22.3 comparison against the JavaScript merge counter matched on 40 deterministic cases. Median of 31 calls after eight warmups, random order, including the copy into WASM memory and excluding endpoint preparation:

| Endpoints | JS (µs) | WASM (µs) |
| ---: | ---: | ---: |
| 64 | 13.08 | 2.12 |
| 1,024 | 135.75 | 22.67 |
| 16,384 | 3,554.42 | 921.58 |

A single synthetic layout of 1,501 cards took 488 ms. Of 428 V8 samples, 30 were in `crossed()` and 16 in `cost()` in `lib/graph/order.ts`. Even eliminating both self-times would give about 1.12× for that layout. Benchmark batching comparisons and preserving ordering before porting more code. These timings do not predict mobile frame rates.
